-- PF2 · Invite the team and manage access (User Flow Production ; CHG‑8).
--
--   · Invite member (S‑21) : un email, un niveau (Admin ou Member), les projets
--     où l'ajouter. Lien valable 15 jours, « Pending » + « Resend ».
--   · Invite to team (S‑22) : un email et un rôle de projet (Viewer par
--     défaut). Même organisation : ajouté tout de suite, notifié. Ailleurs :
--     un Guest, invité par email à ce seul projet.
--   · Un nom du carnet Collaborators : accès immédiat, notification.
--   · Retirer : un Guest (Project Admin, Owner, Admin), un Member (Owner,
--     Admin ; un Admin ne retire pas l'Owner, seul l'Owner retire un Admin).
--     Accès perdu tout de suite, l'historique reste. « Leave project » à tout
--     moment, le Project Admin est notifié.

-- ── Invite member : projets, 15 jours, Resend ────────────────────────────────

alter table public.organization_invites
  add column if not exists project_ids uuid[] not null default '{}',
  add column if not exists resent_at timestamptz;
alter table public.organization_invites alter column expires_at set default now() + interval '15 days';

-- ── Invite to team : les Guests d'un projet ──────────────────────────────────

create table if not exists public.project_invites (
  id           uuid primary key default gen_random_uuid(),
  project_id   uuid not null references public.projects (id) on delete cascade,
  email        text not null,
  project_role public.project_role not null default 'viewer',
  token        text not null unique default encode(gen_random_bytes(18), 'hex'),
  invited_by   uuid references public.profiles (id) on delete set null,
  expires_at   timestamptz not null default now() + interval '15 days',
  accepted_at  timestamptz,
  resent_at    timestamptz,
  created_at   timestamptz not null default now(),
  unique (project_id, email)
);

alter table public.project_invites enable row level security;

drop policy if exists project_invites_read on public.project_invites;
create policy project_invites_read on public.project_invites
  for select to authenticated
  using (public.can_see_project(project_id) or lower(email) = lower(coalesce(auth.email(), '')));

-- Écrites par les fonctions ci-dessous seulement.
revoke insert, update, delete on public.project_invites from anon, authenticated;

-- ── Helpers ──────────────────────────────────────────────────────────────────

create or replace function public.profile_name(p_profile uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(nullif(trim(coalesce(first_name, '') || ' ' || coalesce(last_name, '')), ''), 'A teammate')
    from public.profiles where id = p_profile;
$$;

create or replace function public.project_role_label(p_role public.project_role)
returns text
language sql
immutable
as $$
  select case p_role when 'decider' then 'Decider' when 'reviewer' then 'Reviewer' else 'Viewer' end;
$$;

/** Ce que l'appelant peut faire sur l'équipe d'un projet : Project Admin, Owner ou Admin de l'organisation. */
create or replace function public.can_manage_project_team(p_project uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_project_admin(p_project) or coalesce(public.is_org_admin(public.project_org_id(p_project)), false);
$$;

-- ── Invite to team (S‑22) ────────────────────────────────────────────────────

create or replace function public.invite_to_project(p_project uuid, p_email text, p_role public.project_role default 'viewer')
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_email   text := lower(btrim(p_email));
  v_org     uuid := public.project_org_id(p_project);
  v_profile uuid;
  v_title   text;
  v_invite  public.project_invites;
begin
  if not public.can_manage_project_team(p_project) then
    raise exception 'Only a Project Admin can invite to this project' using errcode = '42501';
  end if;
  if v_email !~ '^[^\s@]+@[^\s@]+\.[^\s@]+$' then
    raise exception 'Enter a valid email address' using errcode = '22023';
  end if;
  select title into v_title from public.projects where id = p_project;

  -- Même organisation : ajouté tout de suite.
  select m.profile_id into v_profile
    from public.organization_members m
    join auth.users u on u.id = m.profile_id
   where m.org_id = v_org and m.status = 'active' and lower(u.email) = v_email
   limit 1;

  if v_profile is not null then
    insert into public.project_members (project_id, profile_id, role, project_role, added_by)
    values (p_project, v_profile, 'member', p_role, auth.uid())
    on conflict (project_id, profile_id) do update set project_role = excluded.project_role;
    insert into public.notifications (recipient_id, type, title, body, entity_type, entity_id)
    values (v_profile, 'project_access', 'You''ve been added to ' || v_title,
            public.profile_name(auth.uid()) || ' added you to ' || v_title || ' as ' || public.project_role_label(p_role) || '.',
            'project', p_project);
    insert into public.events (type, actor_id, entity_type, entity_id, org_id, project_id, subject_id, source)
    values ('MEMBER_ADDED_TO_PROJECT', auth.uid(), 'project', p_project, v_org, p_project, v_profile, 'app');
    return jsonb_build_object('kind', 'added', 'profile_id', v_profile);
  end if;

  -- Ailleurs (ou pas encore de compte) : un Guest, par email.
  insert into public.project_invites (project_id, email, project_role, invited_by)
  values (p_project, v_email, p_role, auth.uid())
  on conflict (project_id, email) do update
     set project_role = excluded.project_role,
         invited_by = excluded.invited_by,
         expires_at = now() + interval '15 days',
         accepted_at = null,
         resent_at = now()
  returning * into v_invite;

  insert into public.events (type, actor_id, entity_type, entity_id, org_id, project_id, source, metadata)
  values ('GUEST_INVITED', auth.uid(), 'project', p_project, v_org, p_project, 'app',
          jsonb_build_object('invite_id', v_invite.id, 'project_role', p_role));
  return jsonb_build_object('kind', 'invited', 'invite_id', v_invite.id, 'token', v_invite.token);
end;
$$;

-- ── Collaborators : les gens avec qui j'ai travaillé, toutes organisations ───

create or replace function public.my_collaborators()
returns table (
  profile_id   uuid,
  name         text,
  avatar_url   text,
  job_title    text,
  email        text,
  projects     integer,
  last_project text,
  orgs         text[]
)
language sql
stable
security definer
set search_path = public
as $$
  with mine as (
    select pm.project_id from public.project_members pm where pm.profile_id = auth.uid()
  ),
  shared as (
    select pm.profile_id, pm.project_id, pm.created_at
      from public.project_members pm
     where pm.project_id in (select project_id from mine) and pm.profile_id <> auth.uid()
    union all
    select m.profile_id, null::uuid, m.created_at
      from public.organization_members m
     where m.status = 'active' and m.profile_id <> auth.uid()
       and m.org_id in (select org_id from public.organization_members where profile_id = auth.uid() and status = 'active')
  )
  select s.profile_id,
         public.profile_name(s.profile_id),
         p.avatar_url,
         (select pp.job_title from public.production_profiles pp where pp.profile_id = s.profile_id),
         u.email::text,
         count(distinct s.project_id)::int,
         (select pr.title from public.project_members pm2 join public.projects pr on pr.id = pm2.project_id
           where pm2.profile_id = s.profile_id and pm2.project_id in (select project_id from mine)
           order by pm2.created_at desc limit 1),
         array(select distinct o.name from public.organization_members m join public.organizations o on o.id = m.org_id
                where m.profile_id = s.profile_id and m.status = 'active' order by o.name)
    from shared s
    join public.profiles p on p.id = s.profile_id
    join auth.users u on u.id = s.profile_id
   where p.account_type = 'production'
   group by s.profile_id, p.avatar_url, u.email
   order by public.profile_name(s.profile_id);
$$;

/** Un nom du carnet : accès immédiat, notification « [Org] added you to [project] as [role] ». */
create or replace function public.add_collaborator(p_project uuid, p_profile uuid, p_role public.project_role default 'viewer')
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_title text;
  v_org   text;
begin
  if not public.can_manage_project_team(p_project) then
    raise exception 'Only a Project Admin can add to this project' using errcode = '42501';
  end if;
  if not exists (select 1 from public.my_collaborators() c where c.profile_id = p_profile) then
    raise exception 'Invite this person by email' using errcode = '42501';
  end if;
  select p.title, o.name into v_title, v_org
    from public.projects p join public.organizations o on o.id = p.org_id where p.id = p_project;

  insert into public.project_members (project_id, profile_id, role, project_role, added_by)
  values (p_project, p_profile, 'member', p_role, auth.uid())
  on conflict (project_id, profile_id) do update set project_role = excluded.project_role;

  insert into public.notifications (recipient_id, type, title, body, entity_type, entity_id)
  values (p_profile, 'project_access', v_org || ' added you to ' || v_title,
          v_org || ' added you to ' || v_title || ' as ' || public.project_role_label(p_role) || '. You can leave the project at any time.',
          'project', p_project);
  insert into public.events (type, actor_id, entity_type, entity_id, org_id, project_id, subject_id, source)
  values ('COLLABORATOR_ADDED', auth.uid(), 'project', p_project, public.project_org_id(p_project), p_project, p_profile, 'app');
end;
$$;

-- ── Join : un seul lien /invite/:token pour les deux sortes d'invitation ─────

create or replace function public.accept_invite(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org_invite public.organization_invites;
  v_invite     public.project_invites;
  v_email      text := lower(coalesce(auth.email(), ''));
  v_type       text;
  v_project    uuid;
begin
  if auth.uid() is null then
    raise exception 'Sign in to accept an invitation' using errcode = '42501';
  end if;

  select * into v_org_invite from public.organization_invites where token = p_token limit 1;
  if v_org_invite.id is not null then
    perform public.accept_organization_invite(p_token);
    foreach v_project in array v_org_invite.project_ids loop
      insert into public.project_members (project_id, profile_id, role, project_role, added_by)
      values (v_project, auth.uid(), 'member', 'reviewer', v_org_invite.invited_by)
      on conflict (project_id, profile_id) do nothing;
    end loop;
    update public.profiles set account_type = 'production' where id = auth.uid() and account_type is null;
    insert into public.events (type, actor_id, entity_type, entity_id, org_id, source)
    values ('MEMBER_JOINED', auth.uid(), 'organization', v_org_invite.org_id, v_org_invite.org_id, 'app');
    return jsonb_build_object('kind', 'member', 'org_id', v_org_invite.org_id,
                              'project_id', v_org_invite.project_ids[1]);
  end if;

  select * into v_invite from public.project_invites where token = p_token limit 1;
  if v_invite.id is null then
    raise exception 'This invitation link is not valid' using errcode = '22023';
  end if;
  if v_invite.expires_at <= now() then
    raise exception 'This invitation has expired' using errcode = '22023';
  end if;
  if lower(v_invite.email) is distinct from v_email then
    raise exception 'This invitation was sent to another address' using errcode = '42501';
  end if;

  -- Un compte Talent ne peut pas être Guest. L'invitation reste « Pending »
  -- côté production : rien ne révèle que c'est un compte Talent.
  select account_type::text into v_type from public.profiles where id = auth.uid();
  if v_type = 'talent' then
    raise exception 'Guest access requires a Production account. Create one with another email.' using errcode = '42501';
  end if;
  update public.profiles set account_type = 'production' where id = auth.uid() and account_type is null;

  if v_invite.accepted_at is null then
    insert into public.project_members (project_id, profile_id, role, project_role, added_by)
    values (v_invite.project_id, auth.uid(), 'member', v_invite.project_role, v_invite.invited_by)
    on conflict (project_id, profile_id) do nothing;
    update public.project_invites set accepted_at = now() where id = v_invite.id;
    insert into public.events (type, actor_id, entity_type, entity_id, org_id, project_id, source)
    values ('GUEST_JOINED', auth.uid(), 'project', v_invite.project_id,
            public.project_org_id(v_invite.project_id), v_invite.project_id, 'app');
  end if;
  return jsonb_build_object('kind', 'guest', 'project_id', v_invite.project_id);
end;
$$;

/** Ce que le lien dit avant de se connecter : pour qui, quoi, encore valable ? */
create or replace function public.describe_invite(p_token text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
    (select jsonb_build_object('email', i.email, 'what', o.name, 'expired', i.expires_at <= now(), 'used', i.accepted_at is not null)
       from public.organization_invites i join public.organizations o on o.id = i.org_id where i.token = p_token),
    (select jsonb_build_object('email', i.email, 'what', p.title, 'expired', i.expires_at <= now(), 'used', i.accepted_at is not null)
       from public.project_invites i join public.projects p on p.id = i.project_id where i.token = p_token)
  );
$$;

-- ── Resend ───────────────────────────────────────────────────────────────────

create or replace function public.resend_invite(p_invite uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.organization_invites
     set expires_at = now() + interval '15 days', resent_at = now()
   where id = p_invite and accepted_at is null and public.is_org_admin(org_id);
  if found then return; end if;
  update public.project_invites
     set expires_at = now() + interval '15 days', resent_at = now()
   where id = p_invite and accepted_at is null and public.can_manage_project_team(project_id);
  if not found then
    raise exception 'This invitation cannot be resent' using errcode = '42501';
  end if;
end;
$$;

create or replace function public.revoke_project_invite(p_invite uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  delete from public.project_invites where id = p_invite and public.can_manage_project_team(project_id);
  if not found then
    raise exception 'This invitation cannot be revoked' using errcode = '42501';
  end if;
end;
$$;

-- ── Emails : à l'envoi et à chaque Resend ────────────────────────────────────

create or replace function public.enqueue_project_invite_email()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_title text;
  v_who   text;
  v_base  text := coalesce(public.email_setting('app_base_url'), 'http://localhost:5180');
begin
  if tg_op = 'UPDATE' and new.resent_at is not distinct from old.resent_at then
    return new;
  end if;
  select title into v_title from public.projects where id = new.project_id;
  v_who := public.profile_name(new.invited_by);
  insert into public.email_outbox (to_email, subject, html, kind)
  values (
    new.email,
    'Join ' || v_title || ' on Let It Cast',
    public.email_html(
      'Join ' || v_title || ' on Let It Cast',
      v_who || ' invited you to ' || v_title || ' as ' || public.project_role_label(new.project_role) ||
        '. The link is valid for 15 days.',
      'Join',
      v_base || '/invite/' || new.token
    ),
    'team_invite'
  );
  return new;
end;
$$;

drop trigger if exists project_invites_email on public.project_invites;
create trigger project_invites_email
  after insert or update of resent_at on public.project_invites
  for each row execute function public.enqueue_project_invite_email();

drop trigger if exists invites_resend_email on public.organization_invites;
create trigger invites_resend_email
  after update of resent_at on public.organization_invites
  for each row
  when (new.resent_at is distinct from old.resent_at)
  execute function public.enqueue_invite_email();

-- ── Retirer, quitter ─────────────────────────────────────────────────────────

/** Retirer quelqu'un d'un projet (S‑17). Un Project Admin ne retire ni l'Owner ni un Admin. */
create or replace function public.remove_project_member(p_project uuid, p_profile uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_org         uuid := public.project_org_id(p_project);
  v_target_role text;
  v_caller_role text;
begin
  if not public.can_manage_project_team(p_project) then
    raise exception 'Only a Project Admin, the Owner or an Admin can remove someone' using errcode = '42501';
  end if;
  select role::text into v_target_role from public.organization_members
   where org_id = v_org and profile_id = p_profile and status = 'active';
  select role::text into v_caller_role from public.organization_members
   where org_id = v_org and profile_id = auth.uid() and status = 'active';
  if v_target_role = 'owner' or (v_target_role = 'admin' and coalesce(v_caller_role, '') <> 'owner') then
    raise exception 'A Project Admin cannot remove the Owner or an Admin' using errcode = '42501';
  end if;

  delete from public.project_members where project_id = p_project and profile_id = p_profile;
  -- Sans notification ; ses ratings, commentaires et décisions restent.
  insert into public.events (type, actor_id, entity_type, entity_id, org_id, project_id, subject_id, source)
  values (case when v_target_role is null then 'GUEST_REMOVED' else 'MEMBER_REMOVED_FROM_PROJECT' end,
          auth.uid(), 'project', p_project, v_org, p_project, p_profile, 'app');
end;
$$;

/** « Leave project » : à tout moment ; le Project Admin est notifié. */
create or replace function public.leave_project(p_project uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_title text;
  v_name  text := public.profile_name(auth.uid());
begin
  select title into v_title from public.projects where id = p_project;
  delete from public.project_members where project_id = p_project and profile_id = auth.uid();
  if not found then
    raise exception 'You are not on this project' using errcode = '22023';
  end if;
  insert into public.notifications (recipient_id, type, title, body, entity_type, entity_id)
  select pm.profile_id, 'project_access', v_name || ' left ' || v_title,
         v_name || ' left the project team of ' || v_title || '.', 'project', p_project
    from public.project_members pm
   where pm.project_id = p_project and pm.is_project_admin;
  insert into public.events (type, actor_id, entity_type, entity_id, org_id, project_id, source)
  values ('PROJECT_LEFT', auth.uid(), 'project', p_project, public.project_org_id(p_project), p_project, 'app');
end;
$$;

/** Retirer un Member de l'organisation (S‑20) : Owner ou Admin ; un Admin ne retire pas l'Owner, seul l'Owner retire un Admin. */
create or replace function public.remove_org_member(p_org uuid, p_profile uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_target text;
  v_caller text;
begin
  select role::text into v_caller from public.organization_members where org_id = p_org and profile_id = auth.uid() and status = 'active';
  select role::text into v_target from public.organization_members where org_id = p_org and profile_id = p_profile;
  if v_caller not in ('owner', 'admin') then
    raise exception 'Only the Owner or an Admin can remove a member' using errcode = '42501';
  end if;
  if v_target = 'owner' or (v_target = 'admin' and v_caller <> 'owner') then
    raise exception 'Only the Owner can remove an Admin, and nobody removes the Owner' using errcode = '42501';
  end if;
  delete from public.project_members pm
   using public.projects p
   where p.id = pm.project_id and p.org_id = p_org and pm.profile_id = p_profile;
  delete from public.organization_members where org_id = p_org and profile_id = p_profile;
  insert into public.events (type, actor_id, entity_type, entity_id, org_id, subject_id, source)
  values ('MEMBER_REMOVED', auth.uid(), 'organization', p_org, p_org, p_profile, 'app');
end;
$$;

do $$
declare f text;
begin
  foreach f in array array[
    'invite_to_project(uuid, text, public.project_role)', 'my_collaborators()',
    'add_collaborator(uuid, uuid, public.project_role)', 'accept_invite(text)',
    'resend_invite(uuid)', 'revoke_project_invite(uuid)',
    'remove_project_member(uuid, uuid)', 'leave_project(uuid)', 'remove_org_member(uuid, uuid)',
    'can_manage_project_team(uuid)'
  ] loop
    execute format('revoke execute on function public.%s from anon, public', f);
    execute format('grant execute on function public.%s to authenticated', f);
  end loop;
end $$;
grant execute on function public.describe_invite(text) to anon, authenticated;
revoke execute on function public.enqueue_project_invite_email() from anon, authenticated, public;

-- ── Régression des fondations : le support LIC voit qu'une tape existe ───────
-- (jamais son contenu : la policy du stockage ne lui ouvre pas le fichier).
drop policy if exists self_tapes_read on public.self_tapes;
create policy self_tapes_read on public.self_tapes
  for select to authenticated
  using (
    public.can_see_project(public.application_project_id(application_id))
    or exists (select 1 from public.applications a where a.id = self_tapes.application_id and a.talent_id = auth.uid())
    or public.is_lic_support()
  );

-- ── Régression des fondations : les gestes de revue restent invisibles du comédien
drop policy if exists events_read on public.events;
create policy events_read on public.events
  for select to authenticated
  using (
    (subject_id = auth.uid() and not public.is_internal_attention(type))
    or (org_id is not null and public.is_org_member(org_id))
    or (project_id is not null and public.can_see_project(project_id))
  );
