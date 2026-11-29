alter table public.jobs add column last_version_number integer not null default 0 check (last_version_number >= 0);
alter table public.adaptation_proposals add unique (user_id, job_id, id);

create table public.proposal_reviews (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  proposal_id uuid not null,
  revision_number integer not null check (revision_number > 0),
  accepted_ids text[] not null check (cardinality(accepted_ids) <= 5),
  content_json jsonb not null check (jsonb_typeof(content_json) = 'object'),
  review_hash text not null check (review_hash ~ '^[a-f0-9]{64}$'),
  template_version text not null,
  created_at timestamptz not null default now(),
  unique (proposal_id, revision_number),
  unique (user_id, proposal_id, id),
  foreign key (user_id, proposal_id) references public.adaptation_proposals(user_id, id) on delete cascade
);

create table public.resume_versions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  job_id uuid not null,
  version_number integer not null check (version_number > 0),
  proposal_id uuid not null unique,
  review_id uuid not null unique,
  approved_hash text not null check (approved_hash ~ '^[a-f0-9]{64}$'),
  approved_by uuid not null check (approved_by = user_id),
  approved_at timestamptz not null default now(),
  render_status text not null default 'pending' check (render_status in ('pending', 'rendering', 'ready', 'failed')),
  unique (job_id, version_number),
  unique (user_id, id),
  foreign key (user_id, job_id, proposal_id) references public.adaptation_proposals(user_id, job_id, id) on delete cascade,
  foreign key (user_id, proposal_id, review_id) references public.proposal_reviews(user_id, proposal_id, id) on delete cascade
);

create table public.proposal_approval_requests (
  user_id uuid not null,
  idempotency_key uuid not null,
  version_id uuid not null,
  primary key (user_id, idempotency_key),
  foreign key (user_id, version_id) references public.resume_versions(user_id, id) on delete cascade
);

alter table public.proposal_reviews enable row level security;
alter table public.resume_versions enable row level security;
alter table public.proposal_approval_requests enable row level security;
revoke all on public.proposal_reviews, public.resume_versions, public.proposal_approval_requests from public, anon, authenticated, service_role;
grant select on public.proposal_reviews, public.resume_versions to authenticated;
create policy proposal_reviews_read_own on public.proposal_reviews for select to authenticated
  using (user_id = (select auth.uid()) and (select auth.jwt()->>'is_anonymous') is distinct from 'true');
create policy resume_versions_read_own on public.resume_versions for select to authenticated
  using (user_id = (select auth.uid()) and (select auth.jwt()->>'is_anonymous') is distinct from 'true');

create function public.save_proposal_review(
  p_user_id uuid, p_proposal_id uuid, p_expected_review_id uuid, p_accepted_ids text[], p_content jsonb, p_template_version text
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  proposal public.adaptation_proposals%rowtype;
  current_review public.proposal_reviews%rowtype;
  active_revision uuid;
  active_snapshot uuid;
  checksum text;
  new_id uuid;
begin
  select * into proposal from public.adaptation_proposals where user_id = p_user_id and id = p_proposal_id;
  if not found then return jsonb_build_object('status', 'unavailable'); end if;

  select active_revision_id into active_revision from public.resume_bases where user_id = p_user_id and id = proposal.base_id for share;
  select active_snapshot_id into active_snapshot from public.jobs where user_id = p_user_id and id = proposal.job_id for share;
  perform 1 from public.adaptation_proposals where user_id = p_user_id and id = p_proposal_id for update;
  if not found then return jsonb_build_object('status', 'unavailable'); end if;
  if active_revision is distinct from proposal.base_revision_id or active_snapshot is distinct from proposal.job_snapshot_id
    or exists (select 1 from public.resume_versions where proposal_id = p_proposal_id) then
    return jsonb_build_object('status', 'conflict');
  end if;

  if p_accepted_ids is null or cardinality(p_accepted_ids) > 5
    or cardinality(p_accepted_ids) <> (select count(distinct value) from unnest(p_accepted_ids) as ids(value))
    or exists (select 1 from unnest(p_accepted_ids) as ids(value) where not exists (
      select 1 from jsonb_array_elements(proposal.output_json->'changes') as changes(change) where change->>'id' = ids.value
    )) or p_template_version is distinct from 'ats-standard-v1'
    or p_content is null or jsonb_typeof(p_content) <> 'object' or octet_length(p_content::text) > 128000
  then
    return jsonb_build_object('status', 'invalid');
  end if;

  checksum := encode(sha256(convert_to(jsonb_build_array('review-v1', p_proposal_id, proposal.base_revision_id,
    proposal.job_snapshot_id, proposal.language, p_accepted_ids, p_template_version, p_content)::text, 'UTF8')), 'hex');
  select * into current_review from public.proposal_reviews where proposal_id = p_proposal_id order by revision_number desc limit 1;
  if current_review.review_hash = checksum then return jsonb_build_object('status', 'saved', 'reviewId', current_review.id); end if;
  if current_review.id is distinct from p_expected_review_id then return jsonb_build_object('status', 'conflict'); end if;

  insert into public.proposal_reviews(user_id, proposal_id, revision_number, accepted_ids, content_json, review_hash, template_version)
  values (p_user_id, p_proposal_id, coalesce(current_review.revision_number, 0) + 1, p_accepted_ids, p_content, checksum, p_template_version)
  returning id into new_id;
  return jsonb_build_object('status', 'saved', 'reviewId', new_id);
end;
$$;

create function public.approve_proposal_review(p_proposal_id uuid, p_review_id uuid, p_review_hash text, p_key uuid)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  owner_id uuid := auth.uid();
  proposal public.adaptation_proposals%rowtype;
  current_review public.proposal_reviews%rowtype;
  version public.resume_versions%rowtype;
  active_revision uuid;
  current_job public.jobs%rowtype;
begin
  if owner_id is null or auth.jwt()->>'is_anonymous' = 'true' then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_key is null or p_review_id is null or p_review_hash is null or p_review_hash !~ '^[a-f0-9]{64}$' then
    return jsonb_build_object('status', 'invalid');
  end if;
  perform pg_advisory_xact_lock(hashtextextended('approval:' || owner_id::text, 0));
  select v.* into version from public.proposal_approval_requests a join public.resume_versions v on v.id = a.version_id and v.user_id = a.user_id
    where a.user_id = owner_id and a.idempotency_key = p_key;
  if found then
    if version.proposal_id is distinct from p_proposal_id or version.review_id is distinct from p_review_id or version.approved_hash <> p_review_hash then
      return jsonb_build_object('status', 'conflict');
    end if;
    return jsonb_build_object('status', 'approved', 'versionId', version.id);
  end if;

  select * into proposal from public.adaptation_proposals where user_id = owner_id and id = p_proposal_id;
  if not found then return jsonb_build_object('status', 'unavailable'); end if;

  select active_revision_id into active_revision from public.resume_bases where user_id = owner_id and id = proposal.base_id for share;
  select * into current_job from public.jobs where user_id = owner_id and id = proposal.job_id for update;
  perform 1 from public.adaptation_proposals where user_id = owner_id and id = p_proposal_id for update;
  if not found then return jsonb_build_object('status', 'unavailable'); end if;

  select * into version from public.resume_versions where proposal_id = p_proposal_id;
  if found then
    if version.review_id is distinct from p_review_id or version.approved_hash <> p_review_hash then
      return jsonb_build_object('status', 'conflict');
    end if;
  else
    select * into current_review from public.proposal_reviews where proposal_id = p_proposal_id order by revision_number desc limit 1;
    if current_review.id is distinct from p_review_id or current_review.review_hash is distinct from p_review_hash
      or active_revision is distinct from proposal.base_revision_id or current_job.active_snapshot_id is distinct from proposal.job_snapshot_id then
      return jsonb_build_object('status', 'conflict');
    end if;

    update public.jobs set last_version_number = last_version_number + 1 where id = current_job.id and user_id = owner_id
      returning last_version_number into current_job.last_version_number;
    insert into public.resume_versions(user_id, job_id, version_number, proposal_id, review_id, approved_hash, approved_by)
    values (owner_id, current_job.id, current_job.last_version_number, p_proposal_id, p_review_id, p_review_hash, owner_id)
    returning * into version;
  end if;

  insert into public.proposal_approval_requests(user_id, idempotency_key, version_id) values (owner_id, p_key, version.id);
  return jsonb_build_object('status', 'approved', 'versionId', version.id);
end;
$$;

revoke all on function public.save_proposal_review(uuid, uuid, uuid, text[], jsonb, text),
  public.approve_proposal_review(uuid, uuid, text, uuid) from public, anon, authenticated, service_role;
grant execute on function public.save_proposal_review(uuid, uuid, uuid, text[], jsonb, text) to service_role;
grant execute on function public.approve_proposal_review(uuid, uuid, text, uuid) to authenticated;
