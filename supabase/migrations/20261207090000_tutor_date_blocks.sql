create table public.tutor_date_blocks (
  tutor_user_id uuid not null references auth.users (id) on delete cascade,
  blocked_date date not null,
  created_at timestamptz not null default now(),
  primary key (tutor_user_id, blocked_date)
);

alter table public.tutor_date_blocks enable row level security;
revoke all on table public.tutor_date_blocks from public, anon, authenticated;

create function public.list_my_tutor_date_blocks()
returns table (blocked_date date)
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := auth.uid();
  local_today date := (now() at time zone 'America/Merida')::date;
begin
  if current_user_id is null
    or not public.is_active_account(current_user_id)
    or not exists (
      select 1
      from public.user_roles
      where user_id = current_user_id
        and role = 'tutor'
        and account_status = 'active'
    ) then
    raise exception 'Active tutor access is required';
  end if;

  return query
    select date_block.blocked_date
    from public.tutor_date_blocks as date_block
    where date_block.tutor_user_id = current_user_id
      and date_block.blocked_date >= local_today
    order by date_block.blocked_date;
end;
$$;

create function public.set_my_tutor_date_block(
  p_blocked_date date,
  p_is_blocked boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := auth.uid();
  local_today date := (now() at time zone 'America/Merida')::date;
begin
  if current_user_id is null
    or not public.is_active_account(current_user_id)
    or not exists (
      select 1
      from public.user_roles
      where user_id = current_user_id
        and role = 'tutor'
        and account_status = 'active'
    ) then
    raise exception 'Active tutor access is required';
  end if;

  if p_blocked_date is null or p_is_blocked is null then
    raise exception 'A date and block state are required';
  end if;

  if p_is_blocked and p_blocked_date < local_today then
    raise exception 'Past dates cannot be blocked';
  end if;

  perform 1
  from public.tutor_profiles
  where user_id = current_user_id
  for update;
  if not found then
    raise exception 'Tutor profile was not found';
  end if;

  if p_is_blocked then
    insert into public.tutor_date_blocks (tutor_user_id, blocked_date)
    values (current_user_id, p_blocked_date)
    on conflict (tutor_user_id, blocked_date) do nothing;
  else
    delete from public.tutor_date_blocks
    where tutor_user_id = current_user_id
      and blocked_date = p_blocked_date;
  end if;
end;
$$;

revoke all on function public.list_my_tutor_date_blocks() from public, anon;
grant execute on function public.list_my_tutor_date_blocks() to authenticated;
revoke all on function public.set_my_tutor_date_block(date, boolean) from public, anon;
grant execute on function public.set_my_tutor_date_block(date, boolean) to authenticated;

create or replace function private.prevent_booking_on_tutor_date_block()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  candidate_date date;
begin
  if tg_op = 'INSERT' then
    candidate_date := (new.starts_at at time zone 'America/Merida')::date;
  elsif new.proposed_starts_at is distinct from old.proposed_starts_at
    and new.proposed_starts_at is not null then
    candidate_date := (new.proposed_starts_at at time zone 'America/Merida')::date;
  else
    return new;
  end if;

  if exists (
    select 1
    from public.tutor_date_blocks as date_block
    where date_block.tutor_user_id = new.tutor_user_id
      and date_block.blocked_date = candidate_date
  ) then
    raise exception 'El Tutor no acepta nuevas reservas en esa fecha.';
  end if;

  return new;
end;
$$;

create trigger class_bookings_prevent_tutor_date_block
  before insert or update on public.class_bookings
  for each row execute function private.prevent_booking_on_tutor_date_block();

create or replace function public.list_tutor_available_slots(
  p_tutor_user_id uuid,
  p_days integer default 30
)
returns table (starts_at timestamptz, mode text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := auth.uid();
  local_today date := (now() at time zone 'America/Merida')::date;
begin
  if current_user_id is null or not public.is_active_account(current_user_id)
    or not exists (
      select 1 from public.user_roles
      where user_id = current_user_id
        and role = 'alumno'
        and account_status = 'active'
    ) then
    raise exception 'Active student access is required';
  end if;

  if p_days is null or p_days < 1 or p_days > 60 then
    raise exception 'Availability horizon must be between 1 and 60 days';
  end if;

  if not exists (
    select 1
    from public.tutor_profiles as tutor
    join public.profiles as profile on profile.id = tutor.user_id
    join public.user_roles as tutor_role on tutor_role.user_id = tutor.user_id
    where tutor.user_id = p_tutor_user_id
      and tutor_role.role = 'tutor'
      and tutor_role.account_status = 'active'
      and tutor.verification_status = 'verified'
      and nullif(btrim(profile.full_name), '') is not null
      and nullif(btrim(tutor.biography), '') is not null
      and cardinality(tutor.subjects) > 0
      and tutor.hourly_rate_mxn is not null
      and cardinality(tutor.class_modes) > 0
      and nullif(btrim(tutor.service_zone), '') is not null
  ) then
    raise exception 'Verified active tutor access is required';
  end if;

  return query
    select
      (generated_days.local_day + availability.start_time) at time zone 'America/Merida',
      availability.mode
    from generate_series(
      local_today::timestamp,
      (local_today + p_days - 1)::timestamp,
      interval '1 day'
    ) as generated_days(local_day)
    join public.tutor_weekly_availability as availability
      on availability.tutor_user_id = p_tutor_user_id
      and availability.weekday = extract(dow from generated_days.local_day)::smallint
    join public.tutor_profiles as tutor on tutor.user_id = availability.tutor_user_id
    where availability.mode = any(tutor.class_modes)
      and ((generated_days.local_day + availability.start_time) at time zone 'America/Merida') > now()
      and not exists (
        select 1
        from public.tutor_date_blocks as date_block
        where date_block.tutor_user_id = p_tutor_user_id
          and date_block.blocked_date = generated_days.local_day::date
      )
      and not exists (
        select 1
        from public.class_bookings as booking
        where booking.tutor_user_id = p_tutor_user_id
          and booking.status in ('pending_confirmation', 'confirmed', 'reschedule_pending')
          and (
            booking.starts_at = (
              (generated_days.local_day + availability.start_time) at time zone 'America/Merida'
            )
            or booking.proposed_starts_at = (
              (generated_days.local_day + availability.start_time) at time zone 'America/Merida'
            )
          )
      )
    order by (
      (generated_days.local_day + availability.start_time) at time zone 'America/Merida'
    );
end;
$$;

create or replace function public.list_class_reschedule_slots(p_booking_id uuid)
returns table (starts_at timestamptz, mode text)
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := auth.uid();
  booking public.class_bookings%rowtype;
  local_today date := (now() at time zone 'America/Merida')::date;
begin
  if current_user_id is null or not public.is_active_account(current_user_id)
    or not exists (
      select 1 from public.user_roles
      where user_id = current_user_id and role in ('alumno', 'tutor')
    ) then
    raise exception 'Active student or tutor access is required';
  end if;

  select * into booking
  from public.class_bookings
  where id = p_booking_id
    and (student_user_id = current_user_id or tutor_user_id = current_user_id);
  if not found then
    raise exception 'The class booking was not found';
  end if;
  if not private.is_active_account(booking.student_user_id)
    or not private.is_active_account(booking.tutor_user_id) then
    raise exception 'Both class participants must have active accounts';
  end if;
  if booking.status <> 'confirmed' then
    raise exception 'Only confirmed classes can be rescheduled';
  end if;
  if booking.starts_at <= now() + interval '24 hours' then
    raise exception 'La clase solo se puede reprogramar con más de 24 horas de anticipación.';
  end if;

  return query
    select
      (generated_days.local_day + availability.start_time) at time zone 'America/Merida',
      availability.mode
    from generate_series(
      local_today::timestamp,
      (local_today + 29)::timestamp,
      interval '1 day'
    ) as generated_days(local_day)
    join public.tutor_weekly_availability as availability
      on availability.tutor_user_id = booking.tutor_user_id
      and availability.weekday = extract(dow from generated_days.local_day)::smallint
    join public.tutor_profiles as tutor on tutor.user_id = availability.tutor_user_id
    where availability.mode = any(tutor.class_modes)
      and ((generated_days.local_day + availability.start_time) at time zone 'America/Merida') > now()
      and (
        (generated_days.local_day + availability.start_time) at time zone 'America/Merida'
      ) <> booking.starts_at
      and not exists (
        select 1
        from public.tutor_date_blocks as date_block
        where date_block.tutor_user_id = booking.tutor_user_id
          and date_block.blocked_date = generated_days.local_day::date
      )
      and not exists (
        select 1
        from public.class_bookings as other_booking
        where other_booking.id <> booking.id
          and other_booking.tutor_user_id = booking.tutor_user_id
          and other_booking.status in ('pending_confirmation', 'confirmed', 'reschedule_pending')
          and (
            other_booking.starts_at = (
              (generated_days.local_day + availability.start_time) at time zone 'America/Merida'
            )
            or other_booking.proposed_starts_at = (
              (generated_days.local_day + availability.start_time) at time zone 'America/Merida'
            )
          )
      )
    order by (
      (generated_days.local_day + availability.start_time) at time zone 'America/Merida'
    );
end;
$$;
