-- Selection = plus de nouvelles candidatures, l'équipe review et décide
-- (CHG‑10). Fermer les candidatures ne tranche donc plus pour personne :
-- l'ancien trigger passait tout le monde en « not_selected » à la fermeture.
drop trigger if exists casting_calls_settle_on_close on public.casting_calls;

-- Les talents passés l'apprennent ensemble, à la fin du projet (Production
-- Rules, « Passed talent ») :
--   · Completed : ceux qui restent sans décision sont passés, puis chaque
--     talent passé reçoit une notification ;
--   · Archived sans Completed (projet abandonné) : chaque candidat sans
--     décision finale est prévenu, avec un autre message.
create or replace function public.tell_passes_when_project_ends()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status is not distinct from old.status then
    return new;
  end if;
  if new.status not in ('cast', 'archived') or old.status = 'cast' then
    return new;
  end if;

  -- Ceux qui attendaient encore une décision.
  update public.applications a
       set status = 'not_selected',
           decided_at = coalesce(a.decided_at, now())
      from public.roles r
      join public.casting_calls c on c.id = r.casting_call_id
     where r.id = a.role_id
       and c.project_id = new.id
       and a.status in ('submitted', 'viewed', 'under_review', 'shortlisted', 'callback', 'offer');

  insert into public.notifications (recipient_id, type, title, body, entity_type, entity_id)
  select a.talent_id,
         'application_status',
         'Audition update',
         case when new.status = 'cast'
              then new.title || ' · ' || r.name || ': the role has been cast. Thank you for your audition.'
              else new.title || ': this project will not move forward. Thank you for your audition.'
         end,
         'application',
         a.id
    from public.applications a
    join public.roles r on r.id = a.role_id
    join public.casting_calls c on c.id = r.casting_call_id
   where c.project_id = new.id
     and a.status = 'not_selected';

  return new;
end;
$$;

revoke execute on function public.tell_passes_when_project_ends() from anon, authenticated, public;

drop trigger if exists tell_passes_when_project_ends on public.projects;
create trigger tell_passes_when_project_ends
  after update of status on public.projects
  for each row execute function public.tell_passes_when_project_ends();
