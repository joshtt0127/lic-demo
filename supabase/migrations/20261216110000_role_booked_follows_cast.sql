-- Un rôle avec un talent Cast est pourvu : roles.status = 'booked', ce que lit
-- applyGate (« This role is cast ») côté talent. Depuis les six statuts, Cast
-- se pose par le lecteur ou « Confirm casting » et rien ne tenait plus le rôle
-- à jour : on pouvait encore postuler sur un rôle pourvu. Défaire le Cast rouvre
-- le rôle s'il n'a plus personne de Cast. Test : e2e/deletion.spec.ts.

create or replace function public.sync_role_booked()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.status is not distinct from old.status then
    return new;
  end if;
  if new.status = 'cast' then
    update public.roles set status = 'booked' where id = new.role_id and status <> 'booked';
  elsif old.status = 'cast' and not exists (
    select 1 from public.applications a where a.role_id = new.role_id and a.status = 'cast' and a.id <> new.id
  ) then
    update public.roles set status = 'open' where id = new.role_id and status = 'booked';
  end if;
  return new;
end;
$$;
revoke execute on function public.sync_role_booked() from anon, authenticated, public;

drop trigger if exists applications_sync_role_booked on public.applications;
create trigger applications_sync_role_booked
  after update of status on public.applications
  for each row execute function public.sync_role_booked();

-- Les rôles déjà pourvus.
update public.roles r set status = 'booked'
 where r.status <> 'booked'
   and exists (select 1 from public.applications a where a.role_id = r.id and a.status = 'cast');
