-- S‑07 (User Flow Production) : la page d'un lien d'invitation, sans être connecté.
-- « Request a new invitation » sur un lien expiré prévient la personne qui a
-- invité, qui peut alors « Resend » là où elle a invité. Le jeton suffit : il a
-- été envoyé à cette adresse. Une demande par jour au plus, pour ne pas en faire
-- un moyen de spammer quelqu'un.

create or replace function public.request_new_invite(p_token text)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_inviter uuid;
  v_email   text;
  v_what    text;
  v_id      uuid;
  v_kind    text;
begin
  select i.invited_by, i.email, o.name, i.id, 'organization'
    into v_inviter, v_email, v_what, v_id, v_kind
    from public.organization_invites i
    join public.organizations o on o.id = i.org_id
   where i.token = p_token and i.accepted_at is null and i.expires_at <= now();
  if v_id is null then
    select i.invited_by, i.email, p.title, i.id, 'project'
      into v_inviter, v_email, v_what, v_id, v_kind
      from public.project_invites i
      join public.projects p on p.id = i.project_id
     where i.token = p_token and i.accepted_at is null and i.expires_at <= now();
  end if;
  -- Lien inconnu, utilisé ou encore valide : rien à demander.
  if v_id is null or v_inviter is null then
    return false;
  end if;

  if exists (
    select 1 from public.notifications
     where recipient_id = v_inviter and type = 'invite_renewal_requested'
       and entity_id = v_id and created_at > now() - interval '1 day'
  ) then
    return true;
  end if;

  insert into public.notifications (recipient_id, type, title, body, entity_type, entity_id)
  values (v_inviter, 'invite_renewal_requested', 'An invitation has expired',
          v_email || ' asks for a new link to ' || v_what || '. Press « Resend » where you invited them.',
          v_kind || '_invite', v_id);
  return true;
end;
$$;

revoke execute on function public.request_new_invite(text) from public;
grant execute on function public.request_new_invite(text) to anon, authenticated;
