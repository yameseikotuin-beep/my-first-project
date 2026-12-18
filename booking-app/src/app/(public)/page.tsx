import Link from 'next/link';
import { getPublicInfo } from '@/lib/public-data';
import { Notice } from '@/components/ui/notice';
import { formatDate } from '@/lib/time';

// 予約の入り口：「はじめての方」と「通院中の方」で、選べるメニューが分かれる
export default async function EntrancePage() {
  const info = await getPublicInfo();
  if (!info) {
    return (
      <Notice tone="warning" title="準備中です">
        WEB予約はまだご利用いただけません。お手数ですが店舗へ直接ご連絡ください。
      </Notice>
    );
  }
  const entrances = [
    { type: 'new', title: 'はじめての方', lead: '当院に初めてお越しになる方はこちら' },
    { type: 'returning', title: '通院中の方', lead: '以前にご来院いただいたことがある方はこちら' },
  ] as const;
  return (
    <>
      {info.booking_start_date && info.booking_start_date > info.today ? (
        <div className="mb-4">
          <Notice title={`${formatDate(info.booking_start_date, true)}以降のご予約を受け付けています`}>
            それより前の日付は、WEBではご予約いただけません。
          </Notice>
        </div>
      ) : null}
      <h1 className="mb-1 text-xl font-bold">WEB予約</h1>
      <p className="mb-4 text-ink-muted">あてはまる方を選んでください。</p>
      <ul className="space-y-3">
        {entrances.map((e) => (
          <li key={e.type}>
            <Link
              href={`/menu/${e.type}`}
              className="flex min-h-24 items-center justify-between gap-3 rounded-xl border-2 border-primary/40 bg-surface p-5 hover:border-primary active:bg-primary-soft"
            >
              <span>
                <span className="block text-xl font-bold text-primary-strong">{e.title}</span>
                <span className="mt-1 block text-sm text-ink-muted">{e.lead}</span>
              </span>
              <span aria-hidden className="text-2xl text-primary">
                ›
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </>
  );
}
