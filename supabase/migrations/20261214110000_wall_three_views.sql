-- The Wall, three views (User Flow Production, S‑19; Spec « The Wall »).
--
--   Live          everyone; only Cast talents. Derived from the applications:
--                 the Wall never stores who is cast, the status says it.
--   My simulation me only; a working board where I place whoever I like.
--   Scenarios     shared and named, made from my simulation (« Share as
--                 scenario »), editable by the team.
--
-- Everyone except Viewers can simulate and share. A simulation never changes
-- a status: only « Confirm casting » (a Decider, through the permissions
-- matrix) moves a placed talent to Cast, and so onto Live.

-- ── 1. My simulation: one board per person ─────────────────────────────────

alter table public.wall_selections add column if not exists owner_id uuid references public.profiles (id) on delete cascade;

-- The shared selections become the simulation of whoever placed them.
update public.wall_selections ws
   set owner_id = coalesce(ws.selected_by, (select p.created_by from public.projects p where p.id = ws.project_id))
 where owner_id is null;
delete from public.wall_selections where owner_id is null;

alter table public.wall_selections alter column owner_id set not null;
alter table public.wall_selections drop constraint if exists wall_selections_pkey;
alter table public.wall_selections add primary key (role_id, owner_id);
create index if not exists wall_selections_owner on public.wall_selections (owner_id, project_id);

comment on table public.wall_selections is
  'The Wall, « My simulation »: one placement per role and per person. Never a status.';

drop policy if exists wall_selections_read on public.wall_selections;
create policy wall_selections_read on public.wall_selections
  for select to authenticated
  using (owner_id = auth.uid());

-- ── 2. Scenarios: shared, named ────────────────────────────────────────────

create table if not exists public.wall_scenarios (
  id          uuid primary key default gen_random_uuid(),
  project_id  uuid not null references public.projects (id) on delete cascade,
  name        text not null check (length(btrim(name)) between 1 and 80),
  created_by  uuid references public.profiles (id) on delete set null,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create index if not exists wall_scenarios_project on public.wall_scenarios (project_id, created_at desc);

create table if not exists public.wall_scenario_slots (
  scenario_id     uuid not null references public.wall_scenarios (id) on delete cascade,
  role_id         uuid not null references public.roles (id) on delete cascade,
  application_id  uuid not null references public.applications (id) on delete cascade,
  placed_by       uuid references public.profiles (id) on delete set null,
  placed_at       timestamptz not null default now(),
  primary key (scenario_id, role_id)
);

alter table public.wall_scenarios enable row level security;
alter table public.wall_scenario_slots enable row level security;

create policy wall_scenarios_read on public.wall_scenarios
  for select to authenticated
  using (public.can_see_project(project_id));

-- Deleting a scenario: whoever shared it, or a Project Admin.
create policy wall_scenarios_delete on public.wall_scenarios
  for delete to authenticated
  using (created_by = auth.uid() or public.is_project_admin(project_id));

create policy wall_scenario_slots_read on public.wall_scenario_slots
  for select to authenticated
  using (exists (
    select 1 from public.wall_scenarios s
     where s.id = wall_scenario_slots.scenario_id and public.can_see_project(s.project_id)
  ));

revoke all on public.wall_scenarios, public.wall_scenario_slots from anon;
grant select, delete on public.wall_scenarios to authenticated;
grant select on public.wall_scenario_slots to authenticated;

-- ── 3. The history knows which board it is about ───────────────────────────

alter table public.wall_selection_history
  add column if not exists owner_id    uuid references public.profiles (id) on delete cascade,
  add column if not exists scenario_id uuid references public.wall_scenarios (id) on delete cascade;

-- Past entries were the shared board: they belong to the simulation of whoever made them.
update public.wall_selection_history set owner_id = changed_by where owner_id is null and scenario_id is null;

drop policy if exists wall_selection_history_read on public.wall_selection_history;
create policy wall_selection_history_read on public.wall_selection_history
  for select to authenticated
  using (
    public.can_see_project(project_id)
    and (owner_id = auth.uid() or scenario_id is not null)
  );

-- ── 4. Writes go through functions ─────────────────────────────────────────

/** Simulate and share: everyone on the team except Viewers. */
create or replace function public.can_simulate(p_project uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.project_role_of(p_project) in ('decider', 'reviewer')
      or public.is_project_admin(p_project);
$$;

revoke execute on function public.can_simulate(uuid) from anon;

/** A submitted audition for this role, with its tape: the Wall is made of performances. */
create or replace function public.wall_placeable(p_role uuid, p_application uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
      from public.applications a
     where a.id = p_application
       and a.role_id = p_role
       and a.status not in ('draft', 'withdrawn')
       and exists (select 1 from public.self_tapes st where st.application_id = a.id)
  );
$$;

revoke execute on function public.wall_placeable(uuid, uuid) from anon;

/** My simulation: place (or clear, with null) a talent on a role's card. */
create or replace function public.set_wall_selection(p_role uuid, p_application uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_project uuid := public.role_project_id(p_role);
  v_prev    uuid;
begin
  if v_project is null then
    raise exception 'This role does not exist' using errcode = 'P0002';
  end if;
  if not public.can_simulate(v_project) then
    raise exception 'Viewers watch The Wall; they do not simulate' using errcode = '42501';
  end if;
  if p_application is not null and not public.wall_placeable(p_role, p_application) then
    raise exception 'Only a submitted audition for this role can go on its card' using errcode = '22023';
  end if;

  select application_id into v_prev
    from public.wall_selections
   where role_id = p_role and owner_id = auth.uid()
     for update;

  if v_prev is not distinct from p_application then
    return;
  end if;

  if p_application is null then
    delete from public.wall_selections where role_id = p_role and owner_id = auth.uid();
  else
    insert into public.wall_selections (role_id, owner_id, project_id, application_id, selected_by, selected_at)
    values (p_role, auth.uid(), v_project, p_application, auth.uid(), now())
    on conflict (role_id, owner_id) do update
      set application_id = excluded.application_id,
          selected_by    = excluded.selected_by,
          selected_at    = excluded.selected_at;
  end if;

  insert into public.wall_selection_history
    (role_id, project_id, owner_id, previous_application_id, new_application_id, previous_name, new_name, changed_by)
  values
    (p_role, v_project, auth.uid(), v_prev, p_application,
     case when v_prev is null then null else public.application_display_name(v_prev) end,
     case when p_application is null then null else public.application_display_name(p_application) end,
     auth.uid());

  insert into public.events (type, actor_id, entity_type, entity_id, org_id, project_id, role_id, source, metadata)
  values ('WALL_SIMULATION_CHANGED', auth.uid(), 'role', p_role, public.project_org_id(v_project), v_project, p_role, 'app',
          jsonb_build_object('board', 'simulation', 'application', p_application, 'previous', v_prev));
end;
$$;

/** A scenario's card: same rules as my simulation, on the shared board. */
create or replace function public.set_scenario_slot(p_scenario uuid, p_role uuid, p_application uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_project uuid;
  v_prev    uuid;
begin
  select s.project_id into v_project from public.wall_scenarios s where s.id = p_scenario;
  if v_project is null then
    raise exception 'This scenario does not exist' using errcode = 'P0002';
  end if;
  if public.role_project_id(p_role) is distinct from v_project then
    raise exception 'This role is not in the scenario''s project' using errcode = '22023';
  end if;
  if not public.can_simulate(v_project) then
    raise exception 'Viewers watch The Wall; they do not simulate' using errcode = '42501';
  end if;
  if p_application is not null and not public.wall_placeable(p_role, p_application) then
    raise exception 'Only a submitted audition for this role can go on its card' using errcode = '22023';
  end if;

  select application_id into v_prev
    from public.wall_scenario_slots
   where scenario_id = p_scenario and role_id = p_role
     for update;

  if v_prev is not distinct from p_application then
    return;
  end if;

  if p_application is null then
    delete from public.wall_scenario_slots where scenario_id = p_scenario and role_id = p_role;
  else
    insert into public.wall_scenario_slots (scenario_id, role_id, application_id, placed_by, placed_at)
    values (p_scenario, p_role, p_application, auth.uid(), now())
    on conflict (scenario_id, role_id) do update
      set application_id = excluded.application_id,
          placed_by      = excluded.placed_by,
          placed_at      = excluded.placed_at;
  end if;

  update public.wall_scenarios set updated_at = now() where id = p_scenario;

  insert into public.wall_selection_history
    (role_id, project_id, scenario_id, previous_application_id, new_application_id, previous_name, new_name, changed_by)
  values
    (p_role, v_project, p_scenario, v_prev, p_application,
     case when v_prev is null then null else public.application_display_name(v_prev) end,
     case when p_application is null then null else public.application_display_name(p_application) end,
     auth.uid());

  insert into public.events (type, actor_id, entity_type, entity_id, org_id, project_id, role_id, source, metadata)
  values ('WALL_SIMULATION_CHANGED', auth.uid(), 'role', p_role, public.project_org_id(v_project), v_project, p_role, 'app',
          jsonb_build_object('board', 'scenario', 'scenario', p_scenario, 'application', p_application, 'previous', v_prev));
end;
$$;

/** « Share as scenario »: my simulation, copied under a name the team sees. */
create or replace function public.share_wall_scenario(p_project uuid, p_name text)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  if not public.can_simulate(p_project) then
    raise exception 'Viewers watch The Wall; they do not share scenarios' using errcode = '42501';
  end if;
  if coalesce(length(btrim(p_name)), 0) = 0 then
    raise exception 'Give the scenario a name' using errcode = '22023';
  end if;

  insert into public.wall_scenarios (project_id, name, created_by)
  values (p_project, btrim(p_name), auth.uid())
  returning id into v_id;

  insert into public.wall_scenario_slots (scenario_id, role_id, application_id, placed_by, placed_at)
  select v_id, ws.role_id, ws.application_id, auth.uid(), now()
    from public.wall_selections ws
   where ws.owner_id = auth.uid() and ws.project_id = p_project;

  insert into public.events (type, actor_id, entity_type, entity_id, org_id, project_id, source, metadata)
  values ('SCENARIO_SHARED', auth.uid(), 'wall_scenario', v_id, public.project_org_id(p_project), p_project, 'app',
          jsonb_build_object('name', btrim(p_name)));

  return v_id;
end;
$$;

revoke execute on function public.set_scenario_slot(uuid, uuid, uuid) from anon;
revoke execute on function public.share_wall_scenario(uuid, text) from anon;

-- ── 5. Views: Live from the statuses, placements from the boards ───────────

drop view if exists public.v_wall_roles;
create view public.v_wall_roles with (security_invoker = true) as
select
  r.id                 as role_id,
  c.project_id,
  r.casting_call_id,
  c.title              as casting_title,
  c.created_at         as casting_created_at,
  r.name,
  r.description,
  r.role_type,
  r.role_group,
  r.sort_order,
  r.status             as role_status,
  r.created_at,
  coalesce(stats.auditions, 0)   as auditions,
  coalesce(stats.shortlisted, 0) as shortlisted,
  coalesce(stats.callbacks, 0)   as callbacks,
  live.application_id,
  null::uuid           as selected_by,
  live.decided_at      as selected_at,
  sel.talent_id,
  sel.status           as application_status,
  case when live.application_id is null then null
       else coalesce(nullif(stp.professional_name, ''),
                     nullif(trim(coalesce(sp.first_name, '') || ' ' || coalesce(sp.last_name, '')), ''),
                     'Unnamed talent') end as actor_name,
  tape.self_tape_id,
  tape.duration_s
from public.roles r
join public.casting_calls c on c.id = r.casting_call_id
left join lateral (
  select count(*)                                       as auditions,
         count(*) filter (where a.status = 'shortlisted') as shortlisted,
         count(*) filter (where a.status = 'callback')    as callbacks
    from public.applications a
   where a.role_id = r.id
     and a.status not in ('draft', 'withdrawn')
) stats on true
-- Live: the talent cast for the role (the most recent decision if several).
left join lateral (
  select a.id as application_id, a.decided_at
    from public.applications a
   where a.role_id = r.id and a.status = 'cast'
   order by a.decided_at desc nulls last, a.updated_at desc
   limit 1
) live on true
left join public.applications sel   on sel.id = live.application_id
left join public.profiles sp        on sp.id = sel.talent_id
left join public.talent_profiles stp on stp.profile_id = sel.talent_id
left join lateral (
  select st.id as self_tape_id, st.duration_s
    from public.self_tapes st
   where st.application_id = live.application_id
   order by st.submitted_at desc
   limit 1
) tape on true;

comment on view public.v_wall_roles is
  'The Wall, Live: one row per role, its counters (auditions, shortlisted, callbacks) and the Cast talent.';

revoke all on public.v_wall_roles from anon;
grant select on public.v_wall_roles to authenticated;

create or replace view public.v_wall_placements with (security_invoker = true) as
with boards as (
  select ws.project_id, ws.role_id, ws.owner_id, null::uuid as scenario_id,
         ws.application_id, ws.selected_by, ws.selected_at
    from public.wall_selections ws
  union all
  select s.project_id, sl.role_id, null::uuid, sl.scenario_id,
         sl.application_id, sl.placed_by, sl.placed_at
    from public.wall_scenario_slots sl
    join public.wall_scenarios s on s.id = sl.scenario_id
)
select
  b.project_id,
  b.role_id,
  b.owner_id,
  b.scenario_id,
  b.application_id,
  b.selected_by,
  b.selected_at,
  a.talent_id,
  a.status as application_status,
  coalesce(nullif(tp.professional_name, ''),
           nullif(trim(coalesce(p.first_name, '') || ' ' || coalesce(p.last_name, '')), ''),
           'Unnamed talent') as actor_name,
  tape.self_tape_id,
  tape.duration_s
from boards b
join public.applications a on a.id = b.application_id
left join public.profiles p on p.id = a.talent_id
left join public.talent_profiles tp on tp.profile_id = a.talent_id
left join lateral (
  select st.id as self_tape_id, st.duration_s
    from public.self_tapes st
   where st.application_id = b.application_id
   order by st.submitted_at desc
   limit 1
) tape on true;

comment on view public.v_wall_placements is
  'The Wall, My simulation (owner_id) and Scenarios (scenario_id): who is placed on each card.';

revoke all on public.v_wall_placements from anon;
grant select on public.v_wall_placements to authenticated;

-- Realtime: the team sees a scenario change as it happens.
do $$ begin
  alter publication supabase_realtime add table public.wall_scenario_slots;
exception when others then null; end $$;
