-- Roles written by the system (seeds, service scripts: no auth.uid()) into a
-- published casting are published with it. People go through publish_project()
-- and publish_role(), which choose role by role.

create or replace function public.publish_system_roles()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is not null then
    return new;
  end if;
  if tg_table_name = 'roles' then
    if new.published_at is null
       and exists (select 1 from public.casting_calls c where c.id = new.casting_call_id and c.status in ('published', 'closed')) then
      new.published_at := now();
    end if;
  elsif tg_table_name = 'casting_calls' then
    if new.status = 'published' and old.status is distinct from 'published' then
      update public.roles set published_at = now() where casting_call_id = new.id and published_at is null;
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists publish_system_roles on public.roles;
create trigger publish_system_roles
  before insert on public.roles
  for each row execute function public.publish_system_roles();

drop trigger if exists publish_system_roles_casting on public.casting_calls;
create trigger publish_system_roles_casting
  after update of status on public.casting_calls
  for each row execute function public.publish_system_roles();
