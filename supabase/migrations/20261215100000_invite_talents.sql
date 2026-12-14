-- PF6 · Communicate with talents (User Flow Production ; CHG‑18, S‑23, S‑26).
--
--   · Invite talents (S‑23) : un ou plusieurs talents, un rôle du projet, un
--     message modifiable. Inscrit : l'invitation arrive dans sa messagerie Let
--     It Cast (fil lié au rôle). Pas inscrit : un email avec un lien vers
--     l'inscription Talent ; l'invitation l'attend et lui revient à son arrivée.
--     Chaque invitation : événement AUDITION_INVITE_SENT.
--   · Settings > Templates (S‑26) : les messages automatiques (invitation,
--     callback, cast, rejet à la fin du projet, projet abandonné), par
--     organisation. Sans modèle enregistré, le texte par défaut.

-- ── Modèles ─────────────────────────────────────────────────────────────────

create table if not exists public.message_templates (
  org_id     uuid not null references public.organizations (id) on delete cascade,
  kind       text not null check (kind in ('invite', 'callback', 'cast', 'rejection', 'project_ended')),
  body       text not null check (length(btrim(body)) > 0),
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now(),
  primary key (org_id, kind)
);

alter table public.message_templates enable row level security;

/** Qui modifie les modèles : l'Owner, un Admin, ou un Project Admin d'un projet de l'organisation. */
create or replace function public.can_edit_templates(p_org uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(public.is_org_admin(p_org), false)
      or exists (
        select 1 from public.project_members pm
          join public.projects p on p.id = pm.project_id
         where p.org_id = p_org and pm.profile_id = auth.uid() and pm.is_project_admin
      );
$$;

drop policy if exists message_templates_read on public.message_templates;
create policy message_templates_read on public.message_templates
  for select to authenticated using (public.is_org_member(org_id));

drop policy if exists message_templates_write on public.message_templates;
create policy message_templates_write on public.message_templates
  for all to authenticated
  using (public.can_edit_templates(org_id))
  with check (public.can_edit_templates(org_id));

create or replace function public.default_template(p_kind text)
returns text
language sql
immutable
as $$
  select case p_kind
    when 'invite'        then 'Hi {talent}, we would love to see you audition for {role} in {project}. Open the casting to send your self-tape.'
    when 'callback'      then '{project} · {role}: callback requested'
    when 'cast'          then '{project} · {role}: you have been cast'
    when 'rejection'     then '{project} · {role}: the role has been cast. Thank you for your audition.'
    when 'project_ended' then '{project}: this project will not move forward. Thank you for your audition.'
  end;
$$;

/** Le texte d'un message automatique : le modèle de l'organisation, sinon le défaut, rempli. */
create or replace function public.template_text(p_org uuid, p_kind text, p_project text, p_role text, p_talent text)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select replace(replace(replace(
           coalesce((select body from public.message_templates where org_id = p_org and kind = p_kind),
                    public.default_template(p_kind)),
           '{project}', coalesce(p_project, '')),
           '{role}', coalesce(p_role, '')),
           '{talent}', coalesce(p_talent, ''));
$$;

-- Le callback et le cast passent par les modèles.
create or replace function public.notify_application_status()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_role    text;
  v_project text;
  v_org     uuid;
  v_body    text;
begin
  if new.status is not distinct from old.status then
    return new;
  end if;
  if new.status in ('draft', 'submitted', 'withdrawn', 'not_selected') then
    return new;
  end if;
  if new.status = 'under_review' and old.status <> 'submitted' then
    return new;
  end if;

  select r.name, p.title, p.org_id into v_role, v_project, v_org
    from public.roles r
    join public.casting_calls c on c.id = r.casting_call_id
    join public.projects p on p.id = c.project_id
   where r.id = new.role_id;

  v_body := case new.status
    when 'under_review' then 'Your audition for ' || v_role || ' has been viewed'
    when 'shortlisted'  then v_project || ' · ' || v_role || ': you have been shortlisted'
    when 'callback'     then public.template_text(v_org, 'callback', v_project, v_role, public.profile_name(new.talent_id))
    when 'cast'         then public.template_text(v_org, 'cast', v_project, v_role, public.profile_name(new.talent_id))
    else v_project || ' · ' || v_role
  end;

  insert into public.notifications (recipient_id, type, title, body, entity_type, entity_id)
  values (
    new.talent_id,
    'application_status',
    case when new.status = 'under_review' then 'Audition viewed' else 'Audition update' end,
    v_body,
    'application',
    new.id
  );

  if new.status = 'under_review' then
    insert into public.events (type, actor_id, entity_type, entity_id, org_id, project_id, role_id, subject_id, source)
    values ('TALENT_NOTIFIED_VIEWED', null, 'application', new.id, public.role_org_id(new.role_id),
            public.role_project_id(new.role_id), new.role_id, new.talent_id, 'system');
  end if;

  return new;
end;
$$;

-- Le rejet à la fin du projet et le projet abandonné aussi.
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
         public.template_text(new.org_id,
                              case when new.status = 'cast' then 'rejection' else 'project_ended' end,
                              new.title, r.name, public.profile_name(a.talent_id)),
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

-- ── Invite talents (S‑23) ───────────────────────────────────────────────────

alter table public.casting_invites
  add column if not exists role_id uuid references public.roles (id) on delete set null;

-- Les invitations par email, pour quelqu'un qui n'a pas encore de compte.
create table if not exists public.talent_email_invites (
  id              uuid primary key default gen_random_uuid(),
  casting_call_id uuid not null references public.casting_calls (id) on delete cascade,
  role_id         uuid references public.roles (id) on delete set null,
  email           text not null,
  message         text,
  token           text not null unique default encode(gen_random_bytes(18), 'hex'),
  invited_by      uuid references public.profiles (id) on delete set null,
  claimed_by      uuid references public.profiles (id) on delete set null,
  claimed_at      timestamptz,
  created_at      timestamptz not null default now(),
  unique (casting_call_id, email)
);

alter table public.talent_email_invites enable row level security;

drop policy if exists talent_email_invites_read on public.talent_email_invites;
create policy talent_email_invites_read on public.talent_email_invites
  for select to authenticated
  using (public.can_see_project((select c.project_id from public.casting_calls c where c.id = casting_call_id)));

revoke insert, update, delete on public.talent_email_invites from anon, authenticated;

/** L'invitation d'un talent inscrit : le droit de voir le casting, et le message dans sa messagerie. */
create or replace function public.deliver_talent_invite(
  p_casting uuid, p_role uuid, p_talent uuid, p_message text, p_from uuid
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

  insert into public.events (type, actor_id, entity_type, entity_id, org_id, project_id, role_id, subject_id, source)
  values ('AUDITION_INVITE_SENT', p_from, 'role', p_role, v_org, v_project, p_role, p_talent, 'app');
end;
$$;

revoke execute on function public.deliver_talent_invite(uuid, uuid, uuid, text, uuid) from anon, authenticated, public;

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

revoke execute on function public.invite_talents(uuid, uuid, uuid[], text[], text) from anon, public;
grant execute on function public.invite_talents(uuid, uuid, uuid[], text[], text) to authenticated;

-- À l'inscription Talent, les invitations envoyées à cette adresse lui reviennent.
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
                                         coalesce(v_invite.message, ''), v_invite.invited_by);
    update public.talent_email_invites set claimed_by = new.id, claimed_at = now() where id = v_invite.id;
  end loop;
  return new;
end;
$$;

revoke execute on function public.claim_talent_email_invites() from anon, authenticated, public;

drop trigger if exists claim_talent_email_invites on public.profiles;
create trigger claim_talent_email_invites
  after update of account_type on public.profiles
  for each row execute function public.claim_talent_email_invites();
