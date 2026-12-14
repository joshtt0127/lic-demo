-- Completed = tous les rôles ont un acteur confirmé : plus rien à recevoir.
-- Le dernier « Confirm casting » ferme donc aussi les candidatures du casting.
create or replace function public.sync_project_completion()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_project uuid;
  v_status  text;
  v_open    boolean;
  v_done    boolean;
begin
  if new.status is not distinct from old.status then
    return new;
  end if;
  if new.status <> 'cast' and old.status <> 'cast' then
    return new;
  end if;
  v_project := public.role_project_id(new.role_id);
  select status::text into v_status from public.projects where id = v_project;
  if v_status is null or v_status in ('draft', 'archived') then
    return new;
  end if;

  select bool_and(exists (select 1 from public.applications a where a.role_id = r.id and a.status = 'cast'))
    into v_done
    from public.roles r
    join public.casting_calls c on c.id = r.casting_call_id
   where c.project_id = v_project and r.published_at is not null;

  if coalesce(v_done, false) and v_status <> 'cast' then
    update public.projects set status = 'cast' where id = v_project;
    update public.casting_calls set status = 'closed' where project_id = v_project and status = 'published';
    insert into public.events (type, actor_id, entity_type, entity_id, org_id, project_id, source)
    values ('PROJECT_COMPLETED', auth.uid(), 'project', v_project, public.project_org_id(v_project), v_project, 'app');
  elsif not coalesce(v_done, false) and v_status = 'cast' then
    select exists (select 1 from public.casting_calls where project_id = v_project and status = 'published') into v_open;
    update public.projects set status = case when v_open then 'casting' else 'selection' end::public.project_status
     where id = v_project;
  end if;
  return new;
end;
$$;
