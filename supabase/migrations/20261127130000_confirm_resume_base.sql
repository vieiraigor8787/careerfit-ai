create function public.confirm_resume_base(p_content jsonb, p_expected_revision uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner_id uuid := auth.uid();
  allowed_fields text[] := array['name', 'email', 'summary', 'experience', 'education', 'skills', 'other'];
  current_base public.resume_bases%rowtype;
  next_number integer;
  revision_id uuid;
  checksum text;
begin
  if owner_id is null or auth.jwt()->>'is_anonymous' = 'true' then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  if p_content is null or jsonb_typeof(p_content) <> 'object' then
    raise exception 'Invalid resume content' using errcode = '22023';
  end if;
  if (p_content - allowed_fields) <> '{}'::jsonb
    or exists (
      select 1 from unnest(allowed_fields) as fields(field_name)
      where jsonb_typeof(p_content -> field_name) is distinct from 'string'
    )
    or char_length(p_content ->> 'name') not between 1 and 160
    or (p_content ->> 'name') ~ '[[:cntrl:]]'
    or (p_content ->> 'name') !~ '[^[:space:]]'
    or char_length(p_content ->> 'email') > 254
    or (
      (p_content ->> 'email') <> ''
      and (p_content ->> 'email') !~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$'
    )
    or char_length(concat(p_content->>'summary', p_content->>'experience', p_content->>'education',
      p_content->>'skills', p_content->>'other')) > 30000
    or concat(p_content->>'summary', p_content->>'experience', p_content->>'education',
      p_content->>'skills', p_content->>'other') !~ '[^[:space:]]'
  then
    raise exception 'Invalid resume content' using errcode = '22023';
  end if;

  insert into public.resume_bases(user_id) values (owner_id) on conflict (user_id) do nothing;
  select * into strict current_base from public.resume_bases where user_id = owner_id for update;
  checksum := encode(sha256(convert_to(p_content::text, 'UTF8')), 'hex');

  if exists (
    select 1 from public.resume_base_revisions
    where id = current_base.active_revision_id and content_hash = checksum and content_json = p_content
  ) then
    return current_base.active_revision_id;
  end if;

  if current_base.active_revision_id is distinct from p_expected_revision then
    raise exception 'Active revision changed' using errcode = '40001';
  end if;

  select coalesce(max(revision_number), 0) + 1 into next_number
    from public.resume_base_revisions where base_id = current_base.id;
  insert into public.resume_base_revisions(
    user_id, base_id, revision_number, schema_version, content_json, content_hash
  ) values (owner_id, current_base.id, next_number, 1, p_content, checksum)
  returning id into revision_id;

  update public.resume_bases set active_revision_id = revision_id where id = current_base.id;
  return revision_id;
end;
$$;

create function public.activate_resume_revision(p_revision uuid, p_expected_revision uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner_id uuid := auth.uid();
  current_base public.resume_bases%rowtype;
begin
  if owner_id is null or auth.jwt()->>'is_anonymous' = 'true' then
    raise exception 'Authentication required' using errcode = '42501';
  end if;

  select * into current_base from public.resume_bases where user_id = owner_id for update;
  if not found or not exists (
    select 1 from public.resume_base_revisions
    where user_id = owner_id and base_id = current_base.id and id = p_revision
  ) then
    return false;
  end if;
  if current_base.active_revision_id = p_revision then return true; end if;
  if current_base.active_revision_id is distinct from p_expected_revision then
    raise exception 'Active revision changed' using errcode = '40001';
  end if;
  update public.resume_bases set active_revision_id = p_revision where id = current_base.id;
  return true;
end;
$$;

revoke all on function public.confirm_resume_base(jsonb, uuid) from public, anon, authenticated;
revoke all on function public.activate_resume_revision(uuid, uuid) from public, anon, authenticated;
grant execute on function public.confirm_resume_base(jsonb, uuid) to authenticated;
grant execute on function public.activate_resume_revision(uuid, uuid) to authenticated;
