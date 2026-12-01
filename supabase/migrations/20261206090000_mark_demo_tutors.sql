alter table public.profiles
  add column is_demo boolean not null default false;

drop function public.list_published_tutors();

create function public.list_published_tutors()
returns table (
  user_id uuid,
  full_name text,
  avatar_path text,
  biography text,
  subjects text[],
  education_level text,
  hourly_rate_mxn numeric,
  class_modes text[],
  service_zone text,
  is_demo boolean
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
      from public.user_roles as student_role
      where student_role.user_id = current_user_id
        and student_role.role = 'alumno'
        and student_role.account_status = 'active'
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
      tutor.service_zone,
      profile.is_demo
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

revoke all on function public.list_published_tutors() from public, anon;
grant execute on function public.list_published_tutors() to authenticated;
