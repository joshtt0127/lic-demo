import { AddToPlaylist } from '@/features/review/playlists'
import { useRef } from 'react'
import { Check, Film, Play, Sparkles } from 'lucide-react'
import { Avatar } from '@/components/ui'
import { relativeTime } from '@/lib/format'
import { cn } from '@/lib/cn'
import type { ReviewLabelRow } from '@/types/database'
import { CommentBubble, StatusViews, TeamInitials, type TeamRating } from './AuditionMeta'
import { LabelChips } from './LabelPicker'
import { isDecided, type QueueItem } from './sort'
import type { QueueTape } from './queries'

export function formatSeconds(seconds: number | null | undefined) {
  if (!seconds || !Number.isFinite(seconds)) return null
  const total = Math.round(seconds)
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}

/**
 * The Casting Room, Grid view: the same data as a List row, as a card
 * (Production Spec, S‑14). No status control.
 */
export function ReviewCard({
  item,
  tape,
  selected,
  selectable,
  labels,
  ratings,
  assignee,
  views,
  comments,
  active = false,
  onToggle,
  onOpen,
  onComments,
}: {
  item: QueueItem
  tape: QueueTape | undefined
  selected: boolean
  selectable: boolean
  /** Null in Solo. */
  ratings: TeamRating[] | null
  views: number
  comments: number
  onComments: () => void
  /** Étiquettes d'équipe posées sur cette audition. */
  labels: ReviewLabelRow[]
  /** La personne de l'équipe à qui l'audition est confiée. */
  assignee: { name: string; avatar: string | undefined; isMe: boolean } | null
  /** La position de revue en cours (gardée en passant de List à Grid). */
  active?: boolean
  onToggle: () => void
  onOpen: () => void
}) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const decided = isDecided(item.status)
  const firstTime = (item.feed?.reasons ?? []).some((reason) => reason.code === 'new_to_you')
  const age =
    item.playing_age_min != null && item.playing_age_max != null
      ? `${item.playing_age_min}–${item.playing_age_max}`
      : null

  // Survol : un aperçu muet, comme dans un banc de montage. Rien ne part en son.
  const preview = (play: boolean) => {
    const video = videoRef.current
    if (!video) return
    if (play) {
      video.muted = true
      void video.play().catch(() => {})
    } else {
      video.pause()
    }
  }

  return (
    <article
      id={`audition-${item.application_id}`}
      className={cn(
        'group/card relative flex scroll-mt-28 flex-col rounded-card border bg-card shadow-card transition-all',
        selected ? 'border-ink ring-2 ring-ink' : active ? 'border-ink/40 ring-2 ring-ink/15' : 'border-line hover:shadow-card-hover',
        decided && !selected && 'opacity-80',
      )}
    >
      <button
        type="button"
        onClick={onOpen}
        onMouseEnter={() => preview(true)}
        onMouseLeave={() => preview(false)}
        aria-label={`Watch ${item.name}’s audition`}
        className="relative block aspect-video w-full overflow-hidden rounded-t-card bg-ink"
      >
        {tape ? (
          <video
            ref={videoRef}
            src={`${tape.url}#t=0.5`}
            muted
            playsInline
            preload="metadata"
            tabIndex={-1}
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 h-full w-full object-cover"
          />
        ) : (
          <span className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-white/70">
            <Avatar src={item.avatar_url ?? undefined} name={item.name} size="lg" />
            {/* Une tape existe mais son lien est en route : on ne dit pas « pas de tape ». */}
            {item.has_self_tape ? (
              <span className="h-1 w-16 animate-pulse rounded-full bg-white/25" aria-label="Loading the self-tape" />
            ) : (
              <span className="text-[12px]">No self-tape yet</span>
            )}
          </span>
        )}
        <span className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-black/20" />
        {tape && (
          <span className="absolute left-1/2 top-1/2 flex h-12 w-12 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-white/95 text-ink opacity-0 shadow-lg transition-opacity group-hover/card:opacity-100">
            <Play className="h-5 w-5 translate-x-px fill-current" />
          </span>
        )}
        {formatSeconds(tape?.durationSeconds) && (
          <span className="absolute bottom-2 right-2 rounded-full bg-black/55 px-2 py-0.5 font-mono text-[11px] text-white">
            {formatSeconds(tape?.durationSeconds)}
          </span>
        )}
        {firstTime && (
          <span className="absolute bottom-2 left-2 inline-flex items-center gap-1 rounded-full bg-gold px-2 py-0.5 text-[11px] font-bold text-ink">
            <Sparkles className="h-3 w-3" />
            First time
          </span>
        )}
      </button>

      {selectable && (
        <label className="absolute left-2 top-2 flex h-7 w-7 cursor-pointer items-center justify-center rounded-full bg-white/95 shadow">
          <input type="checkbox" checked={selected} onChange={onToggle} className="sr-only" aria-label={`Select ${item.name}`} />
          <span
            className={cn(
              'flex h-4 w-4 items-center justify-center rounded border',
              selected ? 'border-ink bg-ink text-white' : 'border-muted/60',
            )}
          >
            {selected && <Check className="h-3 w-3" strokeWidth={3} />}
          </span>
        </label>
      )}

      <div className="flex flex-1 flex-col gap-2.5 p-3.5">
        <button type="button" onClick={onOpen} className="flex items-center gap-2.5 text-left">
          <Avatar src={item.avatar_url ?? undefined} name={item.name} size="sm" />
          <span className="min-w-0">
            <span className="block truncate text-[11.5px] font-semibold uppercase tracking-label text-muted">{item.role_name}</span>
            <span className="block truncate text-[14.5px] font-bold text-ink">{item.name}</span>
            <span className="block truncate text-[12px] text-muted">
              {[item.city, age, item.submitted_at ? relativeTime(item.submitted_at) : null].filter(Boolean).join(' · ')}
            </span>
          </span>
        </button>

        <StatusViews status={item.status} views={views} />

        <div className="flex flex-wrap items-center gap-1.5 text-[11.5px]">
          {ratings && <TeamInitials ratings={ratings} />}
          <CommentBubble count={comments} onOpen={onComments} />
          {!item.has_self_tape && (
            <span className="inline-flex items-center gap-1 text-muted">
              <Film className="h-3 w-3" /> no tape
            </span>
          )}
        </div>

        <LabelChips labels={labels} />

        {assignee && (
          <p className="flex items-center gap-1.5 text-[12px] text-muted">
            <Avatar src={assignee.avatar} name={assignee.name} size="xs" />
            {assignee.isMe ? <strong className="text-ink">Assigned to you</strong> : <>Assigned to {assignee.name}</>}
          </p>
        )}

        <span className="opacity-0 transition-opacity focus-within:opacity-100 group-hover/card:opacity-100">
          <AddToPlaylist projectId={item.project_id} applicationId={item.application_id} compact />
        </span>
        <button
          type="button"
          onClick={onOpen}
          className="mt-auto inline-flex h-8 items-center justify-center gap-1 rounded-full bg-ink px-3 text-[12px] font-semibold text-white transition-colors hover:bg-ink/85"
        >
          <Play className="h-3 w-3 fill-current" /> Watch
        </button>
      </div>
    </article>
  )
}
