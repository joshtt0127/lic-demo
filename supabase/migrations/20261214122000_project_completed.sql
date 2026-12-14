-- CHG‑10 · Completed : « Tous les rôles ont un acteur confirmé », automatique au
-- dernier « Confirm casting ». En base, project_status 'cast' (libellé Completed).
-- Revenir sur un Cast ramène le projet en Selection (ou Live si les
-- candidatures sont encore ouvertes).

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

drop trigger if exists sync_project_completion on public.applications;
create trigger sync_project_completion
  after update of status on public.applications
  for each row execute function public.sync_project_completion();

-- The demo statuses that meant nothing to the new model (« callbacks »,
-- « pre_production ») read as Selection: submissions are no longer the point.
update public.projects set status = 'selection'
 where status in ('callbacks', 'pre_production');

-- One status per project, the same everywhere (CHG‑10): it follows its casting.
-- A published casting under a « draft » project is Live; a closed one, Selection;
-- a « casting » project whose casting was never published is still a Draft.
update public.projects p set status = 'casting'
  from public.casting_calls c
 where c.project_id = p.id and p.status = 'draft' and c.status = 'published';
update public.projects p set status = 'selection'
  from public.casting_calls c
 where c.project_id = p.id and p.status in ('draft', 'casting') and c.status = 'closed';
update public.projects p set status = 'draft', setup_step = coalesce(p.setup_step, 2)
 where p.status = 'casting'
   and not exists (select 1 from public.casting_calls c where c.project_id = p.id and c.status in ('published', 'closed'));

-- A Live project whose deadline has passed is in Selection (CHG‑5).
select public.sweep_submission_deadlines();
