-- Une invitation par email récupérée à l'inscription ne compte pas une seconde
-- fois : l'événement AUDITION_INVITE_SENT a été écrit à l'envoi.
drop function if exists public.deliver_talent_invite(uuid, uuid, uuid, text, uuid);

create or replace function public.deliver_talent_invite(
  p_casting uuid, p_role uuid, p_talent uuid, p_message text, p_from uuid, p_log boolean default true
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_conversation uuid;
  v_org          uuid := public.casting_call_org_id(p_casting);
  v_project      uuid := (select project_id from public.casting_calls where id = p_casting);
begin
  insert into public.casting_invites (casting_call_id, talent_id, invited_by, message, role_id)
  values (p_casting, p_talent, p_from, p_message, p_role)
  on conflict (casting_call_id, talent_id) do update
     set message = excluded.message, role_id = excluded.role_id, invited_by = excluded.invited_by;

  -- Un fil par talent et par rôle (S‑25). Sans expéditeur connu, pas de fil.
  if p_from is null then
    return;
  end if;
  select c.id into v_conversation
    from public.conversations c
   where c.context_type = 'role' and c.context_id = p_role
     and exists (select 1 from public.conversation_members m where m.conversation_id = c.id and m.profile_id = p_talent)
     and exists (select 1 from public.conversation_members m where m.conversation_id = c.id and m.profile_id = p_from)
   limit 1;
  if v_conversation is null then
    insert into public.conversations (subject, context_type, context_id, org_id, created_by)
    values ((select name from public.roles where id = p_role), 'role', p_role, v_org, p_from)
    returning id into v_conversation;
    insert into public.conversation_members (conversation_id, profile_id, last_read_at)
    values (v_conversation, p_from, now()), (v_conversation, p_talent, null);
  end if;
  if p_from is not null and coalesce(btrim(p_message), '') <> '' then
    insert into public.messages (conversation_id, sender_id, body) values (v_conversation, p_from, p_message);
    update public.conversations set last_message_at = now() where id = v_conversation;
  end if;

  if not p_log then
    return;
  end if;
  insert into public.events (type, actor_id, entity_type, entity_id, org_id, project_id, role_id, subject_id, source)
  values ('AUDITION_INVITE_SENT', p_from, 'role', p_role, v_org, v_project, p_role, p_talent, 'app');
end;
$$;

revoke execute on function public.deliver_talent_invite(uuid, uuid, uuid, text, uuid, boolean) from anon, authenticated, public;

create or replace function public.invite_talents(
  p_project uuid, p_role uuid, p_talents uuid[], p_emails text[], p_message text
) returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_casting public.casting_calls;
  v_role    text;
  v_title   text;
  v_talent  uuid;
  v_email   text;
  v_found   uuid;
  v_invite  public.talent_email_invites;
  v_base    text := coalesce(public.email_setting('app_base_url'), 'http://localhost:5180');
  v_sent    int := 0;
  v_mailed  int := 0;
begin
  if not public.can_edit_project(p_project) then
    raise exception 'Only a Project Admin or a Decider can invite talents' using errcode = '42501';
  end if;
  select * into v_casting from public.casting_calls where project_id = p_project order by created_at limit 1;
  if v_casting.status <> 'published' then
    raise exception 'Publish the project before inviting talents' using errcode = '22023';
  end if;
  select r.name into v_role from public.roles r where r.id = p_role and r.casting_call_id = v_casting.id;
  if v_role is null then
    raise exception 'Choose a role of this project' using errcode = '22023';
  end if;
  if coalesce(btrim(p_message), '') = '' then
    raise exception 'Write a message' using errcode = '22023';
  end if;
  select title into v_title from public.projects where id = p_project;

  foreach v_talent in array coalesce(p_talents, '{}') loop
    if exists (select 1 from public.profiles where id = v_talent and account_type = 'talent') then
      perform public.deliver_talent_invite(v_casting.id, p_role, v_talent, p_message, auth.uid());
      v_sent := v_sent + 1;
    end if;
  end loop;

  foreach v_email in array coalesce(p_emails, '{}') loop
    v_email := lower(btrim(v_email));
    continue when v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$';
    select p.id into v_found
      from auth.users u join public.profiles p on p.id = u.id
     where lower(u.email) = v_email and p.account_type = 'talent';
    if v_found is not null then
      perform public.deliver_talent_invite(v_casting.id, p_role, v_found, p_message, auth.uid());
      v_sent := v_sent + 1;
      continue;
    end if;
    insert into public.talent_email_invites (casting_call_id, role_id, email, message, invited_by)
    values (v_casting.id, p_role, v_email, p_message, auth.uid())
    on conflict (casting_call_id, email) do update
       set role_id = excluded.role_id, message = excluded.message, invited_by = excluded.invited_by
    returning * into v_invite;
    insert into public.email_outbox (to_email, subject, html, kind)
    values (
      v_email,
      'Audition for ' || v_role || ' in ' || v_title,
      public.email_html('Audition for ' || v_role || ' in ' || v_title, p_message,
                        'Create my Talent account', v_base || '/auth/sign-up?invite=' || v_invite.token),
      'talent_invite'
    );
    insert into public.events (type, actor_id, entity_type, entity_id, org_id, project_id, role_id, source, metadata)
    values ('AUDITION_INVITE_SENT', auth.uid(), 'role', p_role, public.casting_call_org_id(v_casting.id), p_project, p_role, 'app',
            jsonb_build_object('email_invite', v_invite.id));
    v_mailed := v_mailed + 1;
  end loop;

  return jsonb_build_object('invited', v_sent, 'emailed', v_mailed);
end;
$$;

create or replace function public.claim_talent_email_invites()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_invite public.talent_email_invites;
  v_email  text;
begin
  if new.account_type is distinct from 'talent' or old.account_type is not distinct from 'talent' then
    return new;
  end if;
  select lower(email) into v_email from auth.users where id = new.id;
  for v_invite in
    select * from public.talent_email_invites where lower(email) = v_email and claimed_at is null
  loop
    perform public.deliver_talent_invite(v_invite.casting_call_id, v_invite.role_id, new.id,
                                         coalesce(v_invite.message, ''), v_invite.invited_by, false);
    update public.talent_email_invites set claimed_by = new.id, claimed_at = now() where id = v_invite.id;
  end loop;
  return new;
end;
$$;

