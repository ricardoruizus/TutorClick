create or replace function public.list_admin_users()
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
    from public.user_roles as current_account
    where current_account.user_id = current_user_id
      and current_account.role = 'admin'
  ) then
    raise exception 'Admin access is required';
  end if;

  return query
    select
      auth_user.id,
      profile.full_name,
      coalesce(auth_user.email, '')::text,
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

create or replace function public.review_tutor_credentials(
  p_tutor_user_id uuid,
  p_status text,
  p_rejection_reason text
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
    select 1
    from public.user_roles as current_account
    where current_account.user_id = current_user_id
      and current_account.role = 'admin'
  ) then
    raise exception 'Admin access is required';
  end if;

  if p_status is null or p_status not in ('verified', 'rejected') then
    raise exception 'Unsupported credential review status';
  end if;

  if p_status = 'rejected'
    and (
      nullif(btrim(p_rejection_reason), '') is null
      or length(btrim(p_rejection_reason)) > 1000
    ) then
    raise exception 'A rejection reason of at most 1000 characters is required';
  end if;

  update public.tutor_profiles as tutor
  set verification_status = p_status,
      verification_reviewed_at = now(),
      verification_reviewed_by = current_user_id,
      verification_rejection_reason = case
        when p_status = 'rejected' then btrim(p_rejection_reason)
        else null
      end
  where tutor.user_id = p_tutor_user_id
    and tutor.verification_status in ('pending', 'in_review')
    and (
      p_status = 'rejected'
      or (tutor.title_document_path is not null and tutor.license_document_path is not null)
    );

  if not found then
    raise exception 'Tutor credentials were not found, are incomplete, or have already been reviewed';
  end if;
end;
$$;

revoke all on function public.review_tutor_credentials(uuid, text, text) from public, anon;
grant execute on function public.review_tutor_credentials(uuid, text, text) to authenticated;
