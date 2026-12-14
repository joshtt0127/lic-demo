-- PF3 · Create and publish a project (User Flow Production, S‑09 to S‑13, S‑16).
--
-- Draft  → the project has a title; nothing is visible to talents.
-- Live   → « Publish » (Project Admin or Decider), once the brief is complete:
--          title, type, location, deadline, and one role with a name, a
--          description and audition instructions. Checked roles go live; the
--          others stay Draft until « Publish role ».
-- Selection → « End submissions » or the deadline: no new applications.
--          « Reopen submissions » with a new deadline brings it back to Live.
--
-- One casting per project: the casting call carries location, deadline, pay,
-- visibility (Open · Unlisted · Closed) and instructions.

alter type public.project_status add value if not exists 'selection' after 'casting';

-- ── Roles: Draft until published ───────────────────────────────────────────

alter table public.roles
  add column if not exists published_at timestamptz,
  add column if not exists talent_type text,
  add column if not exists selftape_max_seconds integer
    check (selftape_max_seconds is null or selftape_max_seconds between 10 and 600);

comment on column public.roles.published_at is 'Null = Draft role, invisible to talents (PF3 « Publish role »).';
comment on column public.roles.talent_type is 'Actor, presenter, voice, dancer, contestant… free text, structured from Q1.';
comment on column public.roles.selftape_max_seconds is 'Maximum self-tape length for this role.';

-- Roles of a casting already published were published with it.
update public.roles r
   set published_at = coalesce(c.published_at, r.created_at)
  from public.casting_calls c
 where c.id = r.casting_call_id
   and c.status in ('published', 'closed', 'archived')
   and r.published_at is null;

-- « Continue setup »: the step the creator left (null once published).
alter table public.projects
  add column if not exists setup_step smallint check (setup_step is null or setup_step between 1 and 3);

-- ── A Draft role is invisible to talents, and nobody applies to it ─────────

drop policy if exists roles_read on public.roles;
create policy roles_read on public.roles
  for select to authenticated
  using (
    (published_at is not null and public.casting_call_is_public(casting_call_id))
    or public.can_see_project(public.casting_call_project_id(casting_call_id))
    or public.talent_applied_to_role(id)
  );

drop policy if exists roles_read_anon on public.roles;
create policy roles_read_anon on public.roles
  for select to anon
  using (published_at is not null and public.casting_is_openly_readable(casting_call_id));

create or replace function public.role_is_public(p_role uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
      from public.roles r
      join public.casting_calls c on c.id = r.casting_call_id
     where r.id = p_role
       and r.published_at is not null
       and c.status = 'published'
       and c.visibility = 'public'
  );
$$;

-- ── What « Publish » needs, as a list the form can show ────────────────────

/** The missing items, in words, for the project and the roles about to go live. Empty = ready. */
create or replace function public.publish_missing(p_project uuid, p_roles uuid[])
returns text[]
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v_project public.projects;
  v_casting public.casting_calls;
  v_missing text[] := '{}';
begin
  select * into v_project from public.projects where id = p_project;
  select * into v_casting from public.casting_calls where project_id = p_project order by created_at limit 1;
  if v_project.id is null then
    return array['The project'];
  end if;
  if coalesce(btrim(v_project.title), '') = '' then v_missing := v_missing || 'Title'::text; end if;
  if coalesce(btrim(v_project.production_type), '') = '' then v_missing := v_missing || 'Type'::text; end if;
  if v_casting.id is null or coalesce(btrim(v_casting.location), '') = '' then v_missing := v_missing || 'Location'::text; end if;
  if v_casting.id is null or v_casting.deadline_at is null then
    v_missing := v_missing || 'Deadline'::text;
  elsif v_casting.deadline_at <= now() then
    v_missing := v_missing || 'A deadline in the future'::text;
  end if;
  if not exists (
    select 1 from public.roles r
     where r.casting_call_id = v_casting.id
       and (r.id = any (coalesce(p_roles, '{}')) or r.published_at is not null)
       and coalesce(btrim(r.name), '') <> ''
       and coalesce(btrim(r.description), '') <> ''
       and coalesce(btrim(r.selftape_instructions), '') <> ''
  ) then
    v_missing := v_missing || 'One role with a name, a description and audition instructions'::text;
  end if;
  return v_missing;
end;
$$;

revoke execute on function public.publish_missing(uuid, uuid[]) from anon;

/** S‑12 « Publish »: the project goes Live with the roles checked « Publish now ». */
create or replace function public.publish_project(p_project uuid, p_roles uuid[])
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_casting uuid;
  v_missing text[];
  v_role    uuid;
begin
  if not public.can_edit_project(p_project) then
    raise exception 'Only a Project Admin or a Decider can publish' using errcode = '42501';
  end if;
  v_missing := public.publish_missing(p_project, p_roles);
  if array_length(v_missing, 1) > 0 then
    raise exception 'Before publishing: %', array_to_string(v_missing, ', ') using errcode = '22023';
  end if;
  select id into v_casting from public.casting_calls where project_id = p_project order by created_at limit 1;

  update public.casting_calls
     set status = 'published', published_at = coalesce(published_at, now())
   where id = v_casting;

  for v_role in
    update public.roles set published_at = now()
     where casting_call_id = v_casting and id = any (coalesce(p_roles, '{}')) and published_at is null
    returning id
  loop
    insert into public.events (type, actor_id, entity_type, entity_id, org_id, project_id, role_id, source)
    values ('ROLE_PUBLISHED', auth.uid(), 'role', v_role, public.project_org_id(p_project), p_project, v_role, 'app');
  end loop;

  update public.projects set status = 'casting', setup_step = null where id = p_project;

  insert into public.events (type, actor_id, entity_type, entity_id, org_id, project_id, source, metadata)
  values ('CASTING_PUBLISHED', auth.uid(), 'casting_call', v_casting, public.project_org_id(p_project), p_project, 'app',
          jsonb_build_object('roles', coalesce(array_length(p_roles, 1), 0)));
end;
$$;

/** S‑16 « Publish role »: a Draft role goes live; the project with it if it was still Draft. */
create or replace function public.publish_role(p_role uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_project uuid := public.role_project_id(p_role);
  v_status  text;
begin
  if v_project is null then
    raise exception 'This role does not exist' using errcode = 'P0002';
  end if;
  select status::text into v_status from public.projects where id = v_project;
  if v_status = 'draft' then
    perform public.publish_project(v_project, array[p_role]);
    return;
  end if;
  if not public.can_edit_project(v_project) then
    raise exception 'Only a Project Admin or a Decider can publish a role' using errcode = '42501';
  end if;
  if exists (
    select 1 from public.roles r where r.id = p_role
       and (coalesce(btrim(r.description), '') = '' or coalesce(btrim(r.selftape_instructions), '') = '')
  ) then
    raise exception 'A role needs a description and audition instructions before it goes live' using errcode = '22023';
  end if;
  update public.roles set published_at = now() where id = p_role and published_at is null;
  if found then
    insert into public.events (type, actor_id, entity_type, entity_id, org_id, project_id, role_id, source)
    values ('ROLE_PUBLISHED', auth.uid(), 'role', p_role, public.project_org_id(v_project), v_project, p_role, 'app');
  end if;
end;
$$;

/** « End submissions »: Selection, no new applications. Applications received stay. */
create or replace function public.end_submissions(p_project uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.can_edit_project(p_project) then
    raise exception 'Only a Project Admin or a Decider can end submissions' using errcode = '42501';
  end if;
  if (select status::text from public.projects where id = p_project) <> 'casting' then
    raise exception 'Only a Live project takes submissions' using errcode = '22023';
  end if;
  perform public.move_to_selection(p_project, 'ended');
end;
$$;

/** Live → Selection, by hand (« ended ») or because the deadline passed (« deadline »). */
create or replace function public.move_to_selection(p_project uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.casting_calls set status = 'closed' where project_id = p_project and status = 'published';
  update public.projects set status = 'selection' where id = p_project and status::text = 'casting';
  insert into public.events (type, actor_id, entity_type, entity_id, org_id, project_id, source, metadata)
  values ('SUBMISSIONS_ENDED', auth.uid(), 'project', p_project, public.project_org_id(p_project), p_project,
          case when auth.uid() is null then 'system' else 'app' end,
          jsonb_build_object('reason', p_reason));
end;
$$;

revoke execute on function public.move_to_selection(uuid, text) from anon, authenticated;

/** « Reopen submissions » (Selection only), with a new deadline: back to Live. */
create or replace function public.reopen_submissions(p_project uuid, p_deadline timestamptz)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not public.can_edit_project(p_project) then
    raise exception 'Only a Project Admin or a Decider can reopen submissions' using errcode = '42501';
  end if;
  if (select status::text from public.projects where id = p_project) <> 'selection' then
    raise exception 'Only a project in Selection can reopen' using errcode = '22023';
  end if;
  if p_deadline is null or p_deadline <= now() then
    raise exception 'Choose a new deadline in the future' using errcode = '22023';
  end if;
  update public.casting_calls set status = 'published', deadline_at = p_deadline where project_id = p_project;
  update public.projects set status = 'casting' where id = p_project;
  insert into public.events (type, actor_id, entity_type, entity_id, org_id, project_id, source, metadata)
  values ('SUBMISSIONS_REOPENED', auth.uid(), 'project', p_project, public.project_org_id(p_project), p_project, 'app',
          jsonb_build_object('deadline', p_deadline));
end;
$$;

/** The deadline reached: Live projects move to Selection on their own. */
create or replace function public.sweep_submission_deadlines()
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  v_project uuid;
  v_count   integer := 0;
begin
  for v_project in
    select p.id
      from public.projects p
      join public.casting_calls c on c.project_id = p.id
     where p.status::text = 'casting'
       and c.status = 'published'
       and c.deadline_at is not null
       and c.deadline_at <= now()
  loop
    perform public.move_to_selection(v_project, 'deadline');
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

revoke execute on function public.sweep_submission_deadlines() from anon, authenticated;

do $$ begin
  perform cron.schedule('sweep-submission-deadlines', '*/5 * * * *', 'select public.sweep_submission_deadlines()');
exception when others then null; end $$;

-- ── Duplicate (S‑10 « Start from an existing project ») ────────────────────

/**
 * Copies type, genre, company, director, pay, location, instructions,
 * visibility, team mode, team and, on request, poster, brief video and roles.
 * Never the title (given here), dates, deadline, auditions, ratings,
 * statuses, Wall or history. The copy is a Draft; the original is untouched.
 */
create or replace function public.duplicate_project(
  p_source uuid,
  p_title text,
  p_with_poster boolean default true,
  p_with_brief boolean default true,
  p_with_roles boolean default true
)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_src     public.projects;
  v_cast    public.casting_calls;
  v_project uuid;
  v_casting uuid;
  v_role    record;
  v_new_role uuid;
begin
  select * into v_src from public.projects where id = p_source;
  if v_src.id is null or not public.can_see_project(p_source) then
    raise exception 'This project is not available' using errcode = '42501';
  end if;
  if not public.can_manage_org(v_src.org_id) then
    raise exception 'Your role cannot create a project' using errcode = '42501';
  end if;
  if coalesce(btrim(p_title), '') = '' then
    raise exception 'Give the new project a title' using errcode = '22023';
  end if;

  insert into public.projects
    (org_id, title, production_type, genre, company_name, director_name, casting_director_name,
     poster_url, status, created_by, team_mode, permissions, duplicated_from, setup_step, director_brief)
  values
    (v_src.org_id, btrim(p_title), v_src.production_type, v_src.genre, v_src.company_name, v_src.director_name,
     v_src.casting_director_name, case when p_with_poster then v_src.poster_url end, 'draft', auth.uid(),
     v_src.team_mode, v_src.permissions, p_source, 1, v_src.director_brief)
  returning id into v_project;

  -- The team, as it was (the creator is already Decider + Project Admin by trigger).
  insert into public.project_members (project_id, profile_id, role, project_role, is_project_admin, added_by)
  select v_project, m.profile_id, m.role, m.project_role, m.is_project_admin, auth.uid()
    from public.project_members m
   where m.project_id = p_source and m.profile_id <> auth.uid()
  on conflict (project_id, profile_id) do nothing;

  select * into v_cast from public.casting_calls where project_id = p_source order by created_at limit 1;
  insert into public.casting_calls (project_id, title, description, location, compensation, visibility, format, status, created_by)
  values (v_project, btrim(p_title), v_cast.description, v_cast.location, v_cast.compensation,
          coalesce(v_cast.visibility, 'public'), coalesce(v_cast.format, 'scripted'), 'draft', auth.uid())
  returning id into v_casting;

  if p_with_roles and v_cast.id is not null then
    for v_role in select * from public.roles where casting_call_id = v_cast.id order by sort_order, created_at loop
      insert into public.roles
        (casting_call_id, name, description, role_type, role_group, gender_pref, playing_age_min, playing_age_max,
         location, languages, accents, skills, requirements, compensation, selftape_instructions, sides_url,
         audition_flow, sort_order, self_tape_required, talent_type, selftape_max_seconds)
      values
        (v_casting, v_role.name, v_role.description, v_role.role_type, v_role.role_group, v_role.gender_pref,
         v_role.playing_age_min, v_role.playing_age_max, v_role.location, v_role.languages, v_role.accents,
         v_role.skills, v_role.requirements, v_role.compensation, v_role.selftape_instructions, v_role.sides_url,
         v_role.audition_flow, v_role.sort_order, v_role.self_tape_required, v_role.talent_type,
         v_role.selftape_max_seconds)
      returning id into v_new_role;
      if p_with_brief then
        insert into public.brief_videos (project_id, role_id, url, media_asset_id, duration_s, visibility, recorded_by)
        select v_project, v_new_role, b.url, b.media_asset_id, b.duration_s, b.visibility, auth.uid()
          from public.brief_videos b where b.role_id = v_role.id;
      end if;
    end loop;
  end if;

  if p_with_brief then
    insert into public.brief_videos (project_id, role_id, url, media_asset_id, duration_s, visibility, recorded_by)
    select v_project, null, b.url, b.media_asset_id, b.duration_s, b.visibility, auth.uid()
      from public.brief_videos b where b.project_id = p_source and b.role_id is null;
  end if;

  insert into public.events (type, actor_id, entity_type, entity_id, org_id, project_id, source, metadata)
  values ('PROJECT_DUPLICATED', auth.uid(), 'project', v_project, v_src.org_id, v_project, 'app',
          jsonb_build_object('from', p_source, 'poster', p_with_poster, 'brief', p_with_brief, 'roles', p_with_roles));
  return v_project;
end;
$$;

revoke execute on function public.publish_project(uuid, uuid[]) from anon;
revoke execute on function public.publish_role(uuid) from anon;
revoke execute on function public.end_submissions(uuid) from anon;
revoke execute on function public.reopen_submissions(uuid, timestamptz) from anon;
revoke execute on function public.duplicate_project(uuid, text, boolean, boolean, boolean) from anon;
