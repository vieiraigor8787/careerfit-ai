create table public.resume_bases (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  active_revision_id uuid,
  created_at timestamptz not null default now(),
  unique (user_id, id)
);

create table public.resume_base_revisions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  base_id uuid not null,
  revision_number integer not null check (revision_number > 0),
  source_object_key text,
  schema_version integer not null check (schema_version > 0),
  content_json jsonb not null check (jsonb_typeof(content_json) = 'object'),
  content_hash text not null check (content_hash ~ '^[a-f0-9]{64}$'),
  confirmed_at timestamptz not null default now(),
  unique (base_id, revision_number),
  unique (user_id, base_id, id),
  foreign key (user_id, base_id) references public.resume_bases(user_id, id) on delete cascade,
  check (source_object_key is null or split_part(source_object_key, '/', 1) = user_id::text)
);

alter table public.resume_bases add constraint resume_bases_active_revision
  foreign key (user_id, id, active_revision_id)
  references public.resume_base_revisions(user_id, base_id, id);

alter table public.resume_bases enable row level security;
alter table public.resume_base_revisions enable row level security;

revoke all on public.resume_bases, public.resume_base_revisions from public, anon, authenticated;
grant select on public.resume_bases, public.resume_base_revisions to authenticated;
grant select, insert, update, delete on public.resume_bases, public.resume_base_revisions to service_role;

create policy resume_bases_read_own on public.resume_bases
  for select to authenticated
  using (user_id = (select auth.uid()) and (select auth.jwt()->>'is_anonymous') is distinct from 'true');

create policy resume_base_revisions_read_own on public.resume_base_revisions
  for select to authenticated
  using (user_id = (select auth.uid()) and (select auth.jwt()->>'is_anonymous') is distinct from 'true');

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values
  ('resume-originals', 'resume-originals', false, 5242880,
    array['application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document']),
  ('resume-versions', 'resume-versions', false, 5242880,
    array['application/pdf', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document']);

create policy resume_buckets_server_only on storage.objects
  as restrictive for all to anon, authenticated
  using (bucket_id not in ('resume-originals', 'resume-versions'))
  with check (bucket_id not in ('resume-originals', 'resume-versions'));
