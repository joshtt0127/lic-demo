import type { CastingWithProject } from '@/data/repositories/castings'
import type { CandidateViewRow } from '@/types/database'
import { candidateStatus } from '@/lib/format'
import { setupUrl } from '@/features/projects/lifecycle'

/**
 * Le modèle du Command Center et de My Projects (PF7). Une seule définition des
 * counters pour toute l'app (CHG‑4) :
 *   · New = candidatures au statut New ;
 *   · To review = candidatures sans décision (New + In review) ;
 *   · Shortlisted, Callback = ces statuts.
 */

export type ProjectSummary = {
  casting: CastingWithProject
  projectId: string
  orgName: string | null
  status: string
  submissions: number
  newCount: number
  toReview: number
  shortlisted: number
  callbacks: number
  /** Une décision attend : shortlisted ou callback. */
  waiting: number
  /** Auditions encore ouvertes où l'équipe a dit Yes et No : à trancher ensemble. */
  disagreements: { applicationId: string; name: string }[]
}

export function summarize(casting: CastingWithProject, candidates: CandidateViewRow[]): ProjectSummary {
  const roleIds = new Set(casting.roles.map((role) => role.id))
  const own = candidates.filter((candidate) => roleIds.has(candidate.role_id))
  const status = (value: CandidateViewRow) => candidateStatus(value.status)
  const shortlisted = own.filter((candidate) => status(candidate) === 'shortlisted').length
  const callbacks = own.filter((candidate) => status(candidate) === 'callback').length
  return {
    casting,
    projectId: casting.project_id,
    orgName: casting.project?.organizations?.name ?? null,
    status: casting.project?.status ?? 'draft',
    submissions: own.length,
    newCount: own.filter((candidate) => status(candidate) === 'submitted').length,
    toReview: own.filter((candidate) => ['submitted', 'under_review'].includes(status(candidate) ?? '')).length,
    shortlisted,
    callbacks,
    waiting: shortlisted + callbacks,
    disagreements: own
      .filter((candidate) => candidate.good_count > 0 && candidate.no_count > 0)
      .filter((candidate) => ['submitted', 'under_review', 'shortlisted', 'callback'].includes(status(candidate) ?? ''))
      .map((candidate) => ({ applicationId: candidate.application_id, name: candidate.name })),
  }
}

export const roomUrl = (summary: ProjectSummary, status?: string) =>
  `/studio/casting/${summary.casting.id}/review${status ? `?status=${status}` : ''}`

export type SortKey = 'urgency' | 'deadline' | 'tapes' | 'organization'

const deadlineOf = (summary: ProjectSummary) =>
  summary.casting.deadline_at ? new Date(summary.casting.deadline_at).getTime() : Number.POSITIVE_INFINITY

/** Urgency (défaut) : deadline la plus proche, combinée aux tapes à revoir et aux décisions en attente. */
function urgency(summary: ProjectSummary): number {
  const days = Math.max(0, (deadlineOf(summary) - Date.now()) / 86_400_000)
  const pressure = summary.toReview + summary.waiting * 2
  return (Number.isFinite(days) ? Math.max(0, 30 - days) : 0) + pressure
}

export function sortProjects(list: ProjectSummary[], key: SortKey, pinned: Set<string>): ProjectSummary[] {
  const by: Record<SortKey, (a: ProjectSummary, b: ProjectSummary) => number> = {
    urgency: (a, b) => urgency(b) - urgency(a),
    deadline: (a, b) => deadlineOf(a) - deadlineOf(b),
    tapes: (a, b) => b.toReview - a.toReview,
    organization: (a, b) => (a.orgName ?? '').localeCompare(b.orgName ?? ''),
  }
  return [...list].sort((a, b) => Number(pinned.has(b.projectId)) - Number(pinned.has(a.projectId)) || by[key](a, b))
}

export type NextAction = { label: string; href: string; kind: 'review' | 'calls' | 'invite' | 'publish' | 'new' }

/**
 * « Review tapes » (CHG‑1) : on compte les castings avec des tapes à revoir,
 * pas les projets ouverts. 2 ou plus → My Projects trié par tapes ; 1 → sa
 * Casting Room ; 0 → la première action utile.
 */
export function reviewTapesAction(list: ProjectSummary[]): NextAction {
  const withTapes = list.filter((summary) => summary.toReview > 0)
  if (withTapes.length >= 2) return { label: 'Review tapes', href: '/studio/projects?sort=tapes', kind: 'review' }
  if (withTapes.length === 1) return { label: 'Review tapes', href: roomUrl(withTapes[0]), kind: 'review' }
  const waiting = list.find((summary) => summary.waiting > 0)
  if (waiting) return { label: 'Make your calls', href: roomUrl(waiting, waiting.shortlisted > 0 ? 'shortlisted' : 'callback'), kind: 'calls' }
  const quiet = list.find((summary) => summary.status === 'casting' && summary.submissions === 0)
  if (quiet) return { label: 'Invite talents', href: `${roomUrl(quiet)}?invite=1`, kind: 'invite' }
  const draft = list.find((summary) => summary.status === 'draft')
  if (draft) {
    return { label: 'Publish your project', href: setupUrl(draft.projectId, draft.casting.project?.setup_step ?? 3), kind: 'publish' }
  }
  return { label: 'New project', href: '/studio/projects/new', kind: 'new' }
}

export type AttentionLine = { id: string; title: string; project: string; orgName: string | null; href: string; tone: 'red' | 'gold' | 'blue' | 'grey' }

/** « Needs your attention » : chaque ligne ouvre la Casting Room filtrée sur l'action. */
export function attentionLines(list: ProjectSummary[]): AttentionLine[] {
  const lines: AttentionLine[] = []
  for (const summary of list) {
    const project = summary.casting.project?.title ?? summary.casting.title
    const base = { project, orgName: summary.orgName }
    if (summary.newCount > 0) {
      lines.push({ ...base, id: `new-${summary.projectId}`, title: `${summary.newCount} new tape${summary.newCount > 1 ? 's' : ''}`, href: roomUrl(summary, 'submitted'), tone: 'red' })
    }
    if (summary.shortlisted > 0) {
      lines.push({ ...base, id: `short-${summary.projectId}`, title: `${summary.shortlisted} shortlisted waiting for a call`, href: roomUrl(summary, 'shortlisted'), tone: 'gold' })
    }
    if (summary.callbacks > 0) {
      lines.push({ ...base, id: `cb-${summary.projectId}`, title: `${summary.callbacks} callback${summary.callbacks > 1 ? 's' : ''} waiting`, href: roomUrl(summary, 'callback'), tone: 'blue' })
    }
    // Un désaccord d'équipe ouvre le player sur cette audition (PF7 #6).
    // CHG‑8 : le désaccord remonte chez celui qui tranche, le Decider.
    for (const disagreement of summary.casting.iDecide === false ? [] : summary.disagreements.slice(0, 2)) {
      lines.push({
        ...base,
        id: `split-${disagreement.applicationId}`,
        title: `Team disagrees on ${disagreement.name}`,
        href: `/studio/casting/${summary.casting.id}/review?watch=${disagreement.applicationId}`,
        tone: 'gold',
      })
    }
    if (summary.status === 'draft') {
      lines.push({ ...base, id: `draft-${summary.projectId}`, title: 'Draft: publish your project', href: setupUrl(summary.projectId, summary.casting.project?.setup_step ?? 1), tone: 'grey' })
    }
  }
  return lines
}

// ── Tri et épingles : mémorisés entre les sessions ───────────────────────────

// Par compte : deux personnes sur le même navigateur ne partagent ni tri ni épingles.
const prefsKey = (profileId: string | undefined) => `lic:projects:prefs:${profileId ?? 'anonymous'}`

export function readPrefs(profileId: string | undefined): { sort: SortKey; pinned: string[] } {
  try {
    const raw = JSON.parse(localStorage.getItem(prefsKey(profileId)) ?? '{}') as { sort?: SortKey; pinned?: string[] }
    return { sort: raw.sort ?? 'urgency', pinned: Array.isArray(raw.pinned) ? raw.pinned : [] }
  } catch {
    return { sort: 'urgency', pinned: [] }
  }
}

export function writePrefs(profileId: string | undefined, prefs: { sort: SortKey; pinned: string[] }): void {
  localStorage.setItem(prefsKey(profileId), JSON.stringify(prefs))
}

export const SORT_LABEL: Record<SortKey, string> = {
  urgency: 'Urgency',
  deadline: 'Deadline',
  tapes: 'Tapes to review',
  organization: 'Organization',
}
