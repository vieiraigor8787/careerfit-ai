alter table public.operation_requests add column generation_metrics jsonb;
grant select (id, generation_metrics) on public.operation_requests to service_role;

create function public.record_adaptation_result(
  p_user_id uuid, p_request_id uuid, p_output jsonb, p_failure text, p_metrics jsonb
) returns uuid
language plpgsql security definer set search_path = ''
as $$
declare
  request public.operation_requests%rowtype;
  proposal_id uuid;
  metric_keys text[] := array['outcome', 'elapsedMs', 'resolvedModel', 'inputTokens', 'outputTokens', 'costUsd'];
begin
  select * into request from public.operation_requests where user_id = p_user_id and id = p_request_id for update;
  if not found then return null; end if;
  if request.status = 'ready' then return request.resource_id; end if;
  if request.status <> 'pending' or request.expires_at <= clock_timestamp() then return null; end if;

  if p_metrics is null or jsonb_typeof(p_metrics) <> 'object' or (p_metrics - metric_keys) <> '{}'::jsonb
    or not (p_metrics ?& metric_keys)
    or coalesce(p_metrics->>'outcome', '') not in ('success', 'invalid_output', 'network', 'timeout', 'rate_limited', 'refused', 'incomplete', 'upstream')
    or (p_metrics->>'outcome' = 'success') <> (p_failure is null)
    or jsonb_typeof(p_metrics->'elapsedMs') <> 'number'
    or (p_metrics->>'resolvedModel' is not null and p_metrics->>'resolvedModel' !~ '^[A-Za-z0-9][A-Za-z0-9._~:/-]{0,119}$')
    or jsonb_typeof(p_metrics->'inputTokens') not in ('null', 'number')
    or jsonb_typeof(p_metrics->'outputTokens') not in ('null', 'number')
    or jsonb_typeof(p_metrics->'costUsd') not in ('null', 'number')
  then
    raise exception 'Invalid proposal metrics' using errcode = '22023';
  end if;

  proposal_id := public.complete_adaptation_proposal(p_user_id, p_request_id, p_output, p_failure);
  update public.operation_requests set generation_metrics = p_metrics where id = request.id and status in ('ready', 'failed');
  return proposal_id;
end;
$$;

revoke all on function public.record_adaptation_result(uuid, uuid, jsonb, text, jsonb) from public, anon, authenticated, service_role;
grant execute on function public.record_adaptation_result(uuid, uuid, jsonb, text, jsonb) to service_role;
