alter table public.resume_versions
  add column attempt_id uuid,
  add column lease_expires_at timestamptz,
  add column ready_at timestamptz,
  add column failure_code text check (failure_code in ('render_failed', 'upload_failed', 'publish_failed')),
  add constraint resume_versions_attempt check (
    (render_status = 'rendering') = (lease_expires_at is not null)
    and (render_status = 'ready') = (ready_at is not null)
    and (render_status = 'failed') = (failure_code is not null)
    and (render_status = 'pending') = (attempt_id is null)
  ),
  add unique (user_id, job_id, id);

alter table public.jobs add column current_version_id uuid,
  add constraint jobs_current_version foreign key (user_id, id, current_version_id)
    references public.resume_versions(user_id, job_id, id);

create table public.resume_artifacts (
  user_id uuid not null,
  version_id uuid not null,
  attempt_id uuid not null,
  format text not null check (format in ('pdf', 'docx')),
  object_key text not null unique,
  sha256 text not null check (sha256 ~ '^[a-f0-9]{64}$'),
  bytes integer not null check (bytes between 1 and 5242880),
  created_at timestamptz not null default now(),
  primary key (version_id, format),
  foreign key (user_id, version_id) references public.resume_versions(user_id, id) on delete cascade,
  check (object_key = user_id::text || '/versions/' || version_id::text || '/' || attempt_id::text || '/' || format)
);

alter table public.resume_artifacts enable row level security;
revoke all on public.resume_artifacts from public, anon, authenticated, service_role;
grant select on public.resume_artifacts to authenticated;
create policy resume_artifacts_read_own on public.resume_artifacts for select to authenticated using (
  user_id = (select auth.uid()) and (select auth.jwt()->>'is_anonymous') is distinct from 'true'
  and exists (select 1 from public.resume_versions v where v.id = version_id and v.render_status = 'ready')
);

create function public.claim_resume_render(p_user_id uuid, p_version_id uuid)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  version public.resume_versions%rowtype;
  token uuid := gen_random_uuid();
begin
  select * into version from public.resume_versions where user_id = p_user_id and id = p_version_id for update;
  if not found then return jsonb_build_object('status', 'unavailable'); end if;
  if version.render_status = 'ready' then return jsonb_build_object('status', 'ready'); end if;
  if version.render_status = 'rendering' and version.lease_expires_at > clock_timestamp() then
    return jsonb_build_object('status', 'rendering');
  end if;
  update public.resume_versions set render_status = 'rendering', attempt_id = token,
    lease_expires_at = clock_timestamp() + interval '90 seconds', failure_code = null where id = p_version_id;
  return jsonb_build_object('status', 'claimed', 'attemptId', token);
end;
$$;

create function public.fail_resume_render(p_user_id uuid, p_version_id uuid, p_attempt_id uuid, p_failure text)
returns boolean
language plpgsql security definer set search_path = ''
as $$
begin
  update public.resume_versions set render_status = 'failed', lease_expires_at = null, failure_code = p_failure
  where user_id = p_user_id and id = p_version_id and attempt_id = p_attempt_id and render_status = 'rendering'
    and lease_expires_at > clock_timestamp() and p_failure in ('render_failed', 'upload_failed', 'publish_failed');
  return found;
end;
$$;

create function public.publish_resume_render(p_user_id uuid, p_version_id uuid, p_attempt_id uuid,
  p_pdf_sha text, p_pdf_bytes integer, p_docx_sha text, p_docx_bytes integer)
returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  version public.resume_versions%rowtype;
  current_id uuid;
  prefix text := p_user_id::text || '/versions/' || p_version_id::text || '/' || p_attempt_id::text || '/';
begin
  select * into version from public.resume_versions where user_id = p_user_id and id = p_version_id;
  if not found then return false; end if;
  select current_version_id into current_id from public.jobs where user_id = p_user_id and id = version.job_id for update;
  if not found then return false; end if;
  select * into version from public.resume_versions where user_id = p_user_id and id = p_version_id for update;
  if not found or version.attempt_id is distinct from p_attempt_id then return false; end if;
  if version.render_status = 'ready' then return true; end if;
  if version.render_status <> 'rendering' or version.lease_expires_at <= clock_timestamp() then return false; end if;

  if not exists (select 1 from storage.objects where bucket_id = 'resume-versions' and name = prefix || 'pdf'
    and metadata->>'size' = p_pdf_bytes::text and metadata->>'mimetype' = 'application/pdf')
    or not exists (select 1 from storage.objects where bucket_id = 'resume-versions' and name = prefix || 'docx'
      and metadata->>'size' = p_docx_bytes::text and metadata->>'mimetype' = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document')
  then return false; end if;

  insert into public.resume_artifacts(user_id, version_id, attempt_id, format, object_key, sha256, bytes) values
    (p_user_id, p_version_id, p_attempt_id, 'pdf', prefix || 'pdf', p_pdf_sha, p_pdf_bytes),
    (p_user_id, p_version_id, p_attempt_id, 'docx', prefix || 'docx', p_docx_sha, p_docx_bytes);
  update public.resume_versions set render_status = 'ready', lease_expires_at = null, ready_at = clock_timestamp()
    where id = p_version_id;
  if current_id is null or version.version_number > (select version_number from public.resume_versions where id = current_id) then
    update public.jobs set current_version_id = p_version_id where user_id = p_user_id and id = version.job_id;
  end if;
  return true;
end;
$$;

revoke all on function public.claim_resume_render(uuid, uuid), public.fail_resume_render(uuid, uuid, uuid, text),
  public.publish_resume_render(uuid, uuid, uuid, text, integer, text, integer) from public, anon, authenticated, service_role;
grant execute on function public.claim_resume_render(uuid, uuid), public.fail_resume_render(uuid, uuid, uuid, text),
  public.publish_resume_render(uuid, uuid, uuid, text, integer, text, integer) to service_role;
