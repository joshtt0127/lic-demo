-- Production foundations (User Flow Production, Production Spec — 9 Dec. 2026).
--
-- Three things change at the root, before any screen:
--
--   1. **The team of a project.** Access moves from the organization to the
--      project. Each person on a project has a project role — Decider,
--      Reviewer or Viewer — and may also be its Project Admin. The org keeps
--      three levels (Owner, Admin, Member); a Guest is simply a Production user
--      on a project of an org they do not belong to.
--
--   2. **Who may decide what.** Each project has a team mode (Solo, Team,
--      Large team) and a permissions matrix: for each decision (shortlisted,
--      passed, callback, cast), whether a Decider / a Reviewer may make it.
--      A rating (No · Maybe · Yes) is an opinion and never changes a status.
--
--   3. **Six candidate statuses, everywhere.** New · In review · Shortlisted ·
--      Callback · Cast · Passed. The database keeps its enum values (the
--      deployed app reads them) but they now mean exactly these six:
--        submitted = New, under_review = In review, not_selected = Passed.
--      `viewed` and `offer` are retired: existing rows move to In review and
--      Callback, and no transition leads to them any more. The first open by
--      anyone on the team moves New to In review; undoing a decision moves
--      the candidate back to In review, never to New.

-- ── 1. Project team ────────────────────────────────────────────────────────

do $$ begin
  create type public.project_role as enum ('decider', 'reviewer', 'viewer');
exception when duplicate_object then null; end $$;

do $$ begin
  create type public.team_mode as enum ('solo', 'team', 'large_team');
exception when duplicate_object then null; end $$;

alter table public.project_members
  add column if not exists project_role     public.project_role not null default 'viewer',
  add column if not exists is_project_admin boolean not null default false,
  add column if not exists added_by         uuid references public.profiles (id) on delete set null;

comment on column public.project_members.role is
  'Legacy (org role copied at the time). Use project_role and is_project_admin.';
comment on column public.project_members.project_role is
  'Decider, Reviewer or Viewer on this project (Production Spec, « Team castings »).';
comment on column public.project_members.is_project_admin is
  'Manages the project team. Distinct from deciding: a producer can manage without deciding.';

create index if not exists project_members_profile_idx on public.project_members (profile_id);

alter table public.projects
  add column if not exists team_mode       public.team_mode not null default 'team',
  add column if not exists permissions     jsonb not null default '{}'::jsonb,
  add column if not exists duplicated_from uuid references public.projects (id) on delete set null;

comment on column public.projects.permissions is
  'Permissions matrix: {"decider": {decision: bool}, "reviewer": {decision: bool}}. Empty = default for the team mode.';
comment on column public.projects.duplicated_from is
  'The project this one was duplicated from (seasons, sequels). Read by the Production Graph.';

/** The default permissions matrix of a team mode (Production Spec). */
create or replace function public.default_permissions(p_mode public.team_mode)
returns jsonb
language sql
immutable
set search_path = public
as $$
  select case p_mode
    when 'large_team' then
      '{"decider":  {"shortlisted": true, "passed": true,  "callback": true,  "cast": true},
        "reviewer": {"shortlisted": true, "passed": true,  "callback": false, "cast": false}}'::jsonb
    else
      '{"decider":  {"shortlisted": true, "passed": true,  "callback": true,  "cast": true},
        "reviewer": {"shortlisted": true, "passed": false, "callback": false, "cast": false}}'::jsonb
  end;
$$;

-- ── 2. Resolvers and access helpers ────────────────────────────────────────

create or replace function public.role_project_id(p_role uuid)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select c.project_id
    from public.roles r
    join public.casting_calls c on c.id = r.casting_call_id
   where r.id = p_role;
$$;

create or replace function public.casting_call_project_id(p_casting_call uuid)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select c.project_id from public.casting_calls c where c.id = p_casting_call;
$$;

create or replace function public.application_project_id(p_application uuid)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select public.role_project_id(a.role_id) from public.applications a where a.id = p_application;
$$;

create or replace function public.self_tape_project_id(p_self_tape uuid)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select public.application_project_id(st.application_id) from public.self_tapes st where st.id = p_self_tape;
$$;

/** The caller's role on a project (Decider, Reviewer, Viewer), or null. */
create or replace function public.project_role_of(p_project uuid)
returns public.project_role
language sql
stable
security definer
set search_path = public
as $$
  select pm.project_role
    from public.project_members pm
   where pm.project_id = p_project
     and pm.profile_id = auth.uid();
$$;

/** Project Admin: named on the project, or Owner / Admin of its organization. */
create or replace function public.is_project_admin(p_project uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(public.is_org_admin(public.project_org_id(p_project)), false)
      or exists (
        select 1 from public.project_members pm
         where pm.project_id = p_project
           and pm.profile_id = auth.uid()
           and pm.is_project_admin
      );
$$;

/** On the project's team (any role), or Owner / Admin of its organization. */
create or replace function public.can_see_project(p_project uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select p_project is not null and (
       exists (
         select 1 from public.project_members pm
          where pm.project_id = p_project and pm.profile_id = auth.uid()
       )
    or coalesce(public.is_org_admin(public.project_org_id(p_project)), false)
  );
$$;

/** Publish, edit, add roles, end or reopen submissions: Project Admin or Decider. */
create or replace function public.can_edit_project(p_project uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_project_admin(p_project)
      or public.project_role_of(p_project) = 'decider';
$$;

/** Rate (No · Maybe · Yes), comment, label, assign: Decider or Reviewer. */
create or replace function public.can_rate_project(p_project uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.project_role_of(p_project) in ('decider', 'reviewer');
$$;

/** The effective permissions matrix of a project. */
create or replace function public.project_permissions(p_project uuid)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select public.default_permissions(p.team_mode) || coalesce(p.permissions, '{}'::jsonb)
    from public.projects p
   where p.id = p_project;
$$;

/** May the caller make this decision (shortlisted, passed, callback, cast) on this project? */
create or replace function public.can_decide(p_project uuid, p_decision text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select case public.project_role_of(p_project)
    when 'decider'  then coalesce((public.project_permissions(p_project) -> 'decider'  ->> p_decision)::boolean, true)
    when 'reviewer' then coalesce((public.project_permissions(p_project) -> 'reviewer' ->> p_decision)::boolean, false)
    else false
  end;
$$;

/** The decision a status stands for. */
create or replace function public.decision_of(p_status public.application_status)
returns text
language sql
immutable
set search_path = public
as $$
  select case p_status
    when 'shortlisted'  then 'shortlisted'
    when 'not_selected' then 'passed'
    when 'callback'     then 'callback'
    when 'cast'         then 'cast'
    else null
  end;
$$;

revoke execute on function public.role_project_id(uuid)           from anon;
revoke execute on function public.casting_call_project_id(uuid)   from anon;
revoke execute on function public.application_project_id(uuid)    from anon;
revoke execute on function public.self_tape_project_id(uuid)      from anon;
revoke execute on function public.project_role_of(uuid)           from anon;
revoke execute on function public.is_project_admin(uuid)          from anon;
revoke execute on function public.can_see_project(uuid)           from anon;
revoke execute on function public.can_edit_project(uuid)          from anon;
revoke execute on function public.can_rate_project(uuid)          from anon;
revoke execute on function public.project_permissions(uuid)       from anon;
revoke execute on function public.can_decide(uuid, text)          from anon;

-- Any active Member creates projects (and becomes their Project Admin + Decider).
create or replace function public.can_manage_org(p_org uuid)
returns boolean
language sql
stable
set search_path = public
as $$
  select public.org_role_of(p_org) in ('owner', 'admin', 'casting_director', 'member');
$$;

-- ── 3. Backfill: today's org teams become project teams ────────────────────

-- Three org levels only. Former casting directors and viewers are Members;
-- what they may do on each project is now their project role.
update public.organization_members set role = 'member' where role in ('casting_director', 'viewer');

insert into public.project_members (project_id, profile_id, role, project_role, is_project_admin)
select p.id,
       m.profile_id,
       m.role,
       case when m.role in ('owner', 'admin') or p.created_by = m.profile_id then 'decider'::public.project_role
            else 'reviewer'::public.project_role end,
       m.role in ('owner', 'admin') or p.created_by = m.profile_id
  from public.projects p
  join public.organization_members m on m.org_id = p.org_id and m.status = 'active'
on conflict (project_id, profile_id) do nothing;

-- The creator of a project is its Project Admin and Decider.
create or replace function public.on_project_created()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.created_by is not null then
    insert into public.project_members (project_id, profile_id, role, project_role, is_project_admin, added_by)
    values (new.id, new.created_by, coalesce(public.org_role_of(new.org_id), 'member'), 'decider', true, new.created_by)
    on conflict (project_id, profile_id) do update
      set project_role = 'decider', is_project_admin = true;
  end if;
  return new;
end;
$$;

revoke execute on function public.on_project_created() from anon, authenticated, public;

drop trigger if exists projects_creator_joins on public.projects;
create trigger projects_creator_joins
  after insert on public.projects
  for each row execute function public.on_project_created();

-- A project team always keeps at least one Decider (Spec).
create or replace function public.guard_project_deciders()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_project uuid := coalesce(old.project_id, new.project_id);
begin
  if auth.uid() is null then
    return coalesce(new, old);
  end if;
  if (tg_op = 'DELETE' and old.project_role = 'decider')
     or (tg_op = 'UPDATE' and old.project_role = 'decider' and new.project_role <> 'decider') then
    if not exists (
      select 1 from public.project_members pm
       where pm.project_id = v_project
         and pm.project_role = 'decider'
         and pm.profile_id <> old.profile_id
    ) and exists (select 1 from public.projects p where p.id = v_project) then
      raise exception 'A casting always keeps at least one Decider' using errcode = '42501';
    end if;
  end if;
  return coalesce(new, old);
end;
$$;

revoke execute on function public.guard_project_deciders() from anon, authenticated, public;

drop trigger if exists project_members_keep_a_decider on public.project_members;
create trigger project_members_keep_a_decider
  before update or delete on public.project_members
  for each row execute function public.guard_project_deciders();

-- ── 4. Six statuses ────────────────────────────────────────────────────────

-- Existing rows: Viewed is In review, an Offer is still a Callback. Done
-- without firing the triggers: nobody made these moves, nobody is notified.
alter table public.applications disable trigger user;
update public.applications set status = 'under_review' where status = 'viewed';
update public.applications set status = 'callback'     where status = 'offer';
alter table public.applications enable trigger user;

alter table public.application_transitions drop constraint if exists application_transitions_actor_check;
delete from public.application_transitions;
alter table public.application_transitions
  add constraint application_transitions_actor_check
  check (actor in ('talent', 'open', 'decide', 'revert'));

comment on column public.application_transitions.actor is
  'talent = the actor; open = anyone on the team opening the audition (New → In review); '
  'decide = a decision, allowed by the permissions matrix; revert = undoing a decision (back to In review).';

insert into public.application_transitions (from_status, to_status, actor, is_reversal) values
  -- The talent sends and withdraws.
  ('draft',        'submitted',    'talent', false),
  ('submitted',    'withdrawn',    'talent', false),
  ('under_review', 'withdrawn',    'talent', false),
  ('shortlisted',  'withdrawn',    'talent', false),
  ('callback',     'withdrawn',    'talent', false),

  -- First open by anyone on the team: New → In review.
  ('submitted',    'under_review', 'open',   false),

  -- Decisions (player, Board, or Confirm casting on The Wall).
  ('submitted',    'shortlisted',  'decide', false),
  ('submitted',    'not_selected', 'decide', false),
  ('under_review', 'shortlisted',  'decide', false),
  ('under_review', 'not_selected', 'decide', false),
  ('shortlisted',  'callback',     'decide', false),
  ('shortlisted',  'not_selected', 'decide', false),
  ('callback',     'cast',         'decide', false),
  ('callback',     'not_selected', 'decide', false),
  -- « Confirm casting » on The Wall sets Cast from any open status.
  ('submitted',    'cast',         'decide', false),
  ('under_review', 'cast',         'decide', false),
  ('shortlisted',  'cast',         'decide', false),

  -- Undoing a decision: back to In review, never to New. History is kept.
  ('shortlisted',  'under_review', 'revert', true),
  ('callback',     'under_review', 'revert', true),
  ('cast',         'under_review', 'revert', true),
  ('not_selected', 'under_review', 'revert', true);

create or replace function public.guard_application_status()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_project  uuid;
  v_kind     text;
  v_decision text;
begin
  if new.status is not distinct from old.status then
    return new;
  end if;

  -- Service role: imports, fixtures, operations.
  if auth.uid() is null then
    return new;
  end if;

  v_project := public.role_project_id(old.role_id);

  if auth.uid() = old.talent_id and not public.can_see_project(v_project) then
    v_kind := 'talent';
  elsif not public.can_see_project(v_project) then
    raise exception 'You cannot change this application' using errcode = '42501';
  elsif old.status = 'submitted' and new.status = 'under_review' then
    v_kind := 'open';
  elsif new.status = 'under_review' then
    v_kind := 'revert';
    v_decision := public.decision_of(old.status);
  else
    v_kind := 'decide';
    v_decision := public.decision_of(new.status);
  end if;

  if not exists (
    select 1 from public.application_transitions t
     where t.from_status = old.status
       and t.to_status = new.status
       and t.actor = v_kind
  ) then
    raise exception 'An application cannot move from % to %', old.status, new.status
      using errcode = '42501';
  end if;

  if v_kind in ('decide', 'revert') and not public.can_decide(v_project, v_decision) then
    raise exception 'Your role on this casting does not allow this decision (%)', v_decision
      using errcode = '42501';
  end if;

  return new;
end;
$$;

revoke execute on function public.guard_application_status() from anon, authenticated, public;

-- ── 5. Events carry their project and role ─────────────────────────────────

alter table public.events
  add column if not exists project_id uuid references public.projects (id) on delete set null,
  add column if not exists role_id    uuid references public.roles (id) on delete set null;

create index if not exists events_project_idx on public.events (project_id, occurred_at desc);

comment on column public.events.metadata is
  'Context of the fact: decision, reversal, watch time, screen… (User Flow: actor, action, '
  'organization, project, role, decision, context, timestamp, source).';

create or replace function public.record_application_event()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_type     text;
  v_reversal boolean;
begin
  if tg_op = 'INSERT' then
    v_type := case when new.status = 'submitted' then 'APPLICATION_SUBMITTED'
                   else 'APPLICATION_CREATED' end;
    insert into public.events (type, actor_id, entity_type, entity_id, org_id, project_id, role_id, subject_id, after)
    values (v_type, auth.uid(), 'application', new.id, public.role_org_id(new.role_id),
            public.role_project_id(new.role_id), new.role_id,
            new.talent_id, jsonb_build_object('status', new.status));
    return new;
  end if;

  if new.status is not distinct from old.status then
    return new;
  end if;

  v_reversal := exists (
    select 1 from public.application_transitions t
     where t.from_status = old.status and t.to_status = new.status and t.is_reversal
  );

  v_type := case
    when v_reversal                      then 'DECISION_REVERTED'
    when new.status = 'submitted'        then 'APPLICATION_SUBMITTED'
    when new.status = 'under_review'     then 'AUDITION_OPENED_FIRST'
    when new.status = 'shortlisted'      then 'SHORTLISTED'
    when new.status = 'callback'         then 'CALLBACK_REQUESTED'
    when new.status = 'cast'             then 'CAST'
    when new.status = 'not_selected'     then 'PASSED'
    when new.status = 'withdrawn'        then 'APPLICATION_WITHDRAWN'
    else 'APPLICATION_STATUS_CHANGED'
  end;

  insert into public.events (type, actor_id, entity_type, entity_id, org_id, project_id, role_id, subject_id,
                             before, after, metadata)
  values (
    v_type,
    auth.uid(),
    'application',
    new.id,
    public.role_org_id(new.role_id),
    public.role_project_id(new.role_id),
    new.role_id,
    new.talent_id,
    jsonb_build_object('status', old.status),
    jsonb_build_object('status', new.status),
    jsonb_build_object(
      'reversal', v_reversal,
      'decision', coalesce(public.decision_of(new.status), public.decision_of(old.status))
    )
  );

  return new;
end;
$$;

-- The talent hears that their audition was viewed (once, without naming who),
-- and of a shortlist, a callback or a cast. Never of a pass at the moment it
-- happens, never of an undo: passed talents are told together when the project
-- ends (Spec, « Notifications and privacy »).
create or replace function public.notify_application_status()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role    text;
  v_project text;
  v_body    text;
begin
  if new.status is not distinct from old.status then
    return new;
  end if;
  if new.status in ('draft', 'submitted', 'withdrawn', 'not_selected') then
    return new;
  end if;
  -- An undo is not news for the talent.
  if new.status = 'under_review' and old.status <> 'submitted' then
    return new;
  end if;

  select r.name, p.title into v_role, v_project
    from public.roles r
    join public.casting_calls c on c.id = r.casting_call_id
    join public.projects p on p.id = c.project_id
   where r.id = new.role_id;

  v_body := case new.status
    when 'under_review' then 'Your audition for ' || v_role || ' has been viewed'
    when 'shortlisted'  then v_project || ' · ' || v_role || ': you have been shortlisted'
    when 'callback'     then v_project || ' · ' || v_role || ': callback requested'
    when 'cast'         then v_project || ' · ' || v_role || ': you have been cast'
    else v_project || ' · ' || v_role
  end;

  insert into public.notifications (recipient_id, type, title, body, entity_type, entity_id)
  values (
    new.talent_id,
    'application_status',
    case when new.status = 'under_review' then 'Audition viewed' else 'Audition update' end,
    v_body,
    'application',
    new.id
  );

  if new.status = 'under_review' then
    insert into public.events (type, actor_id, entity_type, entity_id, org_id, project_id, role_id, subject_id, source)
    values ('TALENT_NOTIFIED_VIEWED', null, 'application', new.id, public.role_org_id(new.role_id),
            public.role_project_id(new.role_id), new.role_id, new.talent_id, 'system');
  end if;

  return new;
end;
$$;

-- Engagement (open, watch, rewatch) from anyone on the project, with watch time.
create or replace function public.record_review_engagement(p_application uuid, p_kind text, p_progress numeric default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org     uuid;
  v_project uuid;
  v_role    uuid;
  v_talent  uuid;
begin
  if auth.uid() is null then
    return;
  end if;
  if p_kind not in ('AUDITION_OPENED', 'AUDITION_VIEWED', 'AUDITION_COMPLETED', 'AUDITION_REWATCHED') then
    raise exception 'Unknown engagement %', p_kind using errcode = '22023';
  end if;

  select public.application_org_id(a.id), public.role_project_id(a.role_id), a.role_id, a.talent_id
    into v_org, v_project, v_role, v_talent
    from public.applications a
   where a.id = p_application;

  if v_project is null or not public.can_see_project(v_project) then
    raise exception 'Not your candidate' using errcode = '42501';
  end if;

  insert into public.events (type, actor_id, entity_type, entity_id, org_id, project_id, role_id, subject_id, source, metadata)
  values (
    p_kind, auth.uid(), 'application', p_application, v_org, v_project, v_role, v_talent, 'app',
    case when p_progress is null then '{}'::jsonb
         else jsonb_build_object('progress', round(greatest(0, least(1, p_progress))::numeric, 2)) end
  );
end;
$$;

-- ── 6. Access follows the project ──────────────────────────────────────────

-- Projects
drop policy if exists projects_read on public.projects;
create policy projects_read on public.projects
  for select to authenticated
  using (
    public.can_see_project(id)
    or exists (
      select 1 from public.casting_calls c
       where c.project_id = projects.id
         and c.status = 'published'
         and c.visibility in ('public', 'private_link')
    )
    or public.talent_applied_to_project(id)
    or public.is_lic_support()
  );

drop policy if exists projects_insert on public.projects;
create policy projects_insert on public.projects
  for insert to authenticated
  with check (public.can_manage_org(org_id));

drop policy if exists projects_update on public.projects;
create policy projects_update on public.projects
  for update to authenticated
  using (public.can_edit_project(id))
  with check (public.can_edit_project(id));

drop policy if exists projects_delete on public.projects;
create policy projects_delete on public.projects
  for delete to authenticated
  using (public.is_project_admin(id));

-- The project team
drop policy if exists project_members_read on public.project_members;
create policy project_members_read on public.project_members
  for select to authenticated
  using (profile_id = auth.uid() or public.can_see_project(project_id));

drop policy if exists project_members_write on public.project_members;
create policy project_members_write on public.project_members
  for all to authenticated
  using (public.is_project_admin(project_id))
  with check (public.is_project_admin(project_id));

-- « Leave project »: anyone may leave a project they were added to.
drop policy if exists project_members_leave on public.project_members;
create policy project_members_leave on public.project_members
  for delete to authenticated
  using (profile_id = auth.uid());

-- Casting calls (one per project) and roles
drop policy if exists casting_calls_insert on public.casting_calls;
create policy casting_calls_insert on public.casting_calls
  for insert to authenticated
  with check (public.can_edit_project(project_id));

drop policy if exists casting_calls_update on public.casting_calls;
create policy casting_calls_update on public.casting_calls
  for update to authenticated
  using (public.can_edit_project(project_id))
  with check (public.can_edit_project(project_id));

drop policy if exists casting_calls_delete on public.casting_calls;
create policy casting_calls_delete on public.casting_calls
  for delete to authenticated
  using (public.can_edit_project(project_id));

drop policy if exists casting_calls_read on public.casting_calls;
create policy casting_calls_read on public.casting_calls
  for select to authenticated
  using (
    (status = 'published' and visibility in ('public', 'private_link'))
    or (status in ('published', 'closed') and (public.is_invited_to_casting(id) or public.talent_applied_to_casting(id)))
    or public.can_see_project(project_id)
    or public.is_lic_support()
  );

drop policy if exists roles_insert on public.roles;
create policy roles_insert on public.roles
  for insert to authenticated
  with check (public.can_edit_project(public.casting_call_project_id(casting_call_id)));

drop policy if exists roles_update on public.roles;
create policy roles_update on public.roles
  for update to authenticated
  using (public.can_edit_project(public.casting_call_project_id(casting_call_id)))
  with check (public.can_edit_project(public.casting_call_project_id(casting_call_id)));

drop policy if exists roles_delete on public.roles;
create policy roles_delete on public.roles
  for delete to authenticated
  using (public.can_edit_project(public.casting_call_project_id(casting_call_id)));

drop policy if exists roles_read on public.roles;
create policy roles_read on public.roles
  for select to authenticated
  using (
    public.casting_call_is_public(casting_call_id)
    or public.can_see_project(public.casting_call_project_id(casting_call_id))
    or public.talent_applied_to_role(id)
  );

-- Applications
drop policy if exists applications_read on public.applications;
create policy applications_read on public.applications
  for select to authenticated
  using (
    talent_id = auth.uid()
    or (status <> 'draft' and public.can_see_project(public.role_project_id(role_id)))
    or public.is_lic_support()
  );

drop policy if exists applications_update on public.applications;
create policy applications_update on public.applications
  for update to authenticated
  using (talent_id = auth.uid() or public.can_see_project(public.role_project_id(role_id)))
  with check (talent_id = auth.uid() or public.can_see_project(public.role_project_id(role_id)));

drop policy if exists application_media_read on public.application_media;
create policy application_media_read on public.application_media
  for select to authenticated
  using (
    public.application_talent_id(application_id) = auth.uid()
    or public.can_see_project(public.application_project_id(application_id))
  );

-- Self-tapes and their files
drop policy if exists self_tapes_read on public.self_tapes;
create policy self_tapes_read on public.self_tapes
  for select to authenticated
  using (
    public.can_see_project(public.application_project_id(application_id))
    or exists (select 1 from public.applications a where a.id = self_tapes.application_id and a.talent_id = auth.uid())
  );

create or replace function public.can_read_selftape(p_bucket text, p_name text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.storage_path_is_own(p_name)
     or exists (
       select 1
         from public.media_assets ma
         join public.self_tapes st on st.media_asset_id = ma.id
        where ma.bucket = p_bucket
          and ma.path = p_name
          and public.can_see_project(public.application_project_id(st.application_id))
     );
$$;

create or replace function public.can_use_tape_still(p_name text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
      from public.self_tapes st
     where st.id::text = split_part(storage.filename(p_name), '.', 1)
       and public.self_tape_org_id(st.id)::text = (storage.foldername(p_name))[1]
       and public.can_see_project(public.self_tape_project_id(st.id))
  );
$$;

drop policy if exists tape_stills_read on public.tape_stills;
create policy tape_stills_read on public.tape_stills
  for select to authenticated
  using (public.can_see_project(public.self_tape_project_id(self_tape_id)));

drop policy if exists tape_stills_insert on public.tape_stills;
create policy tape_stills_insert on public.tape_stills
  for insert to authenticated
  with check (
    created_by = auth.uid()
    and org_id = public.self_tape_org_id(self_tape_id)
    and public.can_see_project(public.self_tape_project_id(self_tape_id))
  );

drop policy if exists tape_checks_read on public.tape_checks;
create policy tape_checks_read on public.tape_checks
  for select to authenticated
  using (
    exists (
      select 1 from public.self_tapes st
       where st.id = tape_checks.self_tape_id
         and (public.application_talent_id(st.application_id) = auth.uid()
              or public.can_see_project(public.application_project_id(st.application_id)))
    )
  );

drop policy if exists tape_ai_reviews_read on public.tape_ai_reviews;
create policy tape_ai_reviews_read on public.tape_ai_reviews
  for select to authenticated
  using (
    exists (
      select 1 from public.self_tapes st
       where st.id = tape_ai_reviews.self_tape_id
         and public.can_see_project(public.application_project_id(st.application_id))
    )
  );

-- Ratings (No · Maybe · Yes): Deciders and Reviewers; read by the whole team.
drop policy if exists candidate_reviews_read on public.candidate_reviews;
create policy candidate_reviews_read on public.candidate_reviews
  for select to authenticated
  using (public.can_see_project(public.application_project_id(application_id)));

drop policy if exists candidate_reviews_insert on public.candidate_reviews;
create policy candidate_reviews_insert on public.candidate_reviews
  for insert to authenticated
  with check (reviewer_id = auth.uid() and public.can_rate_project(public.application_project_id(application_id)));

drop policy if exists candidate_reviews_update on public.candidate_reviews;
create policy candidate_reviews_update on public.candidate_reviews
  for update to authenticated
  using (reviewer_id = auth.uid())
  with check (reviewer_id = auth.uid() and public.can_rate_project(public.application_project_id(application_id)));

-- Comments: everyone on the team may watch and comment (Viewers included).
drop policy if exists candidate_notes_read on public.candidate_notes;
create policy candidate_notes_read on public.candidate_notes
  for select to authenticated
  using (
    public.can_see_project(public.application_project_id(application_id))
    and (visibility = 'team' or author_id = auth.uid())
  );

drop policy if exists candidate_notes_insert on public.candidate_notes;
create policy candidate_notes_insert on public.candidate_notes
  for insert to authenticated
  with check (author_id = auth.uid() and public.can_see_project(public.application_project_id(application_id)));

-- Labels on an audition
drop policy if exists application_labels_read on public.application_labels;
create policy application_labels_read on public.application_labels
  for select to authenticated
  using (public.can_see_project(public.application_project_id(application_id)));

drop policy if exists application_labels_insert on public.application_labels;
create policy application_labels_insert on public.application_labels
  for insert to authenticated
  with check (
    added_by = auth.uid()
    and public.can_rate_project(public.application_project_id(application_id))
    and exists (
      select 1 from public.review_labels l
       where l.id = application_labels.label_id
         and l.org_id = public.application_org_id(application_labels.application_id)
    )
  );

drop policy if exists application_labels_delete on public.application_labels;
create policy application_labels_delete on public.application_labels
  for delete to authenticated
  using (public.can_rate_project(public.application_project_id(application_id)));

-- The label set belongs to the org; anyone working on one of its projects reads it.
drop policy if exists review_labels_read on public.review_labels;
create policy review_labels_read on public.review_labels
  for select to authenticated
  using (
    public.is_org_member(org_id)
    or exists (
      select 1 from public.project_members pm
        join public.projects p on p.id = pm.project_id
       where pm.profile_id = auth.uid() and p.org_id = review_labels.org_id
    )
  );

drop policy if exists review_labels_insert on public.review_labels;
create policy review_labels_insert on public.review_labels
  for insert to authenticated
  with check (
    created_by = auth.uid()
    and (
      public.is_org_member(org_id)
      or exists (
        select 1 from public.project_members pm
          join public.projects p on p.id = pm.project_id
         where pm.profile_id = auth.uid()
           and pm.project_role in ('decider', 'reviewer')
           and p.org_id = review_labels.org_id
      )
    )
  );

-- Assignment to a queue
drop policy if exists application_assignments_read on public.application_assignments;
create policy application_assignments_read on public.application_assignments
  for select to authenticated
  using (public.can_see_project(public.application_project_id(application_id)));

drop policy if exists application_assignments_insert on public.application_assignments;
create policy application_assignments_insert on public.application_assignments
  for insert to authenticated
  with check (
    assigned_by = auth.uid()
    and public.can_rate_project(public.application_project_id(application_id))
    and exists (
      select 1 from public.project_members pm
       where pm.project_id = public.application_project_id(application_assignments.application_id)
         and pm.profile_id = application_assignments.assignee_id
         and pm.project_role in ('decider', 'reviewer')
    )
  );

drop policy if exists application_assignments_update on public.application_assignments;
create policy application_assignments_update on public.application_assignments
  for update to authenticated
  using (public.can_rate_project(public.application_project_id(application_id)))
  with check (
    assigned_by = auth.uid()
    and public.can_rate_project(public.application_project_id(application_id))
    and exists (
      select 1 from public.project_members pm
       where pm.project_id = public.application_project_id(application_assignments.application_id)
         and pm.profile_id = application_assignments.assignee_id
         and pm.project_role in ('decider', 'reviewer')
    )
  );

drop policy if exists application_assignments_delete on public.application_assignments;
create policy application_assignments_delete on public.application_assignments
  for delete to authenticated
  using (
    assignee_id = auth.uid()
    or public.project_role_of(public.application_project_id(application_id)) = 'decider'
    or public.is_project_admin(public.application_project_id(application_id))
  );

-- Callbacks: requested by whoever may decide a callback on the project.
drop policy if exists callbacks_read on public.callbacks;
create policy callbacks_read on public.callbacks
  for select to authenticated
  using (
    public.can_see_project(public.application_project_id(application_id))
    or exists (select 1 from public.applications a where a.id = callbacks.application_id and a.talent_id = auth.uid())
  );

drop policy if exists callbacks_write on public.callbacks;
create policy callbacks_write on public.callbacks
  for insert to authenticated
  with check (public.can_decide(public.application_project_id(application_id), 'callback'));

drop policy if exists callbacks_update on public.callbacks;
create policy callbacks_update on public.callbacks
  for update to authenticated
  using (
    public.can_decide(public.application_project_id(application_id), 'callback')
    or exists (select 1 from public.applications a where a.id = callbacks.application_id and a.talent_id = auth.uid())
  );

drop policy if exists callbacks_delete on public.callbacks;
create policy callbacks_delete on public.callbacks
  for delete to authenticated
  using (public.can_decide(public.application_project_id(application_id), 'callback'));

create or replace function public.guard_callback_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_is_talent boolean;
begin
  if auth.uid() is null then
    return new;
  end if;

  select a.talent_id = auth.uid() into v_is_talent
    from public.applications a
   where a.id = new.application_id;

  if coalesce(v_is_talent, false)
     and not public.can_see_project(public.application_project_id(new.application_id)) then
    if new.kind is distinct from old.kind
       or new.scheduled_at is distinct from old.scheduled_at
       or new.timezone is distinct from old.timezone
       or new.location is distinct from old.location
       or new.meeting_url is distinct from old.meeting_url
       or new.instructions is distinct from old.instructions
       or new.respond_by is distinct from old.respond_by then
      raise exception 'You can answer a callback, not reschedule it' using errcode = '42501';
    end if;
    if new.response is distinct from old.response then
      new.responded_at := now();
    end if;
  end if;

  return new;
end;
$$;

-- Brief videos
drop policy if exists brief_videos_write on public.brief_videos;
create policy brief_videos_write on public.brief_videos
  for all to authenticated
  using (public.can_edit_project(project_id))
  with check (public.can_edit_project(project_id));

drop policy if exists brief_videos_read on public.brief_videos;
create policy brief_videos_read on public.brief_videos
  for select to authenticated
  using (
    public.can_see_project(project_id)
    or (visibility in ('applicants', 'public') and public.brief_reachable(project_id, role_id))
  );

-- The Wall
drop policy if exists wall_selections_read on public.wall_selections;
create policy wall_selections_read on public.wall_selections
  for select to authenticated
  using (public.can_see_project(project_id));

drop policy if exists wall_selection_history_read on public.wall_selection_history;
create policy wall_selection_history_read on public.wall_selection_history
  for select to authenticated
  using (public.can_see_project(project_id));

create or replace function public.set_wall_selection(p_role uuid, p_application uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_project uuid;
  v_prev    uuid;
begin
  v_project := public.role_project_id(p_role);

  if v_project is null then
    raise exception 'This role does not exist' using errcode = 'P0002';
  end if;
  if public.project_role_of(v_project) not in ('decider', 'reviewer') then
    raise exception 'Your role on this casting cannot change the Wall' using errcode = '42501';
  end if;
  if p_application is not null and not exists (
    select 1
      from public.applications a
     where a.id = p_application
       and a.role_id = p_role
       and a.status not in ('draft', 'withdrawn')
       and exists (select 1 from public.self_tapes st where st.application_id = a.id)
  ) then
    raise exception 'Only a submitted audition for this role can go on its card' using errcode = '22023';
  end if;

  select application_id into v_prev
    from public.wall_selections
   where role_id = p_role
     for update;

  if v_prev is not distinct from p_application then
    return;
  end if;

  if p_application is null then
    delete from public.wall_selections where role_id = p_role;
  else
    insert into public.wall_selections (role_id, project_id, application_id, selected_by, selected_at)
    values (p_role, v_project, p_application, auth.uid(), now())
    on conflict (role_id) do update
      set application_id = excluded.application_id,
          selected_by    = excluded.selected_by,
          selected_at    = excluded.selected_at;
  end if;

  insert into public.wall_selection_history
    (role_id, project_id, previous_application_id, new_application_id, previous_name, new_name, changed_by)
  values
    (p_role, v_project, v_prev, p_application,
     case when v_prev is null then null else public.application_display_name(v_prev) end,
     case when p_application is null then null else public.application_display_name(p_application) end,
     auth.uid());
end;
$$;

-- « Arrange »: same order for the whole team, set by a Project Admin or a Decider.
create or replace function public.set_wall_order(p_project uuid, p_order uuid[])
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_clean uuid[];
begin
  if not exists (select 1 from public.projects where id = p_project) then
    raise exception 'This project does not exist' using errcode = 'P0002';
  end if;
  if not public.can_edit_project(p_project) then
    raise exception 'Only a Project Admin or a Decider can arrange the Wall' using errcode = '42501';
  end if;

  select array_agg(ids.id order by ids.position)
    into v_clean
    from unnest(coalesce(p_order, '{}'::uuid[])) with ordinality as ids (id, position)
   where exists (
     select 1
       from public.roles r
       join public.casting_calls c on c.id = r.casting_call_id
      where r.id = ids.id and c.project_id = p_project
   );

  update public.projects
     set wall_order = case when coalesce(cardinality(v_clean), 0) = 0 then null else v_clean end
   where id = p_project;
end;
$$;

-- Events: the organization, the person concerned, and now the project team.
drop policy if exists events_read on public.events;
create policy events_read on public.events
  for select to authenticated
  using (
    subject_id = auth.uid()
    or (org_id is not null and public.is_org_member(org_id))
    or (project_id is not null and public.can_see_project(project_id))
  );

-- Project permissions are set at creation; an empty matrix reads as the default.
update public.projects set permissions = '{}'::jsonb where permissions is null;
