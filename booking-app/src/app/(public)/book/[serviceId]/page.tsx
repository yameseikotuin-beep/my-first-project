import Link from 'next/link';
import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { getAvailableSlots, getOpenDays, getPublicInfo, getPublicService } from '@/lib/public-data';
import { Selection, StepBar } from '@/features/booking/steps';
import { Notice } from '@/components/ui/notice';
import { LinkButton } from '@/components/ui/button';
import { addDays, formatDate, isDateString, jstTime, weekdayOf, WEEKDAY_LABELS } from '@/lib/time';
import { uuidSchema } from '@/lib/validation/schemas';
import { redirect } from 'next/navigation';
import { isServiceFor, parseCustomerType } from '@/lib/customer-type';
import { NO_NOMINATION, nominationLabel, resolveNomination } from '@/features/booking/nomination';

export const metadata: Metadata = { title: '日時の選択' };

const DAYS_PER_WEEK = 7;

// 手順2・3：日付と時間を同時に選ぶ（1週間分の日付×時間の表。前の週・次の週で移動する）
export default async function DateTimePage({ params, searchParams }: PageProps<'/book/[serviceId]'>) {
  const { serviceId } = await params;
  const sp = await searchParams;
  if (!uuidSchema.safeParse(serviceId).success) notFound();
  const [info, service] = await Promise.all([getPublicInfo(), getPublicService(serviceId)]);
  if (!info || !service) notFound();
  // 「はじめての方」「通院中の方」のどちらから来たか。分からなければ入り口に戻す
  const type = parseCustomerType(sp.type);
  if (!type) redirect('/');
  if (!isServiceFor(service.audience, type)) redirect(`/menu/${type}`);

  // 通院中の方は、日時の前に担当者を選ぶ（施術者の管理を使っているときだけ）
  const nomination = await resolveNomination(serviceId, type, sp.p);
  if (nomination.enabled && !nomination.chosen) {
    const choose = (p: string) => `/book/${serviceId}?type=${type}&p=${p}`;
    const item = 'flex min-h-12 items-center justify-between rounded-xl border border-line bg-surface px-4 py-3 font-medium hover:border-primary';
    return (
      <>
        <StepBar current={2} />
        <Selection service={service} type={type} />
        <h1 className="mb-1 text-xl font-bold">担当者を選んでください</h1>
        <p className="mb-3 text-sm text-ink-muted">ご希望の担当者がいなければ「指名なし」を選んでください。</p>
        <ul className="space-y-2">
          <li>
            <Link href={choose(NO_NOMINATION)} className={item}>
              <span>指名なし</span>
              <span className="text-sm font-normal text-ink-muted">空いている担当者</span>
            </Link>
          </li>
          {nomination.practitioners.map((p) => (
            <li key={p.id}>
              <Link href={choose(p.id)} className={item}>
                {p.name}
              </Link>
            </li>
          ))}
        </ul>
        <div className="mt-6">
          <LinkButton href={`/menu/${type}`} variant="secondary" className="w-full">
            メニューを選び直す
          </LinkButton>
        </div>
      </>
    );
  }
  const practitionerId = nomination.enabled && nomination.chosen ? (nomination.practitioner?.id ?? null) : null;

  // 選べる期間：今日（受付開始日が先ならその日）から、受付可能な期間の最終日まで
  const today = info.today;
  const firstDay = info.booking_start_date && info.booking_start_date > today ? info.booking_start_date : today;
  const lastDay = addDays(today, info.booking_window_days);

  // 表示する週の初日（?week= か、以前の ?date= で指定できる）
  const requested = [sp.week, sp.date].find((v): v is string => typeof v === 'string' && isDateString(v));
  let weekStart = requested ?? firstDay;
  if (weekStart > lastDay) weekStart = addDays(lastDay, -(DAYS_PER_WEEK - 1));
  if (weekStart < firstDay) weekStart = firstDay;
  const days = Array.from({ length: DAYS_PER_WEEK }, (_, i) => addDays(weekStart, i));
  const weekEnd = days[DAYS_PER_WEEK - 1];

  const [openDays, slotsByDay] = await Promise.all([
    getOpenDays(weekStart, weekEnd),
    Promise.all(days.map((d) => getAvailableSlots(serviceId, d, practitionerId))),
  ]);

  // 行（時刻）：この週のどこかで予約できる開始時刻
  const available = new Map<string, Map<string, string>>(); // 日付 → (時刻 → 開始日時)
  const times = new Set<string>();
  days.forEach((d, i) => {
    const byTime = new Map<string, string>();
    for (const s of slotsByDay[i]) {
      const t = jstTime(s.start_at);
      byTime.set(t, s.start_at);
      times.add(t);
    }
    available.set(d, byTime);
  });
  const rows = [...times].sort();

  const base = `/book/${serviceId}`;
  const q = `type=${type}${nomination.enabled && nomination.chosen ? nomination.query : ''}`;
  const prevWeek = weekStart > firstDay ? (addDays(weekStart, -DAYS_PER_WEEK) < firstDay ? firstDay : addDays(weekStart, -DAYS_PER_WEEK)) : null;
  const nextWeek = addDays(weekStart, DAYS_PER_WEEK) <= lastDay ? addDays(weekStart, DAYS_PER_WEEK) : null;
  const short = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;

  const weekNav = (position: 'top' | 'bottom') => (
    <nav aria-label={position === 'top' ? '週の移動' : '週の移動（下）'} className="flex items-center justify-between gap-2">
      {prevWeek ? (
        <Link href={`${base}?${q}&week=${prevWeek}`} className="flex min-h-11 items-center rounded-lg border border-line bg-surface px-3 text-primary">
          ‹ 前の週
        </Link>
      ) : (
        <span className="flex min-h-11 items-center rounded-lg border border-line px-3 text-ink-muted/50" aria-hidden>
          ‹ 前の週
        </span>
      )}
      <span className="text-sm font-bold">
        {short(weekStart)}({WEEKDAY_LABELS[weekdayOf(weekStart)]})〜{short(weekEnd)}({WEEKDAY_LABELS[weekdayOf(weekEnd)]})
      </span>
      {nextWeek ? (
        <Link href={`${base}?${q}&week=${nextWeek}`} className="flex min-h-11 items-center rounded-lg border border-line bg-surface px-3 text-primary">
          次の週 ›
        </Link>
      ) : (
        <span className="flex min-h-11 items-center rounded-lg border border-line px-3 text-ink-muted/50" aria-hidden>
          次の週 ›
        </span>
      )}
    </nav>
  );

  return (
    <>
      <StepBar current={2} />
      <Selection service={service} type={type} practitioner={nominationLabel(nomination)} />
      <h1 className="mb-1 text-xl font-bold">日時を選んでください</h1>
      <p className="mb-3 text-sm text-ink-muted">
        ◯ の日時を押すと、お客様情報の入力に進みます。
      </p>

      <div className="mb-2">{weekNav('top')}</div>

      {rows.length === 0 ? (
        <Notice>この週は予約できる日時がありません。{nextWeek ? '「次の週」をご覧ください。' : ''}</Notice>
      ) : (
        <table className="w-full table-fixed border-collapse text-center" aria-label={`${formatDate(weekStart)}〜${formatDate(weekEnd)}の空き状況`}>
          <thead>
            <tr>
              <th scope="col" className="sticky top-0 z-10 w-12 border border-line bg-surface-muted text-xs font-medium">
                <span className="sr-only">開始時刻</span>
              </th>
              {days.map((d) => {
                const w = weekdayOf(d);
                const open = openDays.get(d) === true;
                return (
                  <th
                    key={d}
                    scope="col"
                    className={`sticky top-0 z-10 border border-line px-0 py-1 text-xs font-bold leading-tight ${
                      open ? 'bg-surface-muted' : 'bg-surface-muted text-ink-muted'
                    } ${w === 0 ? 'text-danger' : w === 6 ? 'text-primary' : ''}`}
                  >
                    <span className="block">{short(d)}</span>
                    <span className="block">({WEEKDAY_LABELS[w]})</span>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {rows.map((t) => (
              <tr key={t}>
                <th scope="row" className="border border-line bg-surface-muted text-xs font-medium tabular-nums">
                  {t}
                </th>
                {days.map((d) => {
                  const startAt = available.get(d)?.get(t);
                  const open = openDays.get(d) === true;
                  if (startAt) {
                    return (
                      <td key={d} className="border border-line p-0">
                        <Link
                          href={`${base}/confirm?${q}&start=${encodeURIComponent(startAt)}`}
                          aria-label={`${formatDate(d)} ${t}`}
                          className="flex h-11 items-center justify-center bg-surface text-lg font-bold text-primary hover:bg-primary-soft active:bg-primary-soft"
                        >
                          ◯
                        </Link>
                      </td>
                    );
                  }
                  return (
                    <td
                      key={d}
                      aria-label={`${formatDate(d)} ${t} ${open ? '予約できません' : '休業日または受付期間外'}`}
                      className="h-11 border border-line bg-surface-muted/60 text-sm text-ink-muted/70"
                    >
                      {open ? '×' : '－'}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <p className="mt-2 text-xs text-ink-muted">◯：予約できます　×：予約できません　－：休業日・受付期間外</p>

      {rows.length > 0 ? <div className="mt-3">{weekNav('bottom')}</div> : null}

      <div className="mt-6 space-y-2">
        {nomination.enabled ? (
          <LinkButton href={`${base}?type=${type}`} variant="secondary" className="w-full">
            担当者を選び直す
          </LinkButton>
        ) : null}
        <LinkButton href={`/menu/${type}`} variant="secondary" className="w-full">
          メニューを選び直す
        </LinkButton>
      </div>
    </>
  );
}
