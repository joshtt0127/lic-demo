-- Un seul statut par projet, identique partout (CHG‑10). Le bouton Publish,
-- End submissions et Reopen écrivent déjà les deux ; ce trigger couvre tout le
-- reste (seeds, scripts, anciens écrans) : le projet suit son casting.
create or replace function public.project_follows_casting()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'UPDATE' and new.status is not distinct from old.status then
    return new;
  end if;
  if new.status = 'published' then
    update public.projects set status = 'casting'
     where id = new.project_id and status in ('draft', 'selection', 'callbacks', 'pre_production');
  elsif new.status = 'closed' then
    update public.projects set status = 'selection'
     where id = new.project_id and status in ('draft', 'casting');
  end if;
  return new;
end;
$$;

drop trigger if exists project_follows_casting on public.casting_calls;
create trigger project_follows_casting
  after insert or update of status on public.casting_calls
  for each row execute function public.project_follows_casting();
