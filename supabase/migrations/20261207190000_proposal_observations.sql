alter table public.operation_requests
  add column observations jsonb not null default '{}'::jsonb check (jsonb_typeof(observations) = 'object');

alter table public.adaptation_proposals
  add column observations jsonb not null default '{}'::jsonb check (jsonb_typeof(observations) = 'object');

drop function public.reserve_adaptation_proposal(uuid, uuid, uuid, uuid, uuid, text, text, text, text, integer);

create function public.reserve_adaptation_proposal(
  p_user_id uuid, p_job_id uuid, p_snapshot_id uuid, p_revision_id uuid, p_key uuid,
  p_language text, p_provider text, p_model text, p_prompt_version text, p_schema_version integer,
  p_observations jsonb default '{}'::jsonb
) returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  existing public.operation_requests%rowtype;
  base public.resume_bases%rowtype;
  job public.jobs%rowtype;
  hash text;
  request_id uuid;
begin
  if jsonb_typeof(p_observations) is distinct from 'object'
    or (p_observations - array['facts', 'guidance']) <> '{}'::jsonb
    or coalesce(jsonb_typeof(p_observations->'facts'), 'string') <> 'string'
    or coalesce(jsonb_typeof(p_observations->'guidance'), 'string') <> 'string'
    or coalesce(char_length(p_observations->>'facts'), 0) > 1600
    or coalesce(char_length(p_observations->>'guidance'), 0) > 600
  then
    raise exception 'Invalid proposal observations' using errcode = '22023';
  end if;

  hash := encode(sha256(convert_to((jsonb_build_array(
    p_job_id, p_snapshot_id, p_revision_id, p_language, p_provider, p_model, p_prompt_version, p_schema_version
  ) || case when p_observations = '{}'::jsonb then '[]'::jsonb else jsonb_build_array(p_observations) end)::text, 'UTF8')), 'hex');

  perform pg_advisory_xact_lock(hashtextextended('proposals:' || p_user_id::text, 0));
  select * into existing from public.operation_requests where user_id = p_user_id and idempotency_key = p_key;
  if found then
    if existing.request_hash <> hash then return jsonb_build_object('status', 'conflict'); end if;
    if existing.status = 'ready' then
      return jsonb_build_object('status', 'ready', 'proposalId', existing.resource_id);
    end if;
    if existing.status = 'failed' then return jsonb_build_object('status', existing.failure_code); end if;
    if existing.expires_at <= clock_timestamp() then return jsonb_build_object('status', 'expired'); end if;
    return jsonb_build_object('status', 'pending');
  end if;

  select * into base from public.resume_bases where user_id = p_user_id for share;
  select * into job from public.jobs where user_id = p_user_id and id = p_job_id for share;
  if base.id is null or job.id is null then return jsonb_build_object('status', 'unavailable'); end if;
  if base.active_revision_id is distinct from p_revision_id or job.active_snapshot_id is distinct from p_snapshot_id then
    return jsonb_build_object('status', 'conflict');
  end if;

  if (select count(*) from public.operation_requests where user_id = p_user_id
    and created_at >= date_trunc('day', clock_timestamp(), 'UTC')) >= 10 then
    return jsonb_build_object('status', 'limited');
  end if;

  insert into public.operation_requests(user_id, idempotency_key, request_hash, job_id, job_snapshot_id, base_id,
    base_revision_id, language, provider, model, prompt_version, schema_version, observations)
  values (p_user_id, p_key, hash, job.id, p_snapshot_id, base.id, p_revision_id, p_language,
    p_provider, p_model, p_prompt_version, p_schema_version, p_observations)
  returning id into request_id;
  return jsonb_build_object('status', 'reserved', 'requestId', request_id);
end;
$$;

create or replace function public.complete_adaptation_proposal(p_user_id uuid, p_request_id uuid, p_output jsonb, p_failure text)
returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  reserved public.operation_requests%rowtype;
  proposal_id uuid;
begin
  select * into reserved from public.operation_requests where user_id = p_user_id and id = p_request_id for update;
  if not found then return null; end if;
  if reserved.status = 'ready' then return reserved.resource_id; end if;
  if reserved.status <> 'pending' or reserved.expires_at <= clock_timestamp() then return null; end if;

  if p_failure is not null then
    if p_output is not null or p_failure not in ('invalid_output', 'generation_failed') then
      raise exception 'Invalid proposal failure' using errcode = '22023';
    end if;
    update public.operation_requests set status = 'failed', failure_code = p_failure where id = reserved.id;
    return null;
  end if;

  if p_output is null or jsonb_typeof(p_output) <> 'object' or octet_length(p_output::text) > 65536
    or p_output->'schemaVersion' is distinct from to_jsonb(reserved.schema_version)
    or jsonb_typeof(p_output->'requirements') is distinct from 'array'
    or jsonb_typeof(p_output->'changes') is distinct from 'array'
  then
    raise exception 'Invalid proposal output' using errcode = '22023';
  end if;
  if jsonb_array_length(p_output->'requirements') not between 1 and 24 or jsonb_array_length(p_output->'changes') > 5 then
    raise exception 'Invalid proposal size' using errcode = '22023';
  end if;

  insert into public.adaptation_proposals(user_id, job_id, job_snapshot_id, base_id, base_revision_id,
    input_hash, language, provider, model, prompt_version, schema_version, output_json, observations)
  values (reserved.user_id, reserved.job_id, reserved.job_snapshot_id, reserved.base_id, reserved.base_revision_id,
    reserved.request_hash, reserved.language, reserved.provider, reserved.model, reserved.prompt_version, reserved.schema_version, p_output, reserved.observations)
  returning id into proposal_id;
  update public.operation_requests set status = 'ready', resource_id = proposal_id where id = reserved.id;
  return proposal_id;
end;
$$;

revoke all on function public.reserve_adaptation_proposal(uuid, uuid, uuid, uuid, uuid, text, text, text, text, integer, jsonb)
  from public, anon, authenticated, service_role;
grant execute on function public.reserve_adaptation_proposal(uuid, uuid, uuid, uuid, uuid, text, text, text, text, integer, jsonb)
  to service_role;
