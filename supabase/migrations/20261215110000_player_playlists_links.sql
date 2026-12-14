-- CHG‑16 : playlists d'auditions par projet, et liens publics du talent.

-- ── Liens du talent (fiche dans le player) ──────────────────────────────────
alter table public.talent_profiles
  add column if not exists imdb_url text,
  add column if not exists resume_url text,
  add column if not exists reel_url text,
  add column if not exists instagram_url text,
  add column if not exists tiktok_url text;

-- ── Playlists ───────────────────────────────────────────────────────────────
-- Une sélection nommée d'auditions, partagée par tous les membres et Guests du
-- projet. Jamais visible du talent, jamais de lien sans compte.
create table public.review_playlists (
  id          uuid primary key default gen_random_uuid(),
  project_id  uuid not null references public.projects (id) on delete cascade,
  name        text not null check (length(btrim(name)) between 1 and 60),
  created_by  uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  created_at  timestamptz not null default now()
);
create unique index review_playlists_name on public.review_playlists (project_id, lower(btrim(name)));

create table public.review_playlist_items (
  playlist_id     uuid not null references public.review_playlists (id) on delete cascade,
  application_id  uuid not null references public.applications (id) on delete cascade,
  added_by        uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  added_at        timestamptz not null default now(),
  primary key (playlist_id, application_id)
);
create index review_playlist_items_application on public.review_playlist_items (application_id);

alter table public.review_playlists enable row level security;
alter table public.review_playlist_items enable row level security;

create policy review_playlists_read on public.review_playlists
  for select to authenticated using (public.can_see_project(project_id));
create policy review_playlists_insert on public.review_playlists
  for insert to authenticated with check (created_by = auth.uid() and public.can_see_project(project_id));
create policy review_playlists_rename on public.review_playlists
  for update to authenticated
  using (created_by = auth.uid() or public.is_project_admin(project_id))
  with check (public.can_see_project(project_id));
create policy review_playlists_delete on public.review_playlists
  for delete to authenticated using (created_by = auth.uid() or public.is_project_admin(project_id));

-- L'audition doit appartenir au projet de la playlist.
create or replace function public.playlist_item_allowed(p_playlist uuid, p_application uuid)
returns boolean
language sql stable security definer set search_path = public
as $$
  select exists (
    select 1
    from public.review_playlists pl
    join public.applications a on a.id = p_application
    join public.roles r on r.id = a.role_id
    join public.casting_calls c on c.id = r.casting_call_id
    where pl.id = p_playlist and c.project_id = pl.project_id and public.can_see_project(pl.project_id)
  )
$$;
revoke execute on function public.playlist_item_allowed(uuid, uuid) from anon;

create policy review_playlist_items_read on public.review_playlist_items
  for select to authenticated using (
    exists (select 1 from public.review_playlists pl where pl.id = playlist_id and public.can_see_project(pl.project_id))
  );
create policy review_playlist_items_insert on public.review_playlist_items
  for insert to authenticated with check (added_by = auth.uid() and public.playlist_item_allowed(playlist_id, application_id));
create policy review_playlist_items_delete on public.review_playlist_items
  for delete to authenticated using (
    exists (select 1 from public.review_playlists pl where pl.id = playlist_id and public.can_see_project(pl.project_id))
  );

grant select, insert, update, delete on public.review_playlists to authenticated;
grant select, insert, delete on public.review_playlist_items to authenticated;
