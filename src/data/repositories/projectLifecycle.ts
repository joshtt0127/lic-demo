import type { PermissionsMatrix } from '@/lib/access'
import { supabase } from '@/lib/supabase'
import type { CastingCallRow, ProjectRoleDb, ProjectRow, RoleRow, TeamModeDb } from '@/types/database'

/**
 * PF3 · créer, publier, dupliquer, ouvrir et clore un projet.
 *
 * Un casting par projet : l'annonce porte lieu, deadline, cachet, visibilité
 * et consignes. Les règles (qui publie, ce qu'il faut avant) sont en base ;
 * ici on ne fait que les appeler.
 */

export type ProjectSetup = {
  project: ProjectRow
  casting: CastingCallRow | null
  roles: RoleRow[]
}

export async function getProjectSetup(projectId: string): Promise<ProjectSetup | null> {
  const { data: project, error } = await supabase.from('projects').select('*').eq('id', projectId).maybeSingle()
  if (error) throw error
  if (!project) return null
  const { data: castings, error: castingError } = await supabase
    .from('casting_calls')
    .select('*')
    .eq('project_id', projectId)
    .order('created_at', { ascending: true })
    .limit(1)
  if (castingError) throw castingError
  const casting = castings?.[0] ?? null
  if (!casting) return { project, casting: null, roles: [] }
  const { data: roles, error: rolesError } = await supabase
    .from('roles')
    .select('*')
    .eq('casting_call_id', casting.id)
    .order('sort_order', { ascending: true })
    .order('created_at', { ascending: true })
  if (rolesError) throw rolesError
  return { project, casting, roles: roles ?? [] }
}

/** Ce que la table projects porte en plus du formulaire historique. */
export async function saveProjectSettings(
  projectId: string,
  settings: { teamMode?: TeamModeDb; setupStep?: number | null },
): Promise<void> {
  const { error } = await supabase
    .from('projects')
    .update({
      ...(settings.teamMode ? { team_mode: settings.teamMode } : {}),
      ...(settings.setupStep !== undefined ? { setup_step: settings.setupStep } : {}),
    })
    .eq('id', projectId)
  if (error) throw error
}

/**
 * La matrice de permissions du projet (CHG‑8) : chaque case se change par un
 * Decider ou un Project Admin (RLS projects_update = can_edit_project).
 */
export async function savePermissions(projectId: string, permissions: PermissionsMatrix): Promise<void> {
  const { error } = await supabase.from('projects').update({ permissions }).eq('id', projectId)
  if (error) throw error
}

/** « Add teammates » (Team, Large team) : un rôle de projet chacun. */
export async function addTeammates(
  projectId: string,
  teammates: { profileId: string; projectRole: ProjectRoleDb }[],
): Promise<void> {
  if (teammates.length === 0) return
  const { error } = await supabase.from('project_members').upsert(
    teammates.map((teammate) => ({
      project_id: projectId,
      profile_id: teammate.profileId,
      role: 'member' as const,
      project_role: teammate.projectRole,
    })),
    { onConflict: 'project_id,profile_id' },
  )
  if (error) throw error
}

/** « Continue setup » rouvre cette étape. */
export async function setSetupStep(projectId: string, step: number | null): Promise<void> {
  const { error } = await supabase.from('projects').update({ setup_step: step }).eq('id', projectId)
  if (error) throw error
}

/** Ce qui manque avant « Publish », en mots ; vide = prêt. */
export async function publishMissing(projectId: string, roleIds: string[]): Promise<string[]> {
  const { data, error } = await supabase.rpc('publish_missing', { p_project: projectId, p_roles: roleIds })
  if (error) throw error
  return (data as string[] | null) ?? []
}

export async function publishProject(projectId: string, roleIds: string[]): Promise<void> {
  const { error } = await supabase.rpc('publish_project', { p_project: projectId, p_roles: roleIds })
  if (error) throw error
}

export async function publishRole(roleId: string): Promise<void> {
  const { error } = await supabase.rpc('publish_role', { p_role: roleId })
  if (error) throw error
}

export async function endSubmissions(projectId: string): Promise<void> {
  const { error } = await supabase.rpc('end_submissions', { p_project: projectId })
  if (error) throw error
}

export async function reopenSubmissions(projectId: string, deadline: string): Promise<void> {
  const { error } = await supabase.rpc('reopen_submissions', { p_project: projectId, p_deadline: deadline })
  if (error) throw error
}

export async function duplicateProject(
  sourceId: string,
  title: string,
  options: { poster: boolean; brief: boolean; roles: boolean },
): Promise<string> {
  const { data, error } = await supabase.rpc('duplicate_project', {
    p_source: sourceId,
    p_title: title,
    p_with_poster: options.poster,
    p_with_brief: options.brief,
    p_with_roles: options.roles,
  })
  if (error) throw error
  return data as string
}
