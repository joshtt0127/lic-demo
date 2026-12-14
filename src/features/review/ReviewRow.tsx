import { AddToPlaylist } from '@/features/review/playlists'
import { forwardRef, useRef } from 'react'
import { Check, Film, Play, Sparkles } from 'lucide-react'
import { Avatar } from '@/components/ui'
import { relativeTime } from '@/lib/format'
import { cn } from '@/lib/cn'
import type { ReviewLabelRow } from '@/types/database'
import { CommentBubble, StatusViews, TeamInitials, type TeamRating } from './AuditionMeta'
import { LabelChips } from './LabelPicker'
import { formatSeconds } from './ReviewCard'
import { isDecided, type QueueItem } from './sort'
import type { QueueTape } from './queries'

/**
 * The Casting Room, List view (Production Spec, S‑14): thumbnail (duration,
 * « First time »), character + talent name, status + views, team rating
 * initials (hidden in Solo), comment bubble, one button « Watch ».
 * No status control: a status only moves in the player or on the Board.
 */
export const ReviewRow = forwardRef<
  HTMLDivElement,
  {
    item: QueueItem
    tape: QueueTape | undefined
    selected: boolean
    selectable: boolean
    active: boolean
    labels: ReviewLabelRow[]
    /** Null in Solo: ratings and assignment are hidden. */
    ratings: TeamRating[] | null
    assignee: { name: string; avatar: string | undefined; isMe: boolean } | null
    views: number
    comments: number
    onToggle: () => void
    onOpen: () => void
    onComments: () => void
    onFocusRow: () => void
  }
>(function ReviewRow(
  { item, tape, selected, selectable, active, labels, ratings, assignee, views, comments, onToggle, onOpen, onComments, onFocusRow },
  ref,
) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const decided = isDecided(item.status)
  const firstTime = (item.feed?.reasons ?? []).some((reason) => reason.code === 'new_to_you')
  const duration = formatSeconds(tape?.durationSeconds)
  const age =
    item.playing_age_min != null && item.playing_age_max != null ? `${item.playing_age_min}–${item.playing_age_max}` : null

  // Survol : aperçu muet, comme dans un banc de montage.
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
    <div
      ref={ref}
      id={`audition-${item.application_id}`}
      role="row"
      aria-selected={selected}
      tabIndex={active ? 0 : -1}
      onFocus={onFocusRow}
      onClick={onFocusRow}
      className={cn(
        'group/row relative scroll-mt-28 border-b border-line bg-card outline-none transition-colors last:border-b-0',
        selected ? 'bg-ink/[0.035]' : 'hover:bg-paper/70',
        active && 'shadow-[inset_3px_0_0_0_theme(colors.ink)]',
        decided && !selected && 'opacity-80',
      )}
    >
      <div className="flex items-start gap-3 px-3 py-2 sm:items-center sm:gap-4 sm:px-4">
        {/* sélection */}
        {selectable && (
          <label className="flex h-10 w-6 shrink-0 cursor-pointer items-center justify-center sm:h-auto" onClick={(event) => event.stopPropagation()}>
            <input type="checkbox" checked={selected} onChange={onToggle} className="sr-only" aria-label={`Select ${item.name}`} />
            <span
              className={cn(
                'flex h-[18px] w-[18px] items-center justify-center rounded-[5px] border transition-colors',
                selected ? 'border-ink bg-ink text-white' : 'border-muted/50 bg-card group-hover/row:border-ink/40',
              )}
            >
              {selected && <Check className="h-3 w-3" strokeWidth={3} />}
            </span>
          </label>
        )}

        {/* la tape d'abord */}
        <button
          type="button"
          onClick={(event) => {
            event.stopPropagation()
            onOpen()
          }}
          onMouseEnter={() => preview(true)}
          onMouseLeave={() => preview(false)}
          aria-label={`Watch ${item.name}’s audition${duration ? ` (${duration})` : ''}`}
          className="group/thumb relative aspect-video w-[120px] shrink-0 overflow-hidden rounded-[10px] bg-ink sm:w-[144px]"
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
            <span className="absolute inset-0 flex items-center justify-center">
              {item.has_self_tape ? (
                <span className="h-1 w-10 animate-pulse rounded-full bg-white/25" aria-label="Loading the self-tape" />
              ) : (
                <span className="flex flex-col items-center gap-1 text-[10.5px] text-white/60">
                  <Film className="h-4 w-4" /> No self-tape
                </span>
              )}
            </span>
          )}
          <span className="absolute inset-0 bg-gradient-to-t from-black/55 via-transparent to-transparent" />
          {tape && (
            <span className="absolute left-1/2 top-1/2 flex h-9 w-9 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-ink shadow-md transition-transform group-hover/thumb:scale-110">
              <Play className="h-4 w-4 translate-x-px fill-current" />
            </span>
          )}
          {duration && (
            <span className="absolute bottom-1.5 right-1.5 rounded-full bg-black/65 px-1.5 py-px font-mono text-[10.5px] text-white">{duration}</span>
          )}
          {firstTime && (
            <span className="absolute left-1.5 top-1.5 inline-flex items-center gap-0.5 rounded-full bg-gold px-1.5 py-px text-[10px] font-bold text-ink">
              <Sparkles className="h-2.5 w-2.5" /> First time
            </span>
          )}
        </button>

        {/* character + talent, status + views, team */}
        <div className="min-w-0 flex-1">
          <p className="truncate text-[12px] font-semibold uppercase tracking-label text-muted">{item.role_name}</p>
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation()
                onOpen()
              }}
              className="truncate text-left text-[14.5px] font-bold text-ink hover:underline"
            >
              {item.name}
            </button>
            <StatusViews status={item.status} views={views} />
          </div>
          <p className="mt-0.5 truncate text-[12.5px] text-muted">
            {[item.city, age, item.submitted_at ? relativeTime(item.submitted_at) : null].filter(Boolean).join(' · ')}
          </p>
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11.5px]">
            {ratings && <TeamInitials ratings={ratings} />}
            <CommentBubble count={comments} onOpen={onComments} />
            <LabelChips labels={labels} max={2} />
            {assignee && (
              <span className="inline-flex items-center gap-1 text-muted">
                <Avatar src={assignee.avatar} name={assignee.name} size="xs" />
                {assignee.isMe ? <strong className="text-ink">You</strong> : assignee.name}
              </span>
            )}
          </div>
        </div>

        {/* gestes courants */}
        <div className="hidden shrink-0 items-center justify-end gap-1.5 sm:flex" onClick={(event) => event.stopPropagation()}>
          <span className="opacity-0 transition-opacity focus-within:opacity-100 group-hover/row:opacity-100">
            <AddToPlaylist projectId={item.project_id} applicationId={item.application_id} compact />
          </span>
          <button
            type="button"
            onClick={onOpen}
            className="inline-flex h-8 items-center gap-1 rounded-full bg-ink px-3 text-[12px] font-semibold text-white transition-colors hover:bg-ink/85"
          >
            <Play className="h-3 w-3 fill-current" /> Watch
          </button>
        </div>
      </div>

    </div>
  )
})
