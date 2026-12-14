/**
 * Let It Cast — access control, in one place.
 *
 * Two levels:
 *  1. **Surface** — a profile's `account_type` decides whether it belongs in the
 *     Talent space or in Production (Studio). Used by the route guards.
 *  2. **Capability** — inside an organization, what a member is allowed to do.
 *     Mirrors the RLS policies in `supabase/migrations/*_rls.sql`; the database
 *     stays the source of truth, this is the UI's copy so it can hide what would
 *     be refused anyway.
 *
 * Rule: no `if (user.type === …)` scattered across components — everything goes
 * through `canAccessSurface()` / `can()`.
 */

import type { AccountType, OrgRole, ProfileRow } from '@/types/database'

export type Surface = 'talent' | 'studio'

/** Where each account type lives once onboarded. */
export const SURFACE_HOME: Record<AccountType, string> = {
  talent: '/talent',
  production: '/studio',
}

export const SURFACE_OF: Record<AccountType, Surface> = {
  talent: 'talent',
  production: 'studio',
}

export function isOnboarded(profile: ProfileRow | null | undefined): boolean {
  return Boolean(profile?.account_type && profile.onboarding_completed_at)
}

/**
 * The route a signed-in user should land on:
 * no account type → the "How are you using Let It Cast?" step,
 * onboarding unfinished → back into the wizard, otherwise their home surface.
 */
export function homeRouteFor(profile: ProfileRow | null | undefined): string {
  if (!profile?.account_type) return '/onboarding'
  if (!profile.onboarding_completed_at) return '/onboarding'
  return SURFACE_HOME[profile.account_type]
}

export function canAccessSurface(
  profile: ProfileRow | null | undefined,
  surface: Surface,
): boolean {
  if (!profile?.account_type) return false
  return SURFACE_OF[profile.account_type] === surface
}

// ── Organization capabilities ────────────────────────────────────────────────

export type Capability =
  | 'org:manage'
  | 'org:transfer'
  | 'org:invite'
  | 'project:create'
  | 'project:edit'
  | 'project:delete'
  | 'casting:create'
  | 'casting:publish'
  | 'casting:delete'
  | 'role:manage'
  | 'candidate:review'
  | 'candidate:decide'
  | 'candidate:note'
  | 'message:send'
  /** The Wall : poser, remplacer, retirer un comédien, arranger les cartes. */
  | 'wall:select'
  /** The Wall : exporter, imprimer (les auditions sont confidentielles). */
  | 'wall:export'

/**
 * Ce qu'un owner peut faire. Un admin en hérite **sauf `org:transfer`** :
 * administrer une organisation n'est pas la posséder.
 */
const OWNER: Capability[] = [
  'org:manage',
  'org:transfer',
  'org:invite',
  'project:create',
  'project:edit',
  'project:delete',
  'casting:create',
  'casting:publish',
  'casting:delete',
  'role:manage',
  'candidate:review',
  'candidate:decide',
  'candidate:note',
  'message:send',
  'wall:select',
  'wall:export',
]

const ADMIN: Capability[] = OWNER.filter((capability) => capability !== 'org:transfer')

/** Everything an org role may do. Keep aligned with the RLS policies. */
export const CAPABILITIES: Record<OrgRole, Capability[]> = {
  owner: OWNER,
  admin: ADMIN,
  // Converti en `admin` par la migration ; conservé pour les lignes historiques.
  casting_director: ADMIN,
  // Three org levels only (Production Spec). A Member creates projects and
  // becomes their Project Admin + Decider; what they may do on someone else's
  // project is their project role (see « Project capabilities » below).
  member: ['project:create', 'casting:create', 'candidate:review', 'candidate:note', 'message:send', 'wall:select', 'wall:export'],
  // Retired org level, read as Member.
  viewer: ['project:create', 'casting:create', 'candidate:review', 'candidate:note', 'message:send', 'wall:select', 'wall:export'],
}

/**
 * Les rôles qu'on peut attribuer depuis l'écran Équipe.
 *
 * `owner` n'en fait pas partie : la propriété se transmet explicitement, elle ne
 * se choisit pas dans une liste déroulante. `casting_director` non plus : il
 * n'existe plus que pour les lignes qui le portaient encore.
 */
export const ASSIGNABLE_ORG_ROLES: OrgRole[] = ['admin', 'member']

export function can(role: OrgRole | null | undefined, capability: Capability): boolean {
  if (!role) return false
  return CAPABILITIES[role].includes(capability)
}

/** Human label for an org role (i18n-ready: keys, not sentences). */
export const ORG_ROLE_LABEL: Record<OrgRole, string> = {
  owner: 'Owner',
  admin: 'Admin',
  casting_director: 'Member',
  member: 'Member',
  viewer: 'Member',
}

// ── Project capabilities ─────────────────────────────────────────────────────
//
// Mirrors `can_see_project`, `can_edit_project`, `can_rate_project`,
// `can_decide` in the database (migration 20261214100000). The database is the
// source of truth; this is the UI's copy so it hides what would be refused.

export type ProjectRole = 'decider' | 'reviewer' | 'viewer'
export type TeamMode = 'solo' | 'team' | 'large_team'
export type Decision = 'shortlisted' | 'passed' | 'callback' | 'cast'
export type PermissionsMatrix = Record<'decider' | 'reviewer', Record<Decision, boolean>>

export const DECISIONS: Decision[] = ['shortlisted', 'passed', 'callback', 'cast']

export const PROJECT_ROLE_LABEL: Record<ProjectRole, string> = {
  decider: 'Decider',
  reviewer: 'Reviewer',
  viewer: 'Viewer',
}

export const TEAM_MODE_LABEL: Record<TeamMode, string> = {
  solo: 'Solo',
  team: 'Team',
  large_team: 'Large team',
}

/** The default permissions matrix of a team mode (Production Spec). */
export function defaultPermissions(mode: TeamMode): PermissionsMatrix {
  const decider = { shortlisted: true, passed: true, callback: true, cast: true }
  return mode === 'large_team'
    ? { decider, reviewer: { shortlisted: true, passed: true, callback: false, cast: false } }
    : { decider, reviewer: { shortlisted: true, passed: false, callback: false, cast: false } }
}

/** A project's stored matrix over the default of its mode (an empty object = the default). */
export function effectivePermissions(mode: TeamMode, stored: unknown): PermissionsMatrix {
  const base = defaultPermissions(mode)
  const over = (stored && typeof stored === 'object' ? stored : {}) as Partial<
    Record<'decider' | 'reviewer', Partial<Record<Decision, boolean>>>
  >
  return {
    decider: { ...base.decider, ...over.decider },
    reviewer: { ...base.reviewer, ...over.reviewer },
  }
}

/** What the signed-in person is on one project. */
export type ProjectAccess = {
  /** Decider, Reviewer or Viewer on this project; null when only an org Owner / Admin. */
  role: ProjectRole | null
  /** Manages the project team (named, or Owner / Admin of the org). */
  isAdmin: boolean
  mode: TeamMode
  permissions: PermissionsMatrix
}

export function canSeeProject(access: ProjectAccess | null | undefined): boolean {
  return Boolean(access && (access.role || access.isAdmin))
}

/** Publish, edit, add roles, end or reopen submissions. */
export function canEditProject(access: ProjectAccess | null | undefined): boolean {
  return Boolean(access && (access.isAdmin || access.role === 'decider'))
}

/** Rate No · Maybe · Yes, label, assign. */
export function canRate(access: ProjectAccess | null | undefined): boolean {
  return access?.role === 'decider' || access?.role === 'reviewer'
}

/** The Wall: simulate and share scenarios (everyone on the team except Viewers). */
export function canSimulate(access: ProjectAccess | null | undefined): boolean {
  return Boolean(access && (access.isAdmin || access.role === 'decider' || access.role === 'reviewer'))
}

/** May make this decision (the button is hidden otherwise). */
export function canDecide(access: ProjectAccess | null | undefined, decision: Decision): boolean {
  if (!access?.role || access.role === 'viewer') return false
  return access.permissions[access.role][decision]
}

/** Shortlist, Pass, Callback, Cast offered to this person at all (the « Make the call » block). */
export function canDecideAny(access: ProjectAccess | null | undefined): boolean {
  return DECISIONS.some((decision) => canDecide(access, decision))
}

/** Solo hides ratings, « By », « Assigned to », team initials and « Right for the role? ». */
export function isSolo(access: ProjectAccess | null | undefined): boolean {
  return access?.mode === 'solo'
}

/** The decision a status stands for (the matrix is written in decisions). */
export function decisionOf(status: string): Decision | null {
  if (status === 'shortlisted') return 'shortlisted'
  if (status === 'not_selected') return 'passed'
  if (status === 'callback') return 'callback'
  if (status === 'cast') return 'cast'
  return null
}

/** Full name of a profile, with a sensible fallback. */
export function displayName(profile: ProfileRow | null | undefined): string {
  if (!profile) return ''
  const name = [profile.first_name, profile.last_name].filter(Boolean).join(' ').trim()
  return name || 'Your profile'
}
