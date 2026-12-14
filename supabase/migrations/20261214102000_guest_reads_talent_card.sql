-- A Guest works on a project of an org they do not belong to (Production
-- Spec, « Team castings »). In the player they see the full talent card, and
-- the team export carries the agent's contacts: the talent card is readable by
-- anyone on a project team, as it already is by any active org member.
drop policy if exists talent_profiles_read on public.talent_profiles;
create policy talent_profiles_read on public.talent_profiles
  for select to authenticated
  using (
    profile_id = auth.uid()
    or exists (
      select 1 from public.organization_members m
       where m.profile_id = auth.uid() and m.status = 'active'
    )
    or exists (select 1 from public.project_members pm where pm.profile_id = auth.uid())
    or public.is_lic_support()
  );
