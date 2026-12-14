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

/** PostgREST puts `in (…)` in the URL: ask by slices of 100 ids. */
async function inChunks<T>(ids: string[], fetch: (slice: string[]) => Promise<T[]>): Promise<T[]> {
  const out: T[] = []
  for (let start = 0; start < ids.length; start += 100) out.push(...(await fetch(ids.slice(start, start + 100))))
  return out
}

export type ProjectTeamMember = {
  profileId: string
  name: string
  initials: string
  avatarUrl: string | null
  role: ProjectRole
  isAdmin: boolean
  /** CHG‑14 : la fonction choisie à l'onboarding (Casting Director, Producer…). */
  jobTitle: string | null
}

function initialsOf(first: string | null | undefined, last: string | null | undefined): string {
  const letters = [first, last].map((part) => part?.trim()?.[0] ?? '').join('')
  return letters.toUpperCase() || '?'
}

/** The people on a project: Deciders, Reviewers, Viewers (Guests included). */
export async function listProjectTeam(projectId: string): Promise<ProjectTeamMember[]> {
  const { data, error } = await supabase
    .from('project_members')
    .select('profile_id, project_role, is_project_admin, created_at, profiles!project_members_profile_id_fkey ( first_name, last_name, avatar_url, production_profiles ( job_title ) )')
    .eq('project_id', projectId)
    .order('created_at', { ascending: true })
  if (error) throw error
  type Row = {
    profile_id: string
    project_role: ProjectRole
    is_project_admin: boolean
    profiles: {
      first_name: string | null
      last_name: string | null
      avatar_url: string | null
      production_profiles: { job_title: string | null } | { job_title: string | null }[] | null
    } | null
  }
  const jobOf = (row: Row) => {
    const pp = row.profiles?.production_profiles
    return (Array.isArray(pp) ? pp[0]?.job_title : pp?.job_title) ?? null
  }
  return ((data ?? []) as unknown as Row[]).map((row) => ({
    profileId: row.profile_id,
    name: [row.profiles?.first_name, row.profiles?.last_name].filter(Boolean).join(' ') || 'Team member',
    initials: initialsOf(row.profiles?.first_name, row.profiles?.last_name),
    avatarUrl: row.profiles?.avatar_url ?? null,
    role: row.project_role,
    isAdmin: row.is_project_admin,
    jobTitle: jobOf(row),
  }))
}

/**
 * How many times the team opened each audition (« Not viewed yet » / « N views »).
 * A team total, never a percentage and never who.
 */
export async function countTeamViews(applicationIds: string[]): Promise<Record<string, number>> {
  if (applicationIds.length === 0) return {}
  const data = await inChunks(applicationIds, async (slice) => {
    const { data: rows, error } = await supabase
      .from('events')
      .select('entity_id')
      .eq('entity_type', 'application')
      .eq('type', 'AUDITION_OPENED')
      .in('entity_id', slice)
    if (error) throw error
    return rows ?? []
  })
  const counts: Record<string, number> = {}
  for (const row of data) {
    const id = row.entity_id as string
    counts[id] = (counts[id] ?? 0) + 1
  }
  return counts
}

/** Every teammate's rating (No · Maybe · Yes) on each audition. */
export async function listTeamRatings(
  applicationIds: string[],
): Promise<Record<string, { reviewerId: string; vote: 'no' | 'maybe' | 'good' }[]>> {
  if (applicationIds.length === 0) return {}
  const data = await inChunks(applicationIds, async (slice) => {
    const { data: rows, error } = await supabase
      .from('candidate_reviews')
      .select('application_id, reviewer_id, vote')
      .in('application_id', slice)
    if (error) throw error
    return rows ?? []
  })
  const byApplication: Record<string, { reviewerId: string; vote: 'no' | 'maybe' | 'good' }[]> = {}
  for (const row of data) {
    ;(byApplication[row.application_id] ??= []).push({ reviewerId: row.reviewer_id, vote: row.vote })
  }
  return byApplication
}

/** Signed team comments on each audition (the comment bubble). */
export async function countComments(applicationIds: string[]): Promise<Record<string, number>> {
  if (applicationIds.length === 0) return {}
  const data = await inChunks(applicationIds, async (slice) => {
    const { data: rows, error } = await supabase.from('candidate_notes').select('application_id').in('application_id', slice)
    if (error) throw error
    return rows ?? []
  })
  const counts: Record<string, number> = {}
  for (const row of data) counts[row.application_id] = (counts[row.application_id] ?? 0) + 1
  return counts
}

/**
 * Contacts for the team's export (Production Spec: « Export list (CSV) » and
 * « Print » for the whole team, contacts included): agency, agent, agent
 * email, as the talent wrote them on their profile (agency included).
 */
export async function listTalentContacts(talentIds: string[]): Promise<Record<string, string>> {
  if (talentIds.length === 0) return {}
  const rows = await inChunks(talentIds, async (slice) => {
    const { data, error } = await supabase
      .from('talent_profiles')
      .select('profile_id, agency_name, agent_name, agent_email, agent_phone')
      .in('profile_id', slice)
    if (error) throw error
    return data ?? []
  })
  const contacts: Record<string, string> = {}
  for (const row of rows) {
    contacts[row.profile_id] = [row.agency_name, row.agent_name, row.agent_email, row.agent_phone].filter(Boolean).join(' · ')
  }
  return contacts
}
