import { CHECK_LABEL } from '@/features/intelligence/reasons'
import { MessageCircle } from 'lucide-react'
import { Tag } from '@/components/ui'
import { APPLICATION_STATUS_LABEL, APPLICATION_STATUS_TONE } from '@/lib/format'
import { cn } from '@/lib/cn'
import type { ApplicationStatus, ReviewVote } from '@/types/database'

/** One teammate's rating, as initials in the rating colour (grey when not rated). */
export type TeamRating = { profileId: string; name: string; initials: string; vote: ReviewVote | null }

const CHIP: Record<ReviewVote, string> = {
  no: 'bg-signal-no text-white',
  maybe: 'bg-signal-maybe text-ink',
  good: 'bg-signal-good text-white',
}
const WORD: Record<ReviewVote, string> = { no: 'No', maybe: 'Maybe', good: 'Yes' }

/** The real status, then « Not viewed yet » or « N views » (team total, never who). */
export function StatusViews({ status, views }: { status: ApplicationStatus; views: number }) {
  return (
    <span className="inline-flex items-center gap-2">
      <Tag tone={APPLICATION_STATUS_TONE[status]}>{APPLICATION_STATUS_LABEL[status]}</Tag>
      <span className="text-[11.5px] text-muted">{views === 0 ? 'Not viewed yet' : `${views} view${views > 1 ? 's' : ''}`}</span>
    </span>
  )
}

/**
 * Team rating initials; no counter, full name on hover. Hidden in Solo by the caller.
 * `ratedOnly` (List, Grid, Board) : seulement ceux qui ont noté, rien si personne.
 * Le player, lui, montre aussi les gris (qui n'a pas encore d'avis).
 */
export function TeamInitials({ ratings: all, ratedOnly = false }: { ratings: TeamRating[]; ratedOnly?: boolean }) {
  const ratings = ratedOnly ? all.filter((rating) => rating.vote !== null) : all
  if (ratings.length === 0) return null
  return (
    <ul className="flex flex-wrap items-center gap-1" aria-label="Team ratings">
      {ratings.map((rating) => (
        <li
          key={rating.profileId}
          title={`${rating.name} · ${rating.vote ? WORD[rating.vote] : 'not rated'}`}
          className={cn(
            'flex h-6 min-w-6 items-center justify-center rounded-full px-1 text-[10.5px] font-bold',
            rating.vote ? CHIP[rating.vote] : 'bg-line text-ink/55',
          )}
        >
          {rating.initials}
        </li>
      ))}
    </ul>
  )
}

/** CHG‑2 : « Incomplete », avec les vérifications manquées au survol. */
export function IncompleteBadge({ missing }: { missing: string[] }) {
  if (missing.length === 0) return null
  const detail = missing.map((code) => CHECK_LABEL[code] ?? code).join(' · ')
  return (
    <span
      title={`Missing: ${detail}`}
      aria-label={`Incomplete submission. Missing: ${detail}`}
      className="inline-flex h-6 items-center rounded-full border border-dashed border-signal-maybe px-2 text-[11px] font-semibold text-ink"
    >
      Incomplete
    </span>
  )
}

/** The comment bubble: opens the player on this audition's comments. */
export function CommentBubble({ count, onOpen }: { count: number; onOpen: () => void }) {
  return (
    <button
      type="button"
      onClick={(event) => {
        event.stopPropagation()
        onOpen()
      }}
      aria-label={count ? `${count} comment${count > 1 ? 's' : ''}` : 'Comment'}
      className="inline-flex h-7 items-center gap-1 rounded-full px-1.5 text-[12px] font-semibold text-muted hover:bg-paper hover:text-ink"
    >
      <MessageCircle className="h-3.5 w-3.5" />
      {count > 0 && <span className="tabular-nums">{count}</span>}
    </button>
  )
}
