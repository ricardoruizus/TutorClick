alter table public.tutor_weekly_availability
  drop constraint if exists tutor_weekly_availability_tutor_user_id_weekday_start_time_key;

alter table public.tutor_weekly_availability
  add constraint tutor_weekly_availability_tutor_user_id_weekday_start_time_mode_key
  unique (tutor_user_id, weekday, start_time, mode);

alter table public.tutor_weekly_availability
  add constraint tutor_weekly_availability_daytime_start_check
  check (start_time >= time '06:00' and start_time < time '22:00') not valid;

create or replace function public.save_tutor_weekly_availability(
  p_weekdays smallint[],
  p_start_time time,
  p_end_time time,
  p_mode text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := auth.uid();
begin
  if current_user_id is null or not exists (
    select 1 from public.user_roles
    where user_id = current_user_id and role = 'tutor'
  ) then
    raise exception 'Tutor access is required';
  end if;

  if coalesce(cardinality(p_weekdays), 0) = 0
    or exists (select 1 from unnest(p_weekdays) as weekday where weekday not between 0 and 6)
    or p_start_time is null
    or p_end_time is null
    or p_start_time < time '06:00'
    or p_end_time > time '22:00'
    or p_start_time >= p_end_time
    or extract(minute from p_start_time) <> 0
    or extract(second from p_start_time) <> 0
    or extract(minute from p_end_time) <> 0
    or extract(second from p_end_time) <> 0
    or p_mode is null
    or p_mode not in ('Presencial', 'En línea') then
    raise exception 'Invalid weekly availability rule';
  end if;

  insert into public.tutor_weekly_availability (tutor_user_id, weekday, start_time, mode)
  select current_user_id, selected_days.weekday, generated_slots.start_time::time, p_mode
  from (
    select distinct unnest(p_weekdays) as weekday
  ) as selected_days
  cross join lateral generate_series(
    date '2000-01-01' + p_start_time,
    date '2000-01-01' + p_end_time - interval '1 hour',
    interval '1 hour'
  ) as generated_slots(start_time)
  on conflict (tutor_user_id, weekday, start_time, mode) do nothing;
end;
$$;

create or replace function public.save_tutor_onboarding_availability()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  requested_days jsonb := new.raw_user_meta_data -> 'availability_weekdays';
  requested_start_text text := new.raw_user_meta_data ->> 'availability_start_time';
  requested_end_text text := new.raw_user_meta_data ->> 'availability_end_time';
  requested_mode text := new.raw_user_meta_data ->> 'availability_mode';
  requested_modes text[];
  requested_start time;
  requested_end time;
  selected_class_modes jsonb := case
    when jsonb_typeof(new.raw_user_meta_data -> 'class_modes') = 'array'
      then new.raw_user_meta_data -> 'class_modes'
    else '[]'::jsonb
  end;
begin
  if new.raw_user_meta_data ->> 'role' is distinct from 'tutor' then
    return new;
  end if;

  if jsonb_typeof(requested_days) is distinct from 'array' then
    raise exception 'Tutor availability days are required';
  end if;
  if jsonb_array_length(requested_days) = 0 then
    raise exception 'Tutor availability days are required';
  end if;

  if exists (
    select 1
    from jsonb_array_elements_text(requested_days) as selected_day(day)
    where selected_day.day !~ '^[0-6]$'
  ) then
    raise exception 'Invalid tutor availability day';
  end if;

  if requested_start_text is null
    or requested_start_text !~ '^([01][0-9]|2[0-3]):00$'
    or requested_end_text is null
    or requested_end_text !~ '^([01][0-9]|2[0-3]):00$' then
    raise exception 'Tutor availability must use whole-hour times';
  end if;

  requested_start := requested_start_text::time;
  requested_end := requested_end_text::time;
  if requested_start < time '06:00'
    or requested_end > time '22:00'
    or requested_start >= requested_end then
    raise exception 'Tutor availability must be between 06:00 and 22:00 and end must follow its start';
  end if;

  if requested_mode = 'Ambas' then
    if not (
      exists (
        select 1
        from jsonb_array_elements_text(selected_class_modes) as selected_mode(mode)
        where selected_mode.mode = 'Presencial'
      )
      and exists (
        select 1
        from jsonb_array_elements_text(selected_class_modes) as selected_mode(mode)
        where selected_mode.mode = 'En línea'
      )
    ) then
      raise exception 'Both class modes must be selected for combined availability';
    end if;
    requested_modes := array['Presencial', 'En línea'];
  elsif requested_mode in ('Presencial', 'En línea')
    and exists (
      select 1
      from jsonb_array_elements_text(selected_class_modes) as selected_mode(mode)
      where selected_mode.mode = requested_mode
    ) then
    requested_modes := array[requested_mode];
  else
    raise exception 'Tutor availability mode must be one of the selected class modes';
  end if;

  insert into public.tutor_weekly_availability (
    tutor_user_id,
    weekday,
    start_time,
    mode
  )
  select
    new.id,
    selected_days.weekday,
    generated_slots.slot_start::time,
    selected_modes.mode
  from (
    select distinct selected_day.day::smallint as weekday
    from jsonb_array_elements_text(requested_days) as selected_day(day)
  ) as selected_days
  cross join lateral generate_series(
    date '2000-01-01' + requested_start,
    date '2000-01-01' + requested_end - interval '1 hour',
    interval '1 hour'
  ) as generated_slots(slot_start)
  cross join unnest(requested_modes) as selected_modes(mode)
  on conflict (tutor_user_id, weekday, start_time, mode) do nothing;

  return new;
end;
$$;


