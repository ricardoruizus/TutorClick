alter table public.class_bookings
  add column if not exists simulated_payment_method text,
  add column if not exists hourly_rate_mxn_at_booking numeric(10, 2),
  add column if not exists service_fee_mxn_at_booking numeric(10, 2),
  add column if not exists simulated_total_mxn numeric(10, 2),
  add column if not exists tutor_commission_mxn_at_booking numeric(10, 2),
  add column if not exists tutor_net_mxn_at_booking numeric(10, 2),
  add column if not exists dispute_reason text,
  add column if not exists dispute_description text,
  add column if not exists dispute_reported_by uuid references auth.users (id) on delete set null,
  add column if not exists dispute_opened_at timestamptz,
  add column if not exists dispute_resolution text,
  add column if not exists dispute_resolved_at timestamptz,
  add column if not exists dispute_resolved_by uuid references auth.users (id) on delete set null;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'class_bookings_simulated_payment_method_check'
      and conrelid = 'public.class_bookings'::regclass
  ) then
    alter table public.class_bookings
      add constraint class_bookings_simulated_payment_method_check
      check (simulated_payment_method is null or simulated_payment_method in ('card', 'transfer'));
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'class_bookings_simulated_payment_amounts_check'
      and conrelid = 'public.class_bookings'::regclass
  ) then
    alter table public.class_bookings
      add constraint class_bookings_simulated_payment_amounts_check
      check (
        (hourly_rate_mxn_at_booking is null or hourly_rate_mxn_at_booking >= 0)
        and (service_fee_mxn_at_booking is null or service_fee_mxn_at_booking >= 0)
        and (simulated_total_mxn is null or simulated_total_mxn >= 0)
        and (tutor_commission_mxn_at_booking is null or tutor_commission_mxn_at_booking >= 0)
        and (tutor_net_mxn_at_booking is null or tutor_net_mxn_at_booking >= 0)
      );
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'class_bookings_dispute_details_check'
      and conrelid = 'public.class_bookings'::regclass
  ) then
    alter table public.class_bookings
      add constraint class_bookings_dispute_details_check
      check (
        (
          dispute_reason is null
          and dispute_description is null
          and dispute_reported_by is null
          and dispute_opened_at is null
        )
        or (
          dispute_reason is not null
          and dispute_description is not null
          and dispute_reported_by is not null
          and dispute_opened_at is not null
        )
      );
  end if;

  if not exists (
    select 1 from pg_constraint
    where conname = 'class_bookings_dispute_resolution_check'
      and conrelid = 'public.class_bookings'::regclass
  ) then
    alter table public.class_bookings
      add constraint class_bookings_dispute_resolution_check
      check (
        (
          dispute_reason is null
          and dispute_resolution is null
          and dispute_resolved_at is null
          and dispute_resolved_by is null
        )
        or (
          dispute_reason is not null
          and (
            (
              dispute_resolution is null
              and dispute_resolved_at is null
              and dispute_resolved_by is null
            )
            or (
              dispute_resolution in ('released', 'refunded')
              and dispute_resolved_at is not null
              and dispute_resolved_by is not null
            )
          )
        )
      );
  end if;
end;
$$;

comment on column public.class_bookings.simulated_payment_method is
  'Demonstration-only method selection; no banking data or real transaction is stored.';
comment on column public.class_bookings.simulated_total_mxn is
  'Demonstration-only total frozen when the reservation is requested; no real charge occurs.';

drop function if exists public.request_class_booking(uuid, timestamptz, text, text, text);
create or replace function public.request_class_booking(
  p_tutor_user_id uuid,
  p_starts_at timestamptz,
  p_subject text,
  p_mode text,
  p_location text,
  p_simulated_payment_method text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := auth.uid();
  local_start timestamp;
  tutor_rate numeric(10, 2);
  booking_id uuid;
begin
  if current_user_id is null or not exists (
    select 1 from public.user_roles as role_entry
    where role_entry.user_id = current_user_id and role_entry.role = 'alumno'
  ) then
    raise exception 'Student access is required';
  end if;

  if p_starts_at is null or p_subject is null or nullif(btrim(p_subject), '') is null
    or length(p_subject) > 150
    or p_mode is null
    or p_mode not in ('Presencial', 'En línea')
    or (p_mode = 'Presencial' and (
      nullif(btrim(p_location), '') is null or length(p_location) > 300
    ))
    or (p_mode = 'En línea' and p_location is not null)
    or p_simulated_payment_method is null
    or p_simulated_payment_method not in ('card', 'transfer') then
    raise exception 'Invalid class booking or simulated payment details';
  end if;

  local_start := p_starts_at at time zone 'America/Merida';
  if p_starts_at <= now()
    or local_start::date > ((now() at time zone 'America/Merida')::date + 29)
    or local_start <> date_trunc('hour', local_start) then
    raise exception 'The requested time is outside the booking window';
  end if;

  select tutor.hourly_rate_mxn into tutor_rate
  from public.tutor_profiles as tutor
  join public.profiles as profile on profile.id = tutor.user_id
  where tutor.user_id = p_tutor_user_id
    and tutor.verification_status = 'verified'
    and nullif(btrim(profile.full_name), '') is not null
    and nullif(btrim(tutor.biography), '') is not null
    and cardinality(tutor.subjects) > 0
    and tutor.hourly_rate_mxn is not null
    and cardinality(tutor.class_modes) > 0
    and nullif(btrim(tutor.service_zone), '') is not null
  for update of tutor;
  if not found then
    raise exception 'Verified tutor access is required';
  end if;

  if not exists (
    select 1
    from public.tutor_weekly_availability as availability
    where availability.tutor_user_id = p_tutor_user_id
      and availability.weekday = extract(dow from local_start)::smallint
      and availability.start_time = local_start::time
      and availability.mode = p_mode
  ) then
    raise exception 'The requested time is no longer available';
  end if;

  if exists (
    select 1 from public.class_bookings as booking
    where booking.tutor_user_id = p_tutor_user_id
      and booking.status in ('pending_confirmation', 'confirmed', 'reschedule_pending')
      and (
        booking.starts_at = p_starts_at
        or booking.proposed_starts_at = p_starts_at
      )
  ) then
    raise exception 'Ese horario acaba de ser solicitado por otra persona. Elige otro horario.';
  end if;

  insert into public.class_bookings (
    tutor_user_id,
    student_user_id,
    subject,
    starts_at,
    ends_at,
    mode,
    location,
    simulated_payment_method,
    hourly_rate_mxn_at_booking,
    service_fee_mxn_at_booking,
    simulated_total_mxn,
    tutor_commission_mxn_at_booking,
    tutor_net_mxn_at_booking
  )
  values (
    p_tutor_user_id,
    current_user_id,
    btrim(p_subject),
    p_starts_at,
    p_starts_at + interval '1 hour',
    p_mode,
    case when p_mode = 'Presencial' then btrim(p_location) else null end,
    p_simulated_payment_method,
    tutor_rate,
    round(tutor_rate * 0.10, 2),
    round(tutor_rate * 1.10, 2),
    round(tutor_rate * 0.15, 2),
    round(tutor_rate * 0.85, 2)
  )
  returning id into booking_id;

  perform public.write_class_notification(
    booking_id,
    p_tutor_user_id,
    current_user_id,
    'request_received',
    'Nueva solicitud de clase',
    'Un Alumno solicitó una clase. Revisa la fecha y confirma o rechaza la solicitud.'
  );

  return booking_id;
end;
$$;

revoke all on function public.request_class_booking(uuid, timestamptz, text, text, text, text) from public, anon;
grant execute on function public.request_class_booking(uuid, timestamptz, text, text, text, text) to authenticated;

drop function if exists public.list_my_class_bookings();
create function public.list_my_class_bookings()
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
  proposed_location text,
  simulated_payment_method text,
  hourly_rate_mxn_at_booking numeric,
  service_fee_mxn_at_booking numeric,
  simulated_total_mxn numeric,
  tutor_commission_mxn_at_booking numeric,
  tutor_net_mxn_at_booking numeric,
  dispute_reason text,
  dispute_description text,
  dispute_reported_by uuid,
  dispute_opened_at timestamptz,
  dispute_resolution text,
  dispute_resolved_at timestamptz
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := auth.uid();
begin
  if current_user_id is null or not exists (
    select 1 from public.user_roles as role_entry
    where role_entry.user_id = current_user_id and role_entry.role in ('alumno', 'tutor')
  ) then
    raise exception 'Authenticated student or tutor access is required';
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
      booking.proposed_location,
      booking.simulated_payment_method,
      booking.hourly_rate_mxn_at_booking,
      booking.service_fee_mxn_at_booking,
      booking.simulated_total_mxn,
      booking.tutor_commission_mxn_at_booking,
      booking.tutor_net_mxn_at_booking,
      booking.dispute_reason,
      booking.dispute_description,
      booking.dispute_reported_by,
      booking.dispute_opened_at,
      booking.dispute_resolution,
      booking.dispute_resolved_at
    from public.class_bookings as booking
    join public.profiles as tutor_profile on tutor_profile.id = booking.tutor_user_id
    join public.profiles as student_profile on student_profile.id = booking.student_user_id
    where booking.tutor_user_id = current_user_id
      or booking.student_user_id = current_user_id
    order by booking.starts_at desc;
end;
$$;

grant execute on function public.list_my_class_bookings() to authenticated;

create or replace function public.report_class_booking_issue(
  p_booking_id uuid,
  p_reason text,
  p_description text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := auth.uid();
  booking public.class_bookings%rowtype;
begin
  if current_user_id is null or not exists (
    select 1 from public.user_roles as role_entry
    where role_entry.user_id = current_user_id and role_entry.role in ('alumno', 'tutor')
  ) then
    raise exception 'Authenticated student or tutor access is required';
  end if;

  if p_reason is null or p_reason not in (
    'No se presentó el Tutor',
    'No se presentó el Alumno',
    'Clase incompleta',
    'Cobro incorrecto',
    'Conducta inapropiada',
    'Otro'
  ) or p_description is null or length(btrim(p_description)) < 3 or length(p_description) > 1500 then
    raise exception 'Elige un motivo y escribe una descripción de al menos 3 caracteres.';
  end if;

  select * into booking
  from public.class_bookings as class_booking
  where class_booking.id = p_booking_id
    and (class_booking.student_user_id = current_user_id or class_booking.tutor_user_id = current_user_id)
  for update;
  if not found then
    raise exception 'The class booking was not found';
  end if;
  if booking.status not in ('confirmed', 'completed') then
    raise exception 'Solo se pueden reportar clases confirmadas o completadas.';
  end if;
  if now() < booking.starts_at + interval '15 minutes'
    or now() > booking.ends_at + interval '48 hours' then
    raise exception 'El reporte está disponible desde 15 minutos después del inicio hasta 48 horas después de terminar.';
  end if;
  if booking.dispute_reason is not null then
    raise exception 'Esta clase ya tiene un reporte pendiente de revisión.';
  end if;

  update public.class_bookings as class_booking
  set dispute_reason = p_reason,
      dispute_description = btrim(p_description),
      dispute_reported_by = current_user_id,
      dispute_opened_at = now()
  where class_booking.id = p_booking_id;
end;
$$;

revoke all on function public.report_class_booking_issue(uuid, text, text) from public, anon;
grant execute on function public.report_class_booking_issue(uuid, text, text) to authenticated;

create or replace function public.complete_class_booking(p_booking_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := auth.uid();
  booking public.class_bookings%rowtype;
begin
  if current_user_id is null or not exists (
    select 1 from public.user_roles as role_entry
    where role_entry.user_id = current_user_id and role_entry.role = 'tutor'
  ) then
    raise exception 'Tutor access is required';
  end if;

  select * into booking
  from public.class_bookings as class_booking
  where class_booking.id = p_booking_id
    and class_booking.tutor_user_id = current_user_id
    and class_booking.status = 'confirmed'
  for update;
  if not found then
    raise exception 'The confirmed class booking was not found';
  end if;
  if booking.dispute_reason is not null then
    raise exception 'La clase está en disputa y no se puede marcar como completada.';
  end if;
  if booking.ends_at > now() then
    raise exception 'La clase solo puede marcarse como realizada después de su hora de término.';
  end if;

  update public.class_bookings
  set status = 'completed',
      completed_at = now()
  where id = p_booking_id;

  perform public.write_class_notification(
    p_booking_id,
    booking.student_user_id,
    current_user_id,
    'class_completed',
    'Clase marcada como realizada',
    'El Tutor marcó la clase como realizada.'
  );
end;
$$;

revoke all on function public.complete_class_booking(uuid) from public, anon;
grant execute on function public.complete_class_booking(uuid) to authenticated;

create or replace function public.resolve_class_booking_dispute(
  p_booking_id uuid,
  p_resolution text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := auth.uid();
  booking public.class_bookings%rowtype;
begin
  if current_user_id is null or not exists (
    select 1 from public.user_roles as role_entry
    where role_entry.user_id = current_user_id and role_entry.role = 'admin'
  ) then
    raise exception 'Admin access is required';
  end if;

  if p_resolution is null or p_resolution not in ('released', 'refunded') then
    raise exception 'Choose a valid simulated dispute resolution';
  end if;

  select * into booking
  from public.class_bookings as class_booking
  where class_booking.id = p_booking_id
    and class_booking.dispute_reason is not null
    and class_booking.dispute_resolution is null
  for update;
  if not found then
    raise exception 'The open class booking dispute was not found';
  end if;

  if booking.status not in ('confirmed', 'completed') then
    raise exception 'Only confirmed or completed class disputes can be resolved';
  end if;

  if p_resolution = 'released' then
    if booking.ends_at > now() then
      raise exception 'La clase solo puede liberarse después de su hora de término.';
    end if;

    update public.class_bookings as class_booking
    set status = 'completed',
        completed_at = coalesce(booking.completed_at, now()),
        dispute_resolution = 'released',
        dispute_resolved_at = now(),
        dispute_resolved_by = current_user_id
    where class_booking.id = p_booking_id;
  else
    update public.class_bookings as class_booking
    set status = case when booking.status = 'confirmed' then 'cancelled' else booking.status end,
        cancelled_by = case when booking.status = 'confirmed' then current_user_id else booking.cancelled_by end,
        cancellation_reason = case
          when booking.status = 'confirmed' then 'Reporte resuelto por Admin: reembolso simulado'
          else booking.cancellation_reason
        end,
        dispute_resolution = 'refunded',
        dispute_resolved_at = now(),
        dispute_resolved_by = current_user_id
    where class_booking.id = p_booking_id;
  end if;
end;
$$;

revoke all on function public.resolve_class_booking_dispute(uuid, text) from public, anon;
grant execute on function public.resolve_class_booking_dispute(uuid, text) to authenticated;

create or replace function public.list_admin_simulated_payments()
returns table (
  id uuid,
  student_name text,
  tutor_name text,
  subject text,
  starts_at timestamptz,
  ends_at timestamptz,
  booking_status text,
  simulated_payment_method text,
  hourly_rate_mxn numeric,
  service_fee_mxn numeric,
  simulated_total_mxn numeric,
  tutor_commission_mxn numeric,
  tutor_net_mxn numeric,
  dispute_reason text,
  dispute_description text,
  dispute_reporter_name text,
  dispute_opened_at timestamptz,
  dispute_resolution text,
  dispute_resolved_at timestamptz,
  dispute_resolved_by_name text
)
language plpgsql
security definer
set search_path = ''
as $$
declare
  current_user_id uuid := auth.uid();
begin
  if current_user_id is null or not exists (
    select 1 from public.user_roles as role_entry
    where role_entry.user_id = current_user_id and role_entry.role = 'admin'
  ) then
    raise exception 'Admin access is required';
  end if;

  return query
    select booking.id,
      coalesce(student_profile.full_name, 'Alumno sin nombre registrado')::text,
      coalesce(tutor_profile.full_name, 'Tutor sin nombre registrado')::text,
      booking.subject,
      booking.starts_at,
      booking.ends_at,
      booking.status,
      booking.simulated_payment_method,
      coalesce(booking.hourly_rate_mxn_at_booking, tutor.hourly_rate_mxn),
      coalesce(booking.service_fee_mxn_at_booking, round(tutor.hourly_rate_mxn * 0.10, 2)),
      coalesce(booking.simulated_total_mxn, round(tutor.hourly_rate_mxn * 1.10, 2)),
      coalesce(booking.tutor_commission_mxn_at_booking, round(tutor.hourly_rate_mxn * 0.15, 2)),
      coalesce(booking.tutor_net_mxn_at_booking, round(tutor.hourly_rate_mxn * 0.85, 2)),
      booking.dispute_reason,
      booking.dispute_description,
      reporter.full_name,
      booking.dispute_opened_at,
      booking.dispute_resolution,
      booking.dispute_resolved_at,
      resolver.full_name
    from public.class_bookings as booking
    join public.tutor_profiles as tutor on tutor.user_id = booking.tutor_user_id
    left join public.profiles as student_profile on student_profile.id = booking.student_user_id
    left join public.profiles as tutor_profile on tutor_profile.id = booking.tutor_user_id
    left join public.profiles as reporter on reporter.id = booking.dispute_reported_by
    left join public.profiles as resolver on resolver.id = booking.dispute_resolved_by
    where coalesce(booking.simulated_total_mxn, tutor.hourly_rate_mxn) is not null
    order by booking.created_at desc;
end;
$$;

revoke all on function public.list_admin_simulated_payments() from public, anon;
grant execute on function public.list_admin_simulated_payments() to authenticated;
