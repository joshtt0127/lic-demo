import type { ProjectStatus, RoleTypeDb } from '@/types/database'

/**
 * PF3 · le cycle de vie d'un projet, en mots de production.
 *
 * Draft (titre posé, invisible des talents) → Live (publié, les talents
 * postulent) → Selection (« End submissions » ou deadline : plus de nouvelles
 * candidatures). « Reopen submissions » ramène à Live avec une nouvelle deadline.
 */

export const PROJECT_STATUS_LABEL: Record<ProjectStatus, string> = {
  draft: 'Draft',
  casting: 'Live',
  selection: 'Selection',
  callbacks: 'Selection',
  pre_production: 'Selection',
  /** Tous les rôles ont un acteur confirmé (automatique). */
  cast: 'Completed',
  archived: 'Archived',
}

export const PROJECT_STATUS_TONE: Record<ProjectStatus, 'good' | 'neutral' | 'maybe' | 'gold'> = {
  draft: 'neutral',
  casting: 'good',
  selection: 'maybe',
  callbacks: 'maybe',
  pre_production: 'neutral',
  cast: 'gold',
  archived: 'neutral',
}

export type Visibility = 'public' | 'private_link' | 'invite_only'

/** Open (default) · Unlisted · Closed. */
export const VISIBILITY_OPTIONS: { value: Visibility; label: string; hint: string }[] = [
  { value: 'public', label: 'Open', hint: 'Listed and shareable. Any talent can apply.' },
  { value: 'private_link', label: 'Unlisted', hint: 'Not listed. Anyone with the link can apply.' },
  { value: 'invite_only', label: 'Closed', hint: 'Only talents you invite can see it and apply.' },
]

export const VISIBILITY_LABEL: Record<Visibility, string> = {
  public: 'Open',
  private_link: 'Unlisted',
  invite_only: 'Closed',
}

/** Lead · Supporting · Day Player (« small » en base). Contestant reste lisible. */
export const ROLE_TYPE_OPTIONS: { value: RoleTypeDb; label: string }[] = [
  { value: 'lead', label: 'Lead' },
  { value: 'supporting', label: 'Supporting' },
  { value: 'small', label: 'Day Player' },
]

export const ROLE_TYPE_LABEL: Record<RoleTypeDb, string> = {
  lead: 'Lead',
  supporting: 'Supporting',
  small: 'Day Player',
  contestant: 'Contestant',
}

export const SETUP_STEPS = ['The project', 'Roles', 'Review & publish'] as const

/** Où « Continue setup » rouvre le formulaire. */
export function setupUrl(projectId: string, step: number | null | undefined): string {
  const safe = step && step >= 1 && step <= 3 ? step : 1
  return `/studio/projects/${projectId}/setup?step=${safe}`
}

/** Ce qu'un rôle doit porter avant de passer Live (même règle que `publish_missing`). */
export function roleMissing(role: { name: string | null; description: string | null; selftape_instructions: string | null }): string[] {
  const missing: string[] = []
  if (!role.name?.trim()) missing.push('a name')
  if (!role.description?.trim()) missing.push('a description')
  if (!role.selftape_instructions?.trim()) missing.push('audition instructions')
  return missing
}
