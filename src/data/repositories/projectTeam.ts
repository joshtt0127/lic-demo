import { supabase } from '@/lib/supabase'
import {
  effectivePermissions,
  type ProjectAccess,
  type ProjectRole,
  type TeamMode,
} from '@/lib/access'

/**
 * What the signed-in person is on one project: their project role, whether
 * they manage the team, and the project's team mode and permissions matrix.
 * Read from the same rows the database checks (`project_members`, `projects`,
 * `organization_members`), so the UI hides exactly what would be refused.
 */
export async function getProjectAccess(projectId: string, profileId: string): Promise<ProjectAccess | null> {
  const { data: project, error } = await supabase
    .from('projects')
    .select('id, org_id, team_mode, permissions')
    .eq('id', projectId)
    .maybeSingle()
  if (error) throw error
  if (!project) return null

  const [{ data: member, error: memberError }, { data: orgMember, error: orgError }] = await Promise.all([
    supabase
      .from('project_members')
      .select('project_role, is_project_admin')
      .eq('project_id', projectId)
      .eq('profile_id', profileId)
      .maybeSingle(),
    supabase
      .from('organization_members')
      .select('role, status')
      .eq('org_id', project.org_id)
      .eq('profile_id', profileId)
      .maybeSingle(),
  ])
  if (memberError) throw memberError
  if (orgError) throw orgError

  const orgAdmin = orgMember?.status === 'active' && (orgMember.role === 'owner' || orgMember.role === 'admin')
  const mode = (project.team_mode ?? 'team') as TeamMode
  return {
    role: (member?.project_role as ProjectRole | undefined) ?? null,
    isAdmin: Boolean(member?.is_project_admin) || orgAdmin,
    mode,
    permissions: effectivePermissions(mode, project.permissions),
  }
}
