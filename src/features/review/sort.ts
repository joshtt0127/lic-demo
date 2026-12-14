import type {
  ApplicationStatus,
  AttentionBand,
  CandidateViewRow,
  IntelligenceFeedRow,
} from '@/types/database'
import { APPLICATION_STATUS_LABEL } from '@/lib/format'

/**
 * The Casting Room — l'ordre de la liste (Production Spec, S‑14).
 *
 * Un seul sélecteur, quatre ordres :
 *   ✨ Intelligence Feed — les talents que la mémoire de l'équipe connaît ;
 *   ✨ Discovery — ceux qu'elle n'a jamais notés ;
 *   Submission Date, Actor Name — toutes les auditions, sans intelligence.
 * Une audition est dans Intelligence Feed ou dans Discovery, jamais les deux,
 * jamais aucune : à elles deux, elles couvrent toute la liste.
 */

export type SortMode = 'intelligence' | 'discovery' | 'date' | 'name'
export type SortDir = 'asc' | 'desc'

/** Une audition de la file : la candidature + sa place dans le feed (s'il la connaît). */
export type QueueItem = CandidateViewRow & { feed: IntelligenceFeedRow | null }

export type QueueSection = {
  key: string
  title: string | null
  description: string | null
  band: AttentionBand | null
  items: QueueItem[]
}

export const DECIDED: ApplicationStatus[] = ['shortlisted', 'callback', 'offer', 'cast', 'not_selected']

export function isDecided(status: ApplicationStatus) {
  return DECIDED.includes(status)
}

/** Ordre par défaut de chaque mode : le plus utile d'abord. */
export const DEFAULT_DIR: Record<SortMode, SortDir> = {
  intelligence: 'asc',
  discovery: 'asc',
  date: 'desc',
  name: 'asc',
}

export const SORT_MODES: SortMode[] = ['intelligence', 'discovery', 'date', 'name']

/** Read from a URL: an unknown or retired value (« role ») falls back to the feed. */
export function parseSortMode(value: string | null): SortMode {
  return SORT_MODES.includes(value as SortMode) ? (value as SortMode) : 'intelligence'
}

/** Never rated by this team: the Discovery lane. Everything else is in the Intelligence Feed. */
/**
 * Discovery = jamais évalué par l'équipe (CHG‑21). Une audition que le moteur
 * n'a pas encore vue (envoyée à l'instant) et que personne n'a notée en fait
 * partie : elle ne va jamais dans l'Intelligence Feed sans raison.
 */
export function inDiscovery(item: QueueItem): boolean {
  if (item.feed) return item.feed.band === 'discovery'
  return item.good_count + item.maybe_count + item.no_count === 0 && ['submitted', 'viewed', 'under_review'].includes(item.status)
}

const BAND_ORDER: AttentionBand[] = ['priority', 'discovery', 'all']

const time = (value: string | null) => (value ? Date.parse(value) : 0)
const byName = (a: QueueItem, b: QueueItem) => a.name.localeCompare(b.name, undefined, { sensitivity: 'base' })
const byNewest = (a: QueueItem, b: QueueItem) => time(b.submitted_at ?? b.created_at) - time(a.submitted_at ?? a.created_at)

/**
 * CHG‑2 : une candidature incomplète est signalée et filtrable. Elle l'est
 * quand le Discovery Signal la dit partielle ou maigre, ou, sans feed, quand
 * il n'y a pas de self-tape. Rend les vérifications manquées (vide si complète).
 */
export function missingChecks(item: QueueItem): string[] {
  if (item.feed) {
    if (item.feed.readiness !== 'partial' && item.feed.readiness !== 'thin') return []
    const missed = (item.feed.checks ?? []).filter((check) => check.ok === false).map((check) => check.code)
    return missed.length > 0 ? missed : ['self_tape']
  }
  return item.has_self_tape ? [] : ['self_tape']
}

export const isIncomplete = (item: QueueItem) => missingChecks(item).length > 0

export function buildQueue(candidates: CandidateViewRow[], feed: IntelligenceFeedRow[] | undefined): QueueItem[] {
  const byId = new Map((feed ?? []).map((row) => [row.application_id, row]))
  return candidates
    // Un brouillon n'a pas été envoyé : il n'appartient pas à la file.
    .filter((candidate) => candidate.status !== 'draft')
    .map((candidate) => ({ ...candidate, feed: byId.get(candidate.application_id) ?? null }))
}

export function sortQueue(
  items: QueueItem[],
  mode: SortMode,
  dir: SortDir,
  bandLabels: Record<AttentionBand, { title: string; description: string }>,
): QueueSection[] {
  const flip = <T,>(compare: (a: T, b: T) => number) => (dir === DEFAULT_DIR[mode] ? compare : (a: T, b: T) => compare(b, a))

  const byRank = (a: QueueItem, b: QueueItem) => {
    if (a.feed && b.feed) return a.feed.queue_rank - b.feed.queue_rank
    if (a.feed) return -1
    if (b.feed) return 1
    return byNewest(a, b)
  }

  if (mode === 'discovery') {
    const lane = items.filter(inDiscovery).sort(byRank)
    return lane.length
      ? [{ key: 'discovery', band: 'discovery', title: null, description: null, items: lane }]
      : []
  }

  if (mode === 'intelligence') {
    // Le moteur a déjà ordonné chaque bande (queue_rank). Une candidature
    // qu'il ne connaît pas encore (envoyée à l'instant) va en « All », jamais
    // devant une autre sans raison. Discovery a son propre ordre.
    return BAND_ORDER.filter((band) => band !== 'discovery').map((band) => {
      const inBand = items.filter((item) => !inDiscovery(item) && (item.feed?.band ?? 'all') === band)
      inBand.sort(byRank)
      return { key: band, band, title: bandLabels[band].title, description: bandLabels[band].description, items: inBand }
    }).filter((section) => section.items.length > 0)
  }

  const compare = mode === 'name' ? flip(byName) : flip(byNewest)
  return [{ key: mode, band: null, title: null, description: null, items: [...items].sort(compare) }]
}

/**
 * Où en est une audition, pour la personne qui revoit :
 *   unseen   — je ne l'ai pas encore ouverte ;
 *   seen     — je l'ai vue, personne ne l'a encore évaluée ;
 *   waiting  — évaluée (votes, étiquettes ou « under review »), la décision attend ;
 *   decided  — shortlist, callback, offre, casting ou pass.
 * « Vu » est personnel ; « évaluée » et « décidée » sont l'état de l'équipe.
 */
export type ReviewState = 'unseen' | 'seen' | 'waiting' | 'decided'

export function reviewState(item: QueueItem, seen: Set<string>, labelled: Set<string> = new Set()): ReviewState {
  if (isDecided(item.status)) return 'decided'
  if (!seen.has(item.application_id)) return 'unseen'
  const evaluated =
    item.good_count + item.maybe_count + item.no_count > 0 ||
    item.status === 'under_review' ||
    labelled.has(item.application_id)
  return evaluated ? 'waiting' : 'seen'
}

export function progress(items: QueueItem[], seen: Set<string>, labelled: Set<string> = new Set()) {
  const counts = { total: items.length, unseen: 0, seen: 0, waiting: 0, decided: 0 }
  for (const item of items) counts[reviewState(item, seen, labelled)]++
  return counts
}

export type ProgressFilter = 'all' | ReviewState

export function matchesProgress(
  item: QueueItem,
  filter: ProgressFilter,
  seen: Set<string>,
  labelled: Set<string> = new Set(),
) {
  return filter === 'all' || reviewState(item, seen, labelled) === filter
}

/** Export CSV de la sélection : ce que l'équipe voit, rien de plus. */
export function toCsv(
  items: QueueItem[],
  explain: (item: QueueItem) => string,
  labels: (item: QueueItem) => string = () => '',
  contact: (item: QueueItem) => string = () => '',
) {
  const head = ['Name', 'Role', 'Status', 'Submitted', 'City', 'Contact', 'Yes', 'Maybe', 'No', 'Labels', 'Why this audition']
  const esc = (value: string | number | null) => {
    const text = value == null ? '' : String(value)
    return /[",\n;]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
  }
  const rows = items.map((item) => [
    item.name,
    item.role_name,
    APPLICATION_STATUS_LABEL[item.status],
    item.submitted_at ? item.submitted_at.slice(0, 10) : '',
    item.city,
    contact(item),
    item.good_count,
    item.maybe_count,
    item.no_count,
    labels(item),
    explain(item),
  ])
  return [head, ...rows].map((row) => row.map(esc).join(',')).join('\n')
}
