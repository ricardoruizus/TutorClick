create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

create or replace function private.is_active_account(p_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select account.account_status = 'active'
    from public.user_roles as account
    where account.user_id = p_user_id
  ), false);
$$;

revoke all on function private.is_active_account(uuid) from public, anon, authenticated;

create or replace function public.is_active_account(p_user_id uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((
    select account.account_status = 'active'
    from public.user_roles as account
    where account.user_id = p_user_id
      and (
        p_user_id = auth.uid()
        or exists (
          select 1
          from public.user_roles as current_account
          where current_account.user_id = auth.uid()
            and current_account.role = 'admin'
        )
      )
  ), false);
$$;

revoke all on function public.is_active_account(uuid) from public, anon;
grant execute on function public.is_active_account(uuid) to authenticated;

create or replace function public.sync_tutor_availability_modes()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.tutor_weekly_availability as availability
  where availability.tutor_user_id = new.user_id
    and not (availability.mode = any(new.class_modes));
  return new;
end;
$$;

create trigger tutor_profile_sync_availability_modes
  after update of class_modes on public.tutor_profiles
  for each row
  when (old.class_modes is distinct from new.class_modes)
  execute function public.sync_tutor_availability_modes();

create or replace function public.validate_tutor_weekly_availability()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.is_active_account(new.tutor_user_id)
    or not exists (
      select 1
      from public.user_roles as account
      join public.tutor_profiles as tutor on tutor.user_id = account.user_id
      where account.user_id = new.tutor_user_id
        and account.role = 'tutor'
        and account.account_status = 'active'
        and new.mode = any(tutor.class_modes)
    ) then
    raise exception 'Availability must use an active tutor class mode';
  end if;
  return new;
end;
$$;

create trigger tutor_weekly_availability_validate
  before insert or update on public.tutor_weekly_availability
  for each row execute function public.validate_tutor_weekly_availability();

create or replace function public.validate_active_booking_participants()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is null or not public.is_active_account(auth.uid()) then
    raise exception 'Active account access is required';
  end if;
  if tg_op = 'INSERT' and (
    not private.is_active_account(new.student_user_id)
    or not private.is_active_account(new.tutor_user_id)
  ) then
    raise exception 'New class bookings require active participants';
  end if;
  return new;
end;
$$;

create trigger class_bookings_require_active_participants
  before insert or update on public.class_bookings
  for each row execute function public.validate_active_booking_participants();

create or replace function public.validate_active_conversation_participants()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.is_active_account(new.student_user_id)
    or not private.is_active_account(new.tutor_user_id) then
    raise exception 'Both conversation participants must have active accounts';
  end if;
  return new;
end;
$$;

create trigger conversations_require_active_participants
  before insert or update on public.conversations
  for each row execute function public.validate_active_conversation_participants();

create or replace function public.validate_active_message_participants()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (
    select 1
    from public.conversations as conversation
    where conversation.id = new.conversation_id
      and private.is_active_account(conversation.student_user_id)
      and private.is_active_account(conversation.tutor_user_id)
  ) then
    raise exception 'Both conversation participants must have active accounts';
  end if;
  return new;
end;
$$;

create trigger conversation_messages_require_active_participants
  before insert or update on public.conversation_messages
  for each row execute function public.validate_active_message_participants();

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
      where user_id = current_user_id and role = 'alumno'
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
  selected_modes text[];
  tutor_modes text[];
begin
  if current_user_id is null or not public.is_active_account(current_user_id)
    or not exists (
      select 1 from public.user_roles
      where user_id = current_user_id and role = 'tutor'
    ) then
    raise exception 'Active tutor access is required';
  end if;

  select class_modes into tutor_modes
  from public.tutor_profiles
  where user_id = current_user_id;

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
    or extract(second from p_end_time) <> 0 then
    raise exception 'Invalid weekly availability rule';
  end if;

  if p_mode = 'Ambas'
    and 'Presencial' = any(tutor_modes)
    and 'En línea' = any(tutor_modes) then
    selected_modes := array['Presencial', 'En línea'];
  elsif p_mode = any(tutor_modes) then
    selected_modes := array[p_mode];
  else
    raise exception 'Availability mode must be enabled in the tutor profile';
  end if;

  insert into public.tutor_weekly_availability (tutor_user_id, weekday, start_time, mode)
  select current_user_id, selected_days.weekday, generated_slots.start_time::time, selected_modes.mode
  from (
    select distinct unnest(p_weekdays) as weekday
  ) as selected_days
  cross join lateral generate_series(
    date '2000-01-01' + p_start_time,
    date '2000-01-01' + p_end_time - interval '1 hour',
    interval '1 hour'
  ) as generated_slots(start_time)
  cross join unnest(selected_modes) as selected_modes(mode)
  on conflict (tutor_user_id, weekday, start_time, mode) do nothing;
end;
$$;

drop policy if exists "Tutors manage their own weekly availability"
  on public.tutor_weekly_availability;
create policy "Active tutors manage their own weekly availability"
  on public.tutor_weekly_availability for all to authenticated
  using (
    tutor_user_id = (select auth.uid())
    and public.is_active_account((select auth.uid()))
    and exists (
      select 1 from public.user_roles
      where user_id = (select auth.uid()) and role = 'tutor'
    )
  )
  with check (
    tutor_user_id = (select auth.uid())
    and public.is_active_account((select auth.uid()))
    and exists (
      select 1 from public.user_roles
      where user_id = (select auth.uid()) and role = 'tutor'
    )
  );

drop policy if exists "Participants can read their class bookings"
  on public.class_bookings;
create policy "Active participants can read their class bookings"
  on public.class_bookings for select to authenticated
  using (
    public.is_active_account((select auth.uid()))
    and (
      student_user_id = (select auth.uid())
      or tutor_user_id = (select auth.uid())
    )
  );

create or replace function public.list_my_class_bookings()
returns table (
  id uuid,
  tutor_user_id uuid,
  student_user_id uuid,
  tutor_name text,
  student_name text,
  subject text,
  starts_at timestamptz,
  ends_at timestamptz,
  mode text,
  location text,
  status text,
  cancellation_reason text,
  cancelled_by uuid,
  reschedule_proposed_by uuid,
  proposed_starts_at timestamptz,
  proposed_mode text,
  proposed_location text
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := auth.uid();
begin
  if current_user_id is null or not public.is_active_account(current_user_id)
    or not exists (
      select 1 from public.user_roles
      where user_id = current_user_id and role in ('alumno', 'tutor')
    ) then
    raise exception 'Active student or tutor access is required';
  end if;

  return query
    select booking.id,
      booking.tutor_user_id,
      booking.student_user_id,
      tutor_profile.full_name,
      student_profile.full_name,
      booking.subject,
      booking.starts_at,
      booking.ends_at,
      booking.mode,
      booking.location,
      booking.status,
      booking.cancellation_reason,
      booking.cancelled_by,
      booking.reschedule_proposed_by,
      booking.proposed_starts_at,
      booking.proposed_mode,
      booking.proposed_location
    from public.class_bookings as booking
    join public.profiles as tutor_profile on tutor_profile.id = booking.tutor_user_id
    join public.profiles as student_profile on student_profile.id = booking.student_user_id
    where booking.tutor_user_id = current_user_id
      or booking.student_user_id = current_user_id
    order by booking.starts_at desc;
end;
$$;

drop policy if exists "Users can read their class notifications" on public.class_notifications;
create policy "Active users can read their class notifications"
  on public.class_notifications for select to authenticated
  using (
    recipient_user_id = (select auth.uid())
    and public.is_active_account((select auth.uid()))
  );

drop policy if exists "Users can mark their class notifications read" on public.class_notifications;
create policy "Active users can mark their class notifications read"
  on public.class_notifications for update to authenticated
  using (
    recipient_user_id = (select auth.uid())
    and public.is_active_account((select auth.uid()))
  )
  with check (
    recipient_user_id = (select auth.uid())
    and read_at is not null
    and public.is_active_account((select auth.uid()))
  );

drop policy if exists "Participants can read their conversations" on public.conversations;
create policy "Active participants can read their conversations"
  on public.conversations for select to authenticated
  using (
    public.is_active_account((select auth.uid()))
    and (
      student_user_id = (select auth.uid())
      or tutor_user_id = (select auth.uid())
    )
  );

drop policy if exists "Participants can read conversation messages" on public.conversation_messages;
create policy "Active participants can read conversation messages"
  on public.conversation_messages for select to authenticated
  using (
    public.is_active_account((select auth.uid()))
    and exists (
      select 1
      from public.conversations as conversation
      where conversation.id = conversation_id
        and (
          conversation.student_user_id = (select auth.uid())
          or conversation.tutor_user_id = (select auth.uid())
        )
    )
  );

drop policy if exists "Students can read their own profile" on public.student_profiles;
create policy "Active students can read their own profile"
  on public.student_profiles for select to authenticated
  using (user_id = (select auth.uid()) and public.is_active_account((select auth.uid())));

drop policy if exists "Students can update their own profile" on public.student_profiles;
create policy "Active students can update their own profile"
  on public.student_profiles for update to authenticated
  using (user_id = (select auth.uid()) and public.is_active_account((select auth.uid())))
  with check (user_id = (select auth.uid()) and public.is_active_account((select auth.uid())));

drop policy if exists "Tutors can read their own profile" on public.tutor_profiles;
create policy "Active tutors can read their own profile"
  on public.tutor_profiles for select to authenticated
  using (user_id = (select auth.uid()) and public.is_active_account((select auth.uid())));

drop policy if exists "Tutors can update their own profile" on public.tutor_profiles;
create policy "Active tutors can update their own profile"
  on public.tutor_profiles for update to authenticated
  using (user_id = (select auth.uid()) and public.is_active_account((select auth.uid())))
  with check (user_id = (select auth.uid()) and public.is_active_account((select auth.uid())));

drop policy if exists "Users can update their own profile" on public.profiles;
create policy "Active users can update their own profile"
  on public.profiles for update to authenticated
  using (id = (select auth.uid()) and public.is_active_account((select auth.uid())))
  with check (id = (select auth.uid()) and public.is_active_account((select auth.uid())));

drop policy if exists "Users can read their own avatar" on storage.objects;
create policy "Active users and admins can read student avatars"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'student-avatars'
    and (
      (
        (storage.foldername(name))[1] = (select auth.uid())::text
        and public.is_active_account((select auth.uid()))
      )
      or exists (
        select 1 from public.user_roles
        where user_id = (select auth.uid()) and role = 'admin'
      )
    )
  );

drop policy if exists "Users can upload their own avatar" on storage.objects;
create policy "Active users can upload their own student avatar"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'student-avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and public.is_active_account((select auth.uid()))
  );

drop policy if exists "Users can delete their own avatar" on storage.objects;
create policy "Active users can delete their own student avatar"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'student-avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and public.is_active_account((select auth.uid()))
  );

drop policy if exists "Tutors can upload their own avatar" on storage.objects;
create policy "Active tutors can upload their own avatar"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'tutor-avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and public.is_active_account((select auth.uid()))
    and exists (
      select 1 from public.user_roles
      where user_id = (select auth.uid()) and role = 'tutor'
    )
  );

drop policy if exists "Tutors can read their own avatar" on storage.objects;
create policy "Active tutors can read their own avatar"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'tutor-avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and public.is_active_account((select auth.uid()))
    and exists (
      select 1 from public.user_roles
      where user_id = (select auth.uid()) and role = 'tutor'
    )
  );

drop policy if exists "Tutors can delete their own avatar" on storage.objects;
create policy "Active tutors can delete their own avatar"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'tutor-avatars'
    and (storage.foldername(name))[1] = (select auth.uid())::text
    and public.is_active_account((select auth.uid()))
    and exists (
      select 1 from public.user_roles
      where user_id = (select auth.uid()) and role = 'tutor'
    )
  );

drop policy if exists "Conversation participants can upload message attachments" on storage.objects;
create policy "Active participants can upload message attachments"
  on storage.objects for insert to authenticated
  with check (
    bucket_id = 'message-attachments'
    and public.is_active_account((select auth.uid()))
    and exists (
      select 1
      from public.conversations as conversation
      where conversation.id = (storage.foldername(name))[1]::uuid
        and (
          conversation.student_user_id = (select auth.uid())
          or conversation.tutor_user_id = (select auth.uid())
        )
    )
  );

drop policy if exists "Conversation participants can read message attachments" on storage.objects;
create policy "Active participants can read message attachments"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'message-attachments'
    and public.is_active_account((select auth.uid()))
    and exists (
      select 1
      from public.conversations as conversation
      where conversation.id = (storage.foldername(name))[1]::uuid
        and (
          conversation.student_user_id = (select auth.uid())
          or conversation.tutor_user_id = (select auth.uid())
        )
    )
  );

drop policy if exists "Conversation participants can delete message attachments" on storage.objects;
create policy "Active participants can delete message attachments"
  on storage.objects for delete to authenticated
  using (
    bucket_id = 'message-attachments'
    and public.is_active_account((select auth.uid()))
    and exists (
      select 1
      from public.conversations as conversation
      where conversation.id = (storage.foldername(name))[1]::uuid
        and (
          conversation.student_user_id = (select auth.uid())
          or conversation.tutor_user_id = (select auth.uid())
        )
    )
  );

create or replace function public.can_read_published_tutor_avatar(p_tutor_user_id text)
returns boolean
language sql
security definer
set search_path = ''
as $$
  select auth.uid() is not null
    and public.is_active_account(auth.uid())
    and exists (
      select 1
      from public.user_roles as role
      where role.user_id = auth.uid()
        and role.role = 'alumno'
        and role.account_status = 'active'
    )
    and exists (
      select 1
      from public.tutor_profiles as tutor
      join public.user_roles as tutor_role on tutor_role.user_id = tutor.user_id
      where tutor.user_id::text = p_tutor_user_id
        and tutor.verification_status = 'verified'
        and tutor_role.account_status = 'active'
    );
$$;

create or replace function public.list_published_tutors()
returns table (
  user_id uuid,
  full_name text,
  avatar_path text,
  biography text,
  subjects text[],
  education_level text,
  hourly_rate_mxn numeric,
  class_modes text[],
  service_zone text
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := auth.uid();
begin
  if current_user_id is null or not public.is_active_account(current_user_id)
    or not exists (
      select 1
      from public.user_roles
      where user_id = current_user_id
        and role = 'alumno'
        and account_status = 'active'
    ) then
    raise exception 'Active student access is required';
  end if;

  return query
    select
      tutor.user_id,
      profile.full_name,
      profile.avatar_path,
      tutor.biography,
      tutor.subjects,
      tutor.education_level,
      tutor.hourly_rate_mxn,
      tutor.class_modes,
      tutor.service_zone
    from public.tutor_profiles as tutor
    join public.profiles as profile on profile.id = tutor.user_id
    join public.user_roles as tutor_role on tutor_role.user_id = tutor.user_id
    where tutor.verification_status = 'verified'
      and tutor_role.account_status = 'active'
      and nullif(btrim(profile.full_name), '') is not null
      and nullif(btrim(tutor.biography), '') is not null
      and cardinality(tutor.subjects) > 0
      and tutor.hourly_rate_mxn is not null
      and cardinality(tutor.class_modes) > 0
      and nullif(btrim(tutor.service_zone), '') is not null
    order by profile.full_name;
end;
$$;

drop function public.list_admin_users();
create function public.list_admin_users()
returns table (
  user_id uuid,
  full_name text,
  email text,
  avatar_path text,
  role public.app_role,
  joined_at timestamptz,
  account_status text,
  suspension_reason text,
  suspended_at timestamptz,
  class_count integer,
  career text,
  preferred_mode text,
  student_service_zone text,
  biography text,
  subjects text[],
  education_level text,
  hourly_rate_mxn numeric,
  class_modes text[],
  tutor_service_zone text,
  travel_radius_km smallint,
  verification_status text,
  verification_rejection_reason text
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := auth.uid();
begin
  if current_user_id is null or not exists (
    select 1
    from public.user_roles
    where user_id = current_user_id
      and role = 'admin'
  ) then
    raise exception 'Admin access is required';
  end if;

  return query
    select
      auth_user.id,
      profile.full_name,
      coalesce(auth_user.email, ''),
      profile.avatar_path,
      account.role,
      auth_user.created_at,
      account.account_status,
      account.suspension_reason,
      account.suspended_at,
      (
        select count(*)::integer
        from public.class_bookings as booking
        where booking.student_user_id = account.user_id
          or booking.tutor_user_id = account.user_id
      ),
      student.career,
      student.preferred_mode,
      student.service_zone,
      tutor.biography,
      tutor.subjects,
      tutor.education_level,
      tutor.hourly_rate_mxn,
      tutor.class_modes,
      tutor.service_zone,
      tutor.travel_radius_km,
      tutor.verification_status,
      tutor.verification_rejection_reason
    from public.user_roles as account
    join auth.users as auth_user on auth_user.id = account.user_id
    join public.profiles as profile on profile.id = account.user_id
    left join public.student_profiles as student on student.user_id = account.user_id
    left join public.tutor_profiles as tutor on tutor.user_id = account.user_id
    where account.role in ('alumno', 'tutor')
    order by auth_user.created_at desc;
end;
$$;

revoke all on function public.list_admin_users() from public, anon;
grant execute on function public.list_admin_users() to authenticated;
