create table public.jobs (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null,
  company text not null,
  active_snapshot_id uuid,
  updated_at timestamptz not null default now(),
  unique (user_id, id)
);

create index jobs_owner_recent on public.jobs (user_id, updated_at desc, id);

create table public.job_snapshots (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  job_id uuid not null,
  snapshot_number integer not null check (snapshot_number > 0),
  title text not null,
  company text not null,
  source_kind text not null check (source_kind in ('url', 'manual')),
  source_url text check (source_url ~ '^https://cvortex[.]vagas[.]solides[.]com[.]br/vaga/[1-9][0-9]{0,11}$'),
  description_text text not null,
  content_hash text not null check (content_hash ~ '^[a-f0-9]{64}$'),
  created_at timestamptz not null default now(),
  unique (user_id, job_id, id),
  unique (job_id, snapshot_number),
  foreign key (user_id, job_id) references public.jobs(user_id, id) on delete cascade,
  check (source_kind <> 'url' or source_url is not null)
);

alter table public.jobs add constraint jobs_active_snapshot
  foreign key (user_id, id, active_snapshot_id) references public.job_snapshots(user_id, job_id, id);

alter table public.jobs enable row level security;
alter table public.job_snapshots enable row level security;

create table public.job_import_attempts (
  user_id uuid primary key references auth.users(id) on delete cascade,
  window_start timestamptz not null,
  attempts integer not null check (attempts between 1 and 6)
);
alter table public.job_import_attempts enable row level security;

revoke all on public.jobs, public.job_snapshots, public.job_import_attempts from public, anon, authenticated;
grant select on public.jobs, public.job_snapshots to authenticated;

create policy jobs_read_own on public.jobs for select to authenticated
  using (user_id = (select auth.uid()) and (select auth.jwt()->>'is_anonymous') is distinct from 'true');
create policy job_snapshots_read_own on public.job_snapshots for select to authenticated
  using (user_id = (select auth.uid()) and (select auth.jwt()->>'is_anonymous') is distinct from 'true');

create function public.confirm_job_snapshot(
  p_job_id uuid, p_expected_snapshot uuid, p_title text, p_company text, p_description text,
  p_source_kind text, p_source_url text
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  owner_id uuid := auth.uid();
  active_id uuid;
  next_number integer;
  snapshot_id uuid;
  checksum text;
begin
  if owner_id is null or auth.jwt()->>'is_anonymous' = 'true' then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_job_id is null or p_title is null or p_company is null or p_description is null
    or char_length(p_title) > 160 or char_length(p_company) > 160 or char_length(p_description) > 30000
    or p_title !~ '[^[:space:]]' or p_description !~ '[^[:space:]]'
    or p_title ~ '[[:cntrl:]]' or p_company ~ '[[:cntrl:]]'
    or p_source_kind is null or p_source_kind not in ('url', 'manual')
    or (p_source_kind = 'url' and p_source_url is null)
    or (p_source_url is not null and p_source_url !~ '^https://cvortex[.]vagas[.]solides[.]com[.]br/vaga/[1-9][0-9]{0,11}$')
  then
    raise exception 'Invalid job snapshot' using errcode = '22023';
  end if;

  if p_expected_snapshot is null then
    insert into public.jobs(id, user_id, title, company) values (p_job_id, owner_id, p_title, p_company)
    on conflict do nothing;
  end if;
  select active_snapshot_id into active_id from public.jobs where user_id = owner_id and id = p_job_id for update;
  if not found then raise exception 'Job unavailable' using errcode = '42501'; end if;

  checksum := encode(sha256(convert_to(jsonb_build_array(p_title, p_company, p_description, p_source_kind, p_source_url)::text, 'UTF8')), 'hex');
  if exists (select 1 from public.job_snapshots where id = active_id and content_hash = checksum) then
    return active_id;
  end if;
  if active_id is distinct from p_expected_snapshot then
    raise exception 'Active job snapshot changed' using errcode = '40001';
  end if;

  select coalesce(max(snapshot_number), 0) + 1 into next_number from public.job_snapshots where job_id = p_job_id;
  insert into public.job_snapshots(user_id, job_id, snapshot_number, title, company, description_text, source_kind, source_url, content_hash)
  values (owner_id, p_job_id, next_number, p_title, p_company, p_description, p_source_kind, p_source_url, checksum)
  returning id into snapshot_id;

  update public.jobs set active_snapshot_id = snapshot_id, title = p_title, company = p_company, updated_at = now()
    where user_id = owner_id and id = p_job_id;
  return snapshot_id;
end;
$$;

create function public.consume_job_import_attempt() returns boolean
language plpgsql security definer set search_path = ''
as $$
declare
  owner_id uuid := auth.uid();
  attempt_time timestamptz := clock_timestamp();
begin
  if owner_id is null or auth.jwt()->>'is_anonymous' = 'true' then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  insert into public.job_import_attempts as quota(user_id, window_start, attempts)
  values (owner_id, attempt_time, 1)
  on conflict (user_id) do update
    set attempts = case when quota.window_start <= attempt_time - interval '60 seconds' then 1 else quota.attempts + 1 end,
        window_start = case when quota.window_start <= attempt_time - interval '60 seconds' then attempt_time else quota.window_start end
    where quota.attempts < 6 or quota.window_start <= attempt_time - interval '60 seconds';
  return found;
end;
$$;

revoke all on function public.confirm_job_snapshot(uuid, uuid, text, text, text, text, text),
  public.consume_job_import_attempt() from public, anon, authenticated;
grant execute on function public.confirm_job_snapshot(uuid, uuid, text, text, text, text, text),
  public.consume_job_import_attempt() to authenticated;
