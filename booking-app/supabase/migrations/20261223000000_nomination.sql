-- 「通院中の方」が担当者を指名して予約できるようにする
--
-- * bookings.nominated … お客様が担当者を指名した予約か（管理画面・院あての通知に表示する）
-- * get_public_practitioners … 指名できる担当者（施術者の管理を使っているときだけ。メニューに対応できる人）
-- * get_available_slots … 担当者を指定すると、その担当者の空きだけを返す（省略すると指名なし）
-- * create_booking … 指名する担当者を受け取る（通院中の方だけ）。担当者名と指名の有無を返す
--
-- 既存の環境では、この SQL をアプリの更新（Vercel への公開）より先に実行すること。
-- 更新前のアプリはそのまま動く。何度実行しても同じ結果になる。

alter table public.bookings add column if not exists nominated boolean not null default false;

-- 管理画面用の一覧に指名の有無を加える（列は末尾に追加する）
create or replace view public.admin_booking_list with (security_invoker = true) as
select
  b.id, b.booking_number, b.customer_name, b.customer_phone, b.notes,
  b.service_id, b.service_name, b.price, b.start_at, b.end_at,
  b.room_id, r.name as room_name,
  b.practitioner_id, p.name as practitioner_name,
  b.status, b.source, b.cancelled_at, b.created_at, b.updated_at,
  b.customer_email,
  b.customer_type,
  b.nominated
from public.bookings b
join public.rooms r on r.id = b.room_id
left join public.practitioners p on p.id = b.practitioner_id;

-- 指定日の予約可能な開始時刻（担当者を指定できる版）
create or replace function public._available_slots(
  p_service_id uuid, p_date date, p_admin boolean, p_exclude_booking uuid, p_practitioner uuid
)
returns table (start_at timestamptz, end_at timestamptz)
language plpgsql stable security definer set search_path = '' as $$
declare
  svc public.services;
  s public.app_settings;
  h record;
  t timestamptz;
  last_t timestamptz;
  dur interval;
  step interval;
begin
  select * into svc from public.services where id = p_service_id and (is_active or p_admin);
  if not found then
    return;
  end if;
  select * into s from public.app_settings where id = 1;
  if not p_admin and (p_date < public._today() or p_date > public._today() + s.booking_window_days
                      or p_date < coalesce(s.booking_start_date, p_date)) then
    return;
  end if;
  select * into h from public._day_hours(p_date);
  if not h.is_open then
    return;
  end if;
  dur := make_interval(mins => svc.duration_minutes);
  step := make_interval(mins => s.slot_interval_minutes);
  t := public._local_ts(p_date, h.open_time);
  last_t := public._local_ts(p_date, coalesce(h.last_start_time, h.close_time));
  while t <= last_t loop
    if public._time_rule_error(t, t + dur, p_admin) is null
       and (select r.room_id from public._find_resources(p_service_id, t, t + dur, p_exclude_booking, null, p_practitioner) r) is not null then
      start_at := t;
      end_at := t + dur;
      return next;
    end if;
    t := t + step;
  end loop;
end $$;

-- これまでの版は、担当者を指定しない呼び出しとして残す
create or replace function public._available_slots(p_service_id uuid, p_date date, p_admin boolean, p_exclude_booking uuid)
returns table (start_at timestamptz, end_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select * from public._available_slots(p_service_id, p_date, p_admin, p_exclude_booking, null)
$$;

-- 指名できる担当者（名前だけを返す）
create or replace function public.get_public_practitioners(p_service_id uuid)
returns table (id uuid, name text)
language sql stable security definer set search_path = '' as $$
  select p.id, p.name
  from public.practitioners p
  where p.is_active
    and (select use_practitioners from public.app_settings where id = 1)
    and (
      not exists (select 1 from public.practitioner_services ps where ps.practitioner_id = p.id)
      or exists (select 1 from public.practitioner_services ps where ps.practitioner_id = p.id and ps.service_id = p_service_id)
    )
  order by p.sort_order, p.name, p.id
$$;

-- 公開用の空き時間（担当者の指定を追加するため作り直す）
drop function if exists public.get_available_slots(uuid, date);
create or replace function public.get_available_slots(p_service_id uuid, p_date date, p_practitioner_id uuid default null)
returns table (start_at timestamptz, end_at timestamptz)
language sql stable security definer set search_path = '' as $$
  select * from public._available_slots(p_service_id, p_date, false, null, p_practitioner_id)
$$;

-- WEB 予約の登録（指名する担当者の引数と、返す列を追加するため作り直す）
drop function if exists public.create_booking(uuid, timestamptz, text, text, text, text, text);
drop function if exists public.create_booking(uuid, timestamptz, text, text, text, text, text, uuid);
-- WEB 予約の登録。空きを再確認し、スペース・施術者を割り当ててから保存する
create function public.create_booking(
  p_service_id uuid, p_start_at timestamptz,
  p_customer_name text, p_customer_phone text, p_notes text default '',
  p_customer_email text default null,
  p_customer_type text default null,
  p_practitioner_id uuid default null
)
returns table (
  booking_number text, service_name text, price integer, start_at timestamptz, end_at timestamptz,
  shop_name text, shop_phone text, notify_emails text[],
  practitioner_name text, nominated boolean
)
language plpgsql volatile security definer set search_path = '' as $$
declare
  svc public.services;
  s public.app_settings;
  v_end timestamptz;
  v_err text;
  v_res record;
  v_phone text := public._normalize_phone(p_customer_phone);
  v_row public.bookings;
begin
  perform public._validate_customer(p_customer_name, p_customer_phone, p_notes);
  -- WEB 予約ではメールアドレスを必須とする（省略＝更新前のアプリからの呼び出しだけは受け付ける）
  if p_customer_email is not null and public._normalize_email(p_customer_email) = '' then
    raise exception using errcode = 'P0001', message = 'EMAIL_REQUIRED';
  end if;
  perform public._validate_email(p_customer_email);
  if p_customer_type is not null and p_customer_type not in ('new', 'returning') then
    raise exception using errcode = 'P0001', message = 'INVALID_INPUT';
  end if;
  select * into svc from public.services where id = p_service_id and is_active;
  if not found or p_start_at is null then
    raise exception using errcode = 'P0001', message = 'SERVICE_UNAVAILABLE';
  end if;
  -- はじめての方向け／通院中の方向けのメニューは、その入り口からだけ予約できる
  -- （区分を送らない更新前のアプリからの呼び出しは確認しない）
  if p_customer_type is not null and svc.audience <> 'all' and svc.audience <> p_customer_type then
    raise exception using errcode = 'P0001', message = 'SERVICE_UNAVAILABLE';
  end if;
  select * into s from public.app_settings where id = 1;
  -- 担当者の指名は「通院中の方」の入り口だけ。施術者の管理を使っていないときは指名できない
  if p_practitioner_id is not null and (p_customer_type is distinct from 'returning' or not s.use_practitioners) then
    raise exception using errcode = 'P0001', message = 'INVALID_INPUT';
  end if;
  v_end := p_start_at + make_interval(mins => svc.duration_minutes);

  -- 同じ日の予約処理は順番に行う（同時に確定しようとしても、後の処理は最新の状態で確認する）
  perform public._lock_booking_day(public._local_date(p_start_at));

  v_err := public._time_rule_error(p_start_at, v_end, false);
  if v_err is not null then
    raise exception using errcode = 'P0001', message = 'SLOT_UNAVAILABLE', detail = v_err;
  end if;

  if (select count(*) from public.bookings b
      where b.customer_phone = v_phone and b.status = 'confirmed' and b.end_at > now())
     >= s.max_active_bookings_per_phone then
    raise exception using errcode = 'P0001', message = 'TOO_MANY_BOOKINGS';
  end if;

  select * into v_res from public._find_resources(p_service_id, p_start_at, v_end, null, null, p_practitioner_id);
  if v_res.room_id is null then
    raise exception using errcode = 'P0001', message = 'SLOT_UNAVAILABLE', detail = 'NO_RESOURCE';
  end if;

  begin
    insert into public.bookings (
      booking_number, customer_name, customer_phone, customer_email, customer_type, notes, service_id, service_name, price,
      start_at, end_at, room_id, practitioner_id, nominated, status, source
    ) values (
      public._new_booking_number(public._local_date(p_start_at)), btrim(p_customer_name), v_phone,
      public._normalize_email(p_customer_email), p_customer_type,
      btrim(coalesce(p_notes, '')), svc.id, svc.name, svc.price,
      p_start_at, v_end, v_res.room_id, v_res.practitioner_id, p_practitioner_id is not null, 'confirmed', 'web'
    ) returning * into v_row;
  exception when exclusion_violation then
    raise exception using errcode = 'P0001', message = 'SLOT_UNAVAILABLE', detail = 'CONFLICT';
  end;

  booking_number := v_row.booking_number;
  service_name := v_row.service_name;
  price := v_row.price;
  start_at := v_row.start_at;
  end_at := v_row.end_at;
  shop_name := s.shop_name;
  shop_phone := s.shop_phone;
  notify_emails := s.notify_emails;
  practitioner_name := (select p.name from public.practitioners p where p.id = v_row.practitioner_id);
  nominated := v_row.nominated;
  return next;
end $$;

revoke execute on function public._available_slots(uuid, date, boolean, uuid, uuid) from public, anon, authenticated;
revoke execute on function public._available_slots(uuid, date, boolean, uuid) from public, anon, authenticated;
revoke execute on function public.get_public_practitioners(uuid) from public, anon, authenticated;
grant execute on function public.get_public_practitioners(uuid) to anon, authenticated;
revoke execute on function public.get_available_slots(uuid, date, uuid) from public, anon, authenticated;
grant execute on function public.get_available_slots(uuid, date, uuid) to anon, authenticated;
revoke execute on function public.create_booking(uuid, timestamptz, text, text, text, text, text, uuid) from public, anon, authenticated;
grant execute on function public.create_booking(uuid, timestamptz, text, text, text, text, text, uuid) to anon, authenticated;
