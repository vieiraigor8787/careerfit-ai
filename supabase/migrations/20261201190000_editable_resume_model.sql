create or replace function public.confirm_resume_base(p_content jsonb, p_expected_revision uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner_id uuid := auth.uid();
  allowed_fields text[] := array['name', 'email', 'summary', 'experience', 'education', 'skills', 'other'];
  model_fields text[] := array['professionalTitle', 'city', 'phone', 'linkedin', 'github', 'portfolio', 'projects', 'languages', 'certifications'];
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
  if (p_content - allowed_fields - model_fields - 'examples' - 'modelVersion') <> '{}'::jsonb
    or (p_content ? 'modelVersion' and (
      p_content -> 'modelVersion' is distinct from '1'::jsonb
      or exists (
        select 1 from unnest(model_fields) as fields(field_name)
        where jsonb_typeof(p_content -> field_name) is distinct from 'string'
      )
      or exists (
        select 1 from (values ('professionalTitle', 180), ('city', 120), ('phone', 60),
          ('linkedin', 500), ('github', 500), ('portfolio', 500)) as limits(field_name, max_length)
        where char_length(p_content ->> field_name) > max_length
          or (p_content ->> field_name) ~ '[[:cntrl:]]'
      )
    ))
    or (not (p_content ? 'modelVersion') and p_content ?| model_fields)
    or (p_content ? 'examples' and (
      jsonb_typeof(p_content -> 'examples') is distinct from 'string'
      or char_length(p_content ->> 'examples') not between 1 and 4000
    ))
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
      p_content->>'skills', p_content->>'other', p_content->>'projects',
      p_content->>'languages', p_content->>'certifications')) > 30000
    or concat(p_content->>'summary', p_content->>'experience', p_content->>'education',
      p_content->>'skills', p_content->>'other', p_content->>'projects',
      p_content->>'languages', p_content->>'certifications') !~ '[^[:space:]]'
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
  ) values (owner_id, current_base.id, next_number, case when p_content ? 'modelVersion' then 2 else 1 end, p_content, checksum)
  returning id into revision_id;

  update public.resume_bases set active_revision_id = revision_id where id = current_base.id;
  return revision_id;
end;
$$;
