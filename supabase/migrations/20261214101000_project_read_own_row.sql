-- insert … returning reads the new row before the creator's project_members
-- row exists (an AFTER trigger) and before `project_org_id(id)` can see it.
-- So a project is also readable from its own columns: its creator, and the
-- Owner / Admin of its organization. Never re-read `projects` by id here.
drop policy if exists projects_read on public.projects;
create policy projects_read on public.projects
  for select to authenticated
  using (
    created_by = auth.uid()
    or coalesce(public.is_org_admin(org_id), false)
    or public.can_see_project(id)
    or exists (
      select 1 from public.casting_calls c
       where c.project_id = projects.id
         and c.status = 'published'
         and c.visibility in ('public', 'private_link')
    )
    or public.talent_applied_to_project(id)
    or public.is_lic_support()
  );
