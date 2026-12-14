-- Recette CHG‑12 et CHG‑13.
--
-- 1. Sur un projet Live, modifier la deadline, les consignes de tape, les
--    sides ou les dates d'un rôle prévient les talents du rôle : ceux qui ont
--    candidaté et ceux qu'on y a invités. Le lieu se journalise seulement.
-- 2. The Wall connaît le rôle encore en Draft (published_at) pour le griser
--    jusqu'à « Publish role ».
-- 3. Changer le Team mode ou la matrice de permissions laisse une trace
--    (TEAM_MODEL_SET).

create or replace function public.record_casting_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_changed  text[] := '{}';
  v_notify   boolean := false;
  v_org      uuid;
  v_title    text;
begin
  if auth.uid() is null then
    return new;
  end if;

  if new.deadline_at is distinct from old.deadline_at then
    v_changed := array_append(v_changed, 'deadline_at');
    v_notify := true;
  end if;
  -- Le lieu se journalise sans réveiller personne (CHG‑12 : deadline,
  -- consignes, sides et dates seulement).
  if new.location is distinct from old.location then
    v_changed := array_append(v_changed, 'location');
  end if;
  if new.title is distinct from old.title then
    v_changed := array_append(v_changed, 'title');
  end if;
  if new.description is distinct from old.description then
    v_changed := array_append(v_changed, 'description');
  end if;
  if new.compensation is distinct from old.compensation then
    v_changed := array_append(v_changed, 'compensation');
  end if;
  if new.visibility is distinct from old.visibility then
    v_changed := array_append(v_changed, 'visibility');
  end if;

  if array_length(v_changed, 1) is null then
    return new;
  end if;

  select p.org_id into v_org from public.projects p where p.id = new.project_id;

  insert into public.events (type, actor_id, entity_type, entity_id, org_id, before, after, metadata)
  values (
    'CASTING_UPDATED',
    auth.uid(),
    'casting_call',
    new.id,
    v_org,
    jsonb_build_object('deadline_at', old.deadline_at, 'location', old.location,
                       'title', old.title, 'visibility', old.visibility),
    jsonb_build_object('deadline_at', new.deadline_at, 'location', new.location,
                       'title', new.title, 'visibility', new.visibility),
    jsonb_build_object('changed', to_jsonb(v_changed), 'notified', v_notify)
  );

  if v_notify then
    v_title := coalesce(new.title, 'A casting');
    insert into public.notifications (recipient_id, type, title, body, entity_type, entity_id)
    select distinct a.talent_id,
           'casting_updated',
           v_title || ' has changed',
           'The deadline moved.',
           'casting_call',
           new.id
      from public.applications a
      join public.roles r on r.id = a.role_id
     where r.casting_call_id = new.id
       and a.status not in ('withdrawn', 'not_selected', 'cast');
  end if;

  return new;
end;
$$;

create or replace function public.record_role_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_changed text[] := '{}';
  v_body    text;
begin
  if auth.uid() is null then
    return new;
  end if;
  if new.selftape_instructions is distinct from old.selftape_instructions then
    v_changed := array_append(v_changed, 'selftape_instructions');
  end if;
  if new.sides_url is distinct from old.sides_url then
    v_changed := array_append(v_changed, 'sides_url');
  end if;
  if new.shooting_start is distinct from old.shooting_start or new.shooting_end is distinct from old.shooting_end then
    v_changed := array_append(v_changed, 'dates');
  end if;
  if array_length(v_changed, 1) is null then
    return new;
  end if;

  insert into public.events (type, actor_id, entity_type, entity_id, org_id, project_id, role_id, before, after, metadata)
  values ('CASTING_UPDATED', auth.uid(), 'role', new.id, public.role_org_id(new.id), public.role_project_id(new.id), new.id,
          jsonb_build_object('selftape_instructions', old.selftape_instructions, 'sides_url', old.sides_url,
                             'shooting_start', old.shooting_start, 'shooting_end', old.shooting_end),
          jsonb_build_object('selftape_instructions', new.selftape_instructions, 'sides_url', new.sides_url,
                             'shooting_start', new.shooting_start, 'shooting_end', new.shooting_end),
          jsonb_build_object('changed', to_jsonb(v_changed), 'notified', new.published_at is not null));

  -- Un rôle encore en Draft n'a pas de talents à prévenir.
  if new.published_at is null then
    return new;
  end if;

  v_body := coalesce(new.name, 'A role') || ' — ' || case
    when v_changed = array['selftape_instructions'] then 'the production updated what they want to see.'
    when v_changed = array['sides_url'] then 'new sides are available.'
    when v_changed = array['dates'] then 'the shooting dates changed.'
    else 'the production updated the role.'
  end;

  insert into public.notifications (recipient_id, type, title, body, entity_type, entity_id)
  select distinct talent_id, 'casting_updated', 'A role you are on has changed', v_body, 'role', new.id
    from (
      select a.talent_id from public.applications a
       where a.role_id = new.id and a.status not in ('withdrawn', 'not_selected', 'cast', 'draft')
      union
      select i.talent_id from public.casting_invites i where i.role_id = new.id
    ) recipients;

  return new;
end;
$$;

revoke execute on function public.record_role_update() from anon, authenticated, public;

create or replace view public.v_wall_roles with (security_invoker = true) as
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
  tape.duration_s,
  r.published_at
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
  'The Wall, Live: one row per role, its counters, the Cast talent, and published_at (a Draft role is greyed).';
revoke all on public.v_wall_roles from anon;

create or replace function public.record_team_model()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    return new;
  end if;
  if new.team_mode is distinct from old.team_mode or new.permissions is distinct from old.permissions then
    insert into public.events (type, actor_id, entity_type, entity_id, org_id, project_id, before, after)
    values ('TEAM_MODEL_SET', auth.uid(), 'project', new.id, new.org_id, new.id,
            jsonb_build_object('team_mode', old.team_mode, 'permissions', old.permissions),
            jsonb_build_object('team_mode', new.team_mode, 'permissions', new.permissions));
  end if;
  return new;
end;
$$;

revoke execute on function public.record_team_model() from anon, authenticated, public;

drop trigger if exists projects_record_team_model on public.projects;
create trigger projects_record_team_model
  after update of team_mode, permissions on public.projects
  for each row execute function public.record_team_model();
