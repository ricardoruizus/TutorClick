create function public.can_review_tutor_avatars()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select auth.uid() is not null
    and exists (
      select 1
      from public.user_roles
      where user_id = auth.uid()
        and role = 'admin'
    );
$$;

revoke all on function public.can_review_tutor_avatars() from public, anon;
grant execute on function public.can_review_tutor_avatars() to authenticated;

create policy "Admins can read tutor avatars for credential review"
  on storage.objects for select to authenticated
  using (
    bucket_id = 'tutor-avatars'
    and public.can_review_tutor_avatars()
  );
