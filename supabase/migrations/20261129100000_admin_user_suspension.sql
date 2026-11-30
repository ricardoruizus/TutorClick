alter table public.user_roles
  add column account_status text not null default 'active'
    check (account_status in ('active', 'suspended')),
  add column suspension_reason text,
  add column suspended_at timestamptz,
  add column suspended_by uuid references auth.users (id) on delete set null,
  add constraint user_roles_suspension_details_check check (
    (
      account_status = 'active'
      and suspension_reason is null
      and suspended_at is null
      and suspended_by is null
    )
    or (
      account_status = 'suspended'
      and nullif(btrim(suspension_reason), '') is not null
      and suspended_at is not null
      and suspended_by is not null
    )
  );

create function public.list_admin_users()
returns table (
  user_id uuid,
  full_name text,
  email text,
  role public.app_role,
  joined_at timestamptz,
  account_status text,
  class_count integer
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
      account.role,
      auth_user.created_at,
      account.account_status,
      (
        select count(*)::integer
        from public.class_bookings as booking
        where booking.student_user_id = account.user_id
          or booking.tutor_user_id = account.user_id
      )
    from public.user_roles as account
    join auth.users as auth_user on auth_user.id = account.user_id
    join public.profiles as profile on profile.id = account.user_id
    where account.role in ('alumno', 'tutor')
    order by auth_user.created_at desc;
end;
$$;

create function public.set_admin_user_suspension(
  p_user_id uuid,
  p_suspended boolean,
  p_reason text default null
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
    from public.user_roles
    where user_id = current_user_id
      and role = 'admin'
  ) then
    raise exception 'Admin access is required';
  end if;

  if p_suspended is null then
    raise exception 'A suspension state is required';
  end if;

  if p_suspended and (
    nullif(btrim(p_reason), '') is null
    or length(btrim(p_reason)) < 12
    or length(btrim(p_reason)) > 1000
  ) then
    raise exception 'A suspension reason between 12 and 1000 characters is required';
  end if;

  update public.user_roles
  set account_status = case when p_suspended then 'suspended' else 'active' end,
      suspension_reason = case when p_suspended then btrim(p_reason) else null end,
      suspended_at = case when p_suspended then now() else null end,
      suspended_by = case when p_suspended then current_user_id else null end
  where user_id = p_user_id
    and role in ('alumno', 'tutor');

  if not found then
    raise exception 'Student or tutor account not found';
  end if;
end;
$$;

revoke all on function public.list_admin_users() from public, anon;
revoke all on function public.set_admin_user_suspension(uuid, boolean, text) from public, anon;
grant execute on function public.list_admin_users() to authenticated;
grant execute on function public.set_admin_user_suspension(uuid, boolean, text) to authenticated;
