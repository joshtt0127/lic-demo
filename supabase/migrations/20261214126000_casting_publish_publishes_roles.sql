-- Un casting publié directement (script, ancien écran, API) publie ses rôles
-- avec lui, comme avant les rôles Draft. Seul publish_project() choisit rôle
-- par rôle (« Publish now ») ; il le signale pour la transaction. Un rôle
-- ajouté ensuite par quelqu'un reste Draft jusqu'à « Publish role » (CHG‑12),
-- et Reopen ne publie rien (closed → published).

create or replace function public.publish_system_roles()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_table_name = 'roles' then
    if auth.uid() is null
       and new.published_at is null
       and exists (select 1 from public.casting_calls c where c.id = new.casting_call_id and c.status in ('published', 'closed')) then
      new.published_at := now();
    end if;
  elsif tg_table_name = 'casting_calls' then
    if new.status = 'published' and old.status = 'draft'
       and coalesce(current_setting('lic.choosing_roles', true), '') <> 'on' then
      update public.roles set published_at = now() where casting_call_id = new.id and published_at is null;
    end if;
  end if;
  return new;
end;
$$;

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
  -- Role by role (« Publish now ») : the casting trigger must not publish them all.
  perform set_config('lic.choosing_roles', 'on', true);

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
