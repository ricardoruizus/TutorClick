create table if not exists public.tutor_credential_documents (
  id uuid primary key default gen_random_uuid(),
  tutor_user_id uuid not null references public.tutor_profiles (user_id) on delete cascade,
  kind text not null check (kind in ('title', 'license')),
  storage_path text not null unique,
  file_name text not null check (length(file_name) between 1 and 255),
  content_type text check (
    content_type is null
    or content_type in ('application/pdf', 'image/jpeg', 'image/png')
  ),
  file_size bigint check (file_size is null or file_size between 1 and 10485760),
  created_at timestamptz not null default now(),
  check (
    storage_path like tutor_user_id::text || '/' || kind || '/%'
  )
);

insert into public.tutor_credential_documents (
  tutor_user_id,
  kind,
  storage_path,
  file_name,
  content_type
)
select
  tutor.user_id,
  documents.kind,
  documents.storage_path,
  regexp_replace(documents.storage_path, '^.*/', ''),
  case
    when lower(documents.storage_path) like '%.pdf' then 'application/pdf'
    when lower(documents.storage_path) like '%.jpg'
      or lower(documents.storage_path) like '%.jpeg' then 'image/jpeg'
    when lower(documents.storage_path) like '%.png' then 'image/png'
    else null
  end
from public.tutor_profiles as tutor
cross join lateral (
  values
    ('title'::text, tutor.title_document_path),
    ('license'::text, tutor.license_document_path)
) as documents(kind, storage_path)
where documents.storage_path is not null
on conflict (storage_path) do nothing;

create index if not exists tutor_credential_documents_tutor_kind_idx
  on public.tutor_credential_documents (tutor_user_id, kind, created_at);

alter table public.tutor_credential_documents enable row level security;

drop policy if exists "Tutors and admins can read credential documents"
  on public.tutor_credential_documents;
create policy "Tutors and admins can read credential documents"
  on public.tutor_credential_documents for select to authenticated
  using (
    tutor_user_id = (select auth.uid())
    or exists (
      select 1
      from public.user_roles as role_entry
      where role_entry.user_id = (select auth.uid())
        and role_entry.role = 'admin'
    )
  );

drop policy if exists "Tutors can add their own credential documents"
  on public.tutor_credential_documents;
create policy "Tutors can add their own credential documents"
  on public.tutor_credential_documents for insert to authenticated
  with check (
    tutor_user_id = (select auth.uid())
    and storage_path like (select auth.uid())::text || '/' || kind || '/%'
  );

revoke all on public.tutor_credential_documents from public, anon, authenticated;
grant select, insert on public.tutor_credential_documents to authenticated;

create table if not exists public.tutor_credential_upload_sessions (
  id uuid primary key default gen_random_uuid(),
  tutor_user_id uuid not null references auth.users (id) on delete cascade,
  token_hash text not null unique,
  expected_documents jsonb not null check (jsonb_typeof(expected_documents) = 'array'),
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  completed_at timestamptz,
  check (expires_at > created_at)
);

alter table public.tutor_credential_upload_sessions enable row level security;
revoke all on public.tutor_credential_upload_sessions from public, anon, authenticated;
grant all on public.tutor_credential_upload_sessions to service_role;

create or replace function public.finalize_tutor_credential_upload(
  p_session_id uuid,
  p_token_hash text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  upload_session public.tutor_credential_upload_sessions%rowtype;
  document_count integer;
begin
  select *
  into upload_session
  from public.tutor_credential_upload_sessions as upload
  where upload.id = p_session_id
    and upload.token_hash = p_token_hash
  for update;

  if not found then
    raise exception 'Credential upload session was not found';
  end if;

  if upload_session.completed_at is not null then
    return;
  end if;
  if upload_session.expires_at <= now() then
    raise exception 'Credential upload session has expired';
  end if;

  select count(*)
  into document_count
  from jsonb_to_recordset(upload_session.expected_documents) as document(
    kind text,
    storage_path text,
    file_name text,
    content_type text,
    file_size bigint
  );
  if document_count < 2
    or not exists (
      select 1
      from jsonb_to_recordset(upload_session.expected_documents) as document(kind text)
      where document.kind = 'title'
    )
    or not exists (
      select 1
      from jsonb_to_recordset(upload_session.expected_documents) as document(kind text)
      where document.kind = 'license'
    ) then
    raise exception 'At least one title and one license document are required';
  end if;

  insert into public.tutor_credential_documents (
    tutor_user_id,
    kind,
    storage_path,
    file_name,
    content_type,
    file_size
  )
  select
    upload_session.tutor_user_id,
    document.kind,
    document.storage_path,
    document.file_name,
    document.content_type,
    document.file_size
  from jsonb_to_recordset(upload_session.expected_documents) as document(
    kind text,
    storage_path text,
    file_name text,
    content_type text,
    file_size bigint
  );

  update public.tutor_profiles as tutor
  set title_document_path = (
        select document.storage_path
        from jsonb_to_recordset(upload_session.expected_documents) as document(
          kind text,
          storage_path text
        )
        where document.kind = 'title'
        limit 1
      ),
      license_document_path = (
        select document.storage_path
        from jsonb_to_recordset(upload_session.expected_documents) as document(
          kind text,
          storage_path text
        )
        where document.kind = 'license'
        limit 1
      )
  where tutor.user_id = upload_session.tutor_user_id;

  if not found then
    raise exception 'Tutor profile was not found';
  end if;

  update public.tutor_credential_upload_sessions
  set completed_at = now()
  where id = upload_session.id;
end;
$$;

revoke all on function public.finalize_tutor_credential_upload(uuid, text) from public, anon, authenticated;
grant execute on function public.finalize_tutor_credential_upload(uuid, text) to service_role;

create or replace function public.reset_tutor_verification_on_credential_document_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.tutor_profiles as tutor
  set verification_status = 'pending',
      credential_submitted_at = now(),
      verification_reviewed_at = null,
      verification_reviewed_by = null,
      verification_rejection_reason = null
  where tutor.user_id = new.tutor_user_id;
  return new;
end;
$$;

drop trigger if exists tutor_credential_document_resets_verification
  on public.tutor_credential_documents;
create trigger tutor_credential_document_resets_verification
  after insert on public.tutor_credential_documents
  for each row execute function public.reset_tutor_verification_on_credential_document_change();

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
      or (
        (
          tutor.title_document_path is not null
          or exists (
            select 1
            from public.tutor_credential_documents as document
            where document.tutor_user_id = tutor.user_id
              and document.kind = 'title'
          )
        )
        and (
          tutor.license_document_path is not null
          or exists (
            select 1
            from public.tutor_credential_documents as document
            where document.tutor_user_id = tutor.user_id
              and document.kind = 'license'
          )
        )
      )
    );

  if not found then
    raise exception 'Tutor credentials were not found, are incomplete, or have already been reviewed';
  end if;
end;
$$;

revoke all on function public.review_tutor_credentials(uuid, text, text) from public, anon;
grant execute on function public.review_tutor_credentials(uuid, text, text) to authenticated;


