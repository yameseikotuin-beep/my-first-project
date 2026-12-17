-- WEB 予約を受け付ける最初の日（受付開始日）
--
-- * app_settings.booking_start_date … この日より前の日付は WEB 予約で選べない（null なら制限なし）。
--   管理画面の「予約受付の設定」で変更する。管理画面からの登録（電話予約など）には適用しない。
-- * get_public_info … 予約画面の案内とカレンダーの初期表示のため、受付開始日も返す
--
-- 既存の環境では、この SQL をアプリの更新（Vercel への公開）より先に実行すること。
-- 更新前のアプリはそのまま動き、受付開始日の制限もデータベース側で効く。何度実行しても同じ結果になる。

alter table public.app_settings add column if not exists booking_start_date date;

create or replace function public._time_rule_error(p_start timestamptz, p_end timestamptz, p_admin boolean)
returns text
language plpgsql stable security definer set search_path = '' as $$
declare
  d date := public._local_date(p_start);
  h record;
  s public.app_settings;
begin
  select * into s from public.app_settings where id = 1;
  select * into h from public._day_hours(d);
  if not h.is_open then
    return 'CLOSED';
  end if;
  if p_start < public._local_ts(d, h.open_time) or p_end > public._local_ts(d, h.close_time) then
    return 'OUTSIDE_HOURS';
  end if;
  if h.last_start_time is not null and p_start > public._local_ts(d, h.last_start_time) then
    return 'AFTER_LAST_START';
  end if;
  if exists (
    select 1 from public.breaks b
    where (b.weekday = extract(dow from d) or b.break_date = d)
      and tstzrange(public._local_ts(d, b.start_time), public._local_ts(d, b.end_time), '[)')
          && tstzrange(p_start, p_end, '[)')
  ) then
    return 'BREAK';
  end if;
  if not p_admin then
    -- WEB 予約は「受付を始める最初の日」より前の日付を受け付けない（管理画面からの登録は対象外）
    if s.booking_start_date is not null and d < s.booking_start_date then
      return 'BEFORE_START';
    end if;
    if p_start < now() + make_interval(mins => s.min_lead_minutes) then
      return 'TOO_SOON';
    end if;
    if d > public._today() + s.booking_window_days then
      return 'TOO_FAR';
    end if;
    if mod((extract(epoch from (p_start - public._local_ts(d, h.open_time))) / 60)::integer,
           s.slot_interval_minutes) <> 0
       or extract(second from p_start) <> 0 then
      return 'INVALID_TIME';
    end if;
  end if;
  return null;
end $$;

create or replace function public._available_slots(p_service_id uuid, p_date date, p_admin boolean, p_exclude_booking uuid)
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
       and (select r.room_id from public._find_resources(p_service_id, t, t + dur, p_exclude_booking, null, null) r) is not null then
      start_at := t;
      end_at := t + dur;
      return next;
    end if;
    t := t + step;
  end loop;
end $$;

create or replace function public.get_public_open_days(p_from date, p_to date)
returns table (day date, is_open boolean)
language plpgsql stable security definer set search_path = '' as $$
declare
  s public.app_settings;
begin
  if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 62 then
    raise exception using errcode = 'P0001', message = 'INVALID_RANGE';
  end if;
  select * into s from public.app_settings where id = 1;
  return query
    select g::date, (select h.is_open from public._day_hours(g::date) h)
                    and g::date between public._today() and public._today() + s.booking_window_days
                    and g::date >= coalesce(s.booking_start_date, g::date)
    from generate_series(p_from, p_to, interval '1 day') g;
end $$;

-- 返す列が変わるため、作り直す
drop function if exists public.get_public_info();
create function public.get_public_info()
returns table (
  shop_name text, shop_phone text, booking_window_days integer, min_lead_minutes integer, today date,
  booking_start_date date
)
language sql stable security definer set search_path = '' as $$
  select s.shop_name, s.shop_phone, s.booking_window_days, s.min_lead_minutes, public._today(), s.booking_start_date
  from public.app_settings s where s.id = 1
$$;

revoke execute on function public.get_public_info() from public, anon, authenticated;
grant execute on function public.get_public_info() to anon, authenticated;
