-- 施術スペースを「決まった日だけ」使えるようにする（例：イベント日だけ臨時ベッドを増やす）
--
-- * room_dates … スペースを使える日。1行もないスペースは、これまでどおり毎日（営業日）使える。
--   1行でもあれば、登録した日だけ使える（登録した日がすべて過ぎると、そのスペースには予約が入らない）。
-- * _find_resources … 上の条件を加える（曜日ごとの利用可能時間などの条件はそのまま）。
--
-- 既存の環境では、この SQL をアプリの更新（Vercel への公開）より先に実行すること。
-- 更新前のアプリはそのまま動く。何度実行しても同じ結果になる。

create table if not exists public.room_dates (
  room_id uuid not null references public.rooms (id) on delete cascade,
  available_date date not null,
  note text not null default '' check (char_length(note) <= 100),
  primary key (room_id, available_date)
);

alter table public.room_dates enable row level security;
revoke all on public.room_dates from anon, authenticated;
grant select, insert, update, delete on public.room_dates to authenticated;
drop policy if exists room_dates_admin_all on public.room_dates;
create policy room_dates_admin_all on public.room_dates for all to authenticated
  using (public.is_admin()) with check (public.is_admin());

-- 空いている施術スペース（と施術者）を1組選ぶ。使える日が登録されたスペースは、その日だけ候補にする
create or replace function public._find_resources(
  p_service_id uuid, p_start timestamptz, p_end timestamptz,
  p_exclude_booking uuid, p_room uuid, p_practitioner uuid,
  out room_id uuid, out practitioner_id uuid
)
language plpgsql stable security definer set search_path = '' as $$
declare
  d date := public._local_date(p_start);
  dow integer := extract(dow from public._local_date(p_start));
  use_p boolean;
begin
  select use_practitioners into use_p from public.app_settings where id = 1;

  select r.id into room_id
  from public.rooms r
  where r.is_active
    and (p_room is null or r.id = p_room)
    and (
      not exists (select 1 from public.service_rooms sr where sr.service_id = p_service_id)
      or exists (select 1 from public.service_rooms sr where sr.service_id = p_service_id and sr.room_id = r.id)
    )
    and (
      not exists (select 1 from public.room_hours rh where rh.room_id = r.id)
      or exists (
        select 1 from public.room_hours rh
        where rh.room_id = r.id and rh.weekday = dow
          and p_start >= public._local_ts(d, rh.start_time) and p_end <= public._local_ts(d, rh.end_time)
      )
    )
    and (
      not exists (select 1 from public.room_dates rd where rd.room_id = r.id)
      or exists (select 1 from public.room_dates rd where rd.room_id = r.id and rd.available_date = d)
    )
    and not exists (
      select 1 from public.bookings b
      where b.room_id = r.id and b.status = 'confirmed'
        and b.id is distinct from p_exclude_booking
        and tstzrange(b.start_at, b.end_at, '[)') && tstzrange(p_start, p_end, '[)')
    )
  order by r.sort_order, r.name, r.id
  limit 1;

  if room_id is null or not use_p then
    practitioner_id := null;
    return;
  end if;

  select p.id into practitioner_id
  from public.practitioners p
  where p.is_active
    and (p_practitioner is null or p.id = p_practitioner)
    and (
      not exists (select 1 from public.practitioner_services ps where ps.practitioner_id = p.id)
      or exists (select 1 from public.practitioner_services ps where ps.practitioner_id = p.id and ps.service_id = p_service_id)
    )
    and (
      not exists (select 1 from public.practitioner_shifts sh where sh.practitioner_id = p.id)
      or exists (
        select 1 from public.practitioner_shifts sh
        where sh.practitioner_id = p.id and sh.weekday = dow
          and p_start >= public._local_ts(d, sh.start_time) and p_end <= public._local_ts(d, sh.end_time)
      )
    )
    and not exists (select 1 from public.practitioner_days_off o where o.practitioner_id = p.id and o.off_date = d)
    and not exists (
      select 1 from public.bookings b
      where b.practitioner_id = p.id and b.status = 'confirmed'
        and b.id is distinct from p_exclude_booking
        and tstzrange(b.start_at, b.end_at, '[)') && tstzrange(p_start, p_end, '[)')
    )
  order by p.sort_order, p.name, p.id
  limit 1;

  if practitioner_id is null then
    room_id := null;
  end if;
end $$;

revoke execute on function public._find_resources(uuid, timestamptz, timestamptz, uuid, uuid, uuid) from public, anon, authenticated;
