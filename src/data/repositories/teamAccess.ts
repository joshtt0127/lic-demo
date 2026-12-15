import { supabase } from '@/lib/supabase'
import type { ProjectRoleDb } from '@/types/database'

/**
 * PF2 · Invite the team and manage access. Tout passe par des fonctions de la
 * base (`invite_to_project`, `accept_invite`…) : ce sont elles qui appliquent
 * qui peut inviter, ajouter ou retirer qui.
 */

export type ProjectInvite = {
  id: string
  email: string
  project_role: ProjectRoleDb
  expires_at: string
  resent_at: string | null
  created_at: string
}

export type Collaborator = {
  profile_id: string
  name: string
  avatar_url: string | null
  job_title: string | null
  email: string
  projects: number
  last_project: string | null
  orgs: string[]
}

export type InviteResult = { kind: 'added'; profile_id: string } | { kind: 'invited'; invite_id: string; token: string }

export async function inviteToProject(projectId: string, email: string, role: ProjectRoleDb): Promise<InviteResult> {
  const { data, error } = await supabase.rpc('invite_to_project', { p_project: projectId, p_email: email, p_role: role })
  if (error) throw error
  return data as unknown as InviteResult
}

export async function addCollaborator(projectId: string, profileId: string, role: ProjectRoleDb): Promise<void> {
  const { error } = await supabase.rpc('add_collaborator', { p_project: projectId, p_profile: profileId, p_role: role })
  if (error) throw error
}

export async function listProjectInvites(projectId: string): Promise<ProjectInvite[]> {
  const { data, error } = await supabase
    .from('project_invites')
    .select('id, email, project_role, expires_at, resent_at, created_at')
    .eq('project_id', projectId)
    .is('accepted_at', null)
    .order('created_at', { ascending: false })
  if (error) throw error
  return (data ?? []) as ProjectInvite[]
}

export async function listCollaborators(): Promise<Collaborator[]> {
  const { data, error } = await supabase.rpc('my_collaborators')
  if (error) throw error
  return (data ?? []) as Collaborator[]
}

export async function resendInvite(inviteId: string): Promise<void> {
  const { error } = await supabase.rpc('resend_invite', { p_invite: inviteId })
  if (error) throw error
}

export async function revokeProjectInvite(inviteId: string): Promise<void> {
  const { error } = await supabase.rpc('revoke_project_invite', { p_invite: inviteId })
  if (error) throw error
}

export async function removeProjectMember(projectId: string, profileId: string): Promise<void> {
  const { error } = await supabase.rpc('remove_project_member', { p_project: projectId, p_profile: profileId })
  if (error) throw error
}

export async function leaveProject(projectId: string): Promise<void> {
  const { error } = await supabase.rpc('leave_project', { p_project: projectId })
  if (error) throw error
}

export async function removeOrgMember(orgId: string, profileId: string): Promise<void> {
  const { error } = await supabase.rpc('remove_org_member', { p_org: orgId, p_profile: profileId })
  if (error) throw error
}

export async function setProjectRole(projectId: string, profileId: string, role: ProjectRoleDb): Promise<void> {
  const { error } = await supabase
    .from('project_members')
    .update({ project_role: role })
    .eq('project_id', projectId)
    .eq('profile_id', profileId)
  if (error) throw error
}

export type AcceptedInvite = { kind: 'member' | 'guest'; org_id?: string; project_id?: string | null }

export async function acceptInvite(token: string): Promise<AcceptedInvite> {
  const { data, error } = await supabase.rpc('accept_invite', { p_token: token })
  if (error) throw error
  return data as unknown as AcceptedInvite
}

export async function describeInvite(
  token: string,
): Promise<{ email: string; what: string; expired: boolean; used: boolean } | null> {
  const { data, error } = await supabase.rpc('describe_invite', { p_token: token })
  if (error) throw error
  return (data as { email: string; what: string; expired: boolean; used: boolean } | null) ?? null
}

/** S‑07 : un lien expiré prévient la personne qui a invité (une fois par jour au plus). */
export async function requestNewInvite(token: string): Promise<boolean> {
  const { data, error } = await supabase.rpc('request_new_invite', { p_token: token })
  if (error) throw error
  return Boolean(data)
}

/** Le casting (un par projet) d'un projet : là où la project page s'ouvre. */
export async function castingOfProject(projectId: string): Promise<string | null> {
  const { data } = await supabase.from('casting_calls').select('id').eq('project_id', projectId).limit(1).maybeSingle()
  return data?.id ?? null
}

/** Déjà dans une organisation ou sur un projet (invité) : l'onboarding saute l'étape organisation. */
export async function hasSharedAccess(profileId: string): Promise<boolean> {
  const [orgs, projects] = await Promise.all([
    supabase.from('organization_members').select('org_id', { count: 'exact', head: true }).eq('profile_id', profileId),
    supabase.from('project_members').select('project_id', { count: 'exact', head: true }).eq('profile_id', profileId),
  ])
  return (orgs.count ?? 0) > 0 || (projects.count ?? 0) > 0
}
