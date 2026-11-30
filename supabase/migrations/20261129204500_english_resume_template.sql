create or replace function public.save_proposal_review(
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
    )) or (p_template_version is distinct from 'ats-standard-v1'
      and (p_template_version is distinct from 'ats-standard-en-v1' or proposal.language <> 'en'))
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
