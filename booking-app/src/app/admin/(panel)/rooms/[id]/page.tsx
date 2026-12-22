import { notFound } from 'next/navigation';
import type { Metadata } from 'next';
import { requireAdmin } from '@/lib/auth/session';
import { createClient } from '@/lib/supabase/server';
import { ResourceForm, WeeklyRanges } from '@/features/admin/resource-parts';
import { addRoomDate, deleteRoom, deleteRoomDate, saveRoom } from '@/features/admin/settings-actions';
import { ActionForm, FormSubmit } from '@/components/ui/action-form';
import { TextField } from '@/components/ui/field';
import { PageTitle, SectionTitle } from '@/components/ui/card';
import { formatDate, todayJst } from '@/lib/time';
import { uuidSchema } from '@/lib/validation/schemas';

export const metadata: Metadata = { title: '施術スペースの編集' };

export default async function EditRoomPage({ params }: PageProps<'/admin/rooms/[id]'>) {
  await requireAdmin();
  const { id } = await params;
  if (!uuidSchema.safeParse(id).success) notFound();
  const supabase = await createClient();
  const [{ data: room }, { data: hours }, { data: dates }] = await Promise.all([
    supabase.from('rooms').select('*').eq('id', id).maybeSingle(),
    supabase.from('room_hours').select('*').eq('room_id', id),
    supabase.from('room_dates').select('*').eq('room_id', id).order('available_date'),
  ]);
  if (!room) notFound();
  const today = todayJst();
  const upcoming = (dates ?? []).filter((d) => d.available_date >= today);
  const hasPastOnly = (dates ?? []).length > 0 && upcoming.length === 0;
  return (
    <>
      <PageTitle>施術スペースの編集</PageTitle>
      <ResourceForm
        action={saveRoom}
        row={room}
        nameLabel="スペース名"
        activeLabel="利用可能"
        activeHint="オフにすると、このスペースには新しい予約が入りません（既存の予約はそのまま残ります）。"
        submitLabel="保存する"
      />
      <section className="mt-8">
        <SectionTitle>利用可能時間（任意）</SectionTitle>
        <WeeklyRanges kind="room" ownerId={room.id} ranges={hours ?? []} emptyText="設定がないため、営業時間中はいつでも利用できます。設定すると、その曜日・時間帯だけ利用できます。" />
      </section>
      <section className="mt-8">
        <SectionTitle>使える日を限定する（任意）</SectionTitle>
        <p className="mb-3 text-sm text-ink-muted">
          臨時のベッドなど、決まった日だけ使うスペースに設定します。日付を1つでも登録すると、<strong>登録した日だけ</strong>このスペースに予約が入ります。何も登録しなければ、毎日（営業日）使えます。
        </p>
        {hasPastOnly ? (
          <p className="mb-3 rounded-lg bg-surface-muted px-3 py-2 text-sm">
            登録した日はすべて過ぎたため、現在このスペースには予約が入りません。毎日使うスペースに戻すときは、下の日付をすべて削除してください。
          </p>
        ) : null}
        {(dates ?? []).length ? (
          <ul className="mb-3 divide-y divide-line rounded-xl border border-line bg-surface">
            {(dates ?? []).map((d) => (
              <li key={d.available_date} className="flex items-center justify-between gap-3 px-4 py-2">
                <span>
                  {formatDate(d.available_date, true)}
                  {d.available_date < today ? <span className="ml-2 text-sm text-ink-muted">（終了）</span> : null}
                  {d.note ? <span className="ml-2 text-sm text-ink-muted">{d.note}</span> : null}
                </span>
                <ActionForm action={deleteRoomDate}>
                  <input type="hidden" name="id" value={room.id} />
                  <input type="hidden" name="availableDate" value={d.available_date} />
                  <FormSubmit variant="secondary" size="sm">削除</FormSubmit>
                </ActionForm>
              </li>
            ))}
          </ul>
        ) : (
          <p className="mb-3 text-sm text-ink-muted">登録されていないため、毎日（営業日）使えます。</p>
        )}
        <ActionForm action={addRoomDate} resetOnSuccess className="grid gap-3 rounded-xl border border-line bg-surface p-4 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
          <input type="hidden" name="id" value={room.id} />
          <TextField label="日付" name="availableDate" type="date" required min={today} />
          <TextField label="メモ" name="note" maxLength={100} />
          <FormSubmit size="sm">使える日を追加</FormSubmit>
        </ActionForm>
      </section>
      <section className="mt-8">
        <SectionTitle>スペースの削除</SectionTitle>
        <p className="mb-3 text-sm text-ink-muted">予約で使われたスペースは削除できません。「利用可能」をオフにしてください。</p>
        <ActionForm action={deleteRoom} confirmMessage={`「${room.name}」を削除しますか？`}>
          <input type="hidden" name="id" value={room.id} />
          <FormSubmit variant="danger" size="sm">削除する</FormSubmit>
        </ActionForm>
      </section>
    </>
  );
}
