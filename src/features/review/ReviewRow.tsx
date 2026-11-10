import { forwardRef, useRef, useState } from 'react'
import { Check, ChevronDown, Film, Play, Sparkles, ThumbsDown, Star } from 'lucide-react'
import { Avatar, Tag } from '@/components/ui'
import { orderedSignals } from '@/features/intelligence/reasons'
import { SignalCard } from '@/features/intelligence/SignalCard'
import { APPLICATION_STATUS_LABEL, APPLICATION_STATUS_TONE, relativeTime } from '@/lib/format'
import { cn } from '@/lib/cn'
import type { ReviewLabelRow, ReviewVote } from '@/types/database'
import { LabelChips } from './LabelPicker'
import { formatSeconds } from './ReviewCard'
import { isDecided, type QueueItem, type ReviewState } from './sort'
import type { QueueTape } from './queries'

const VOTE_LABEL: Record<ReviewVote, string> = { good: 'Good match', maybe: 'Maybe', no: 'No go' }
const VOTE_TONE: Record<ReviewVote, string> = {
  good: 'bg-signal-good-bg text-signal-good',
  maybe: 'bg-cream text-ink',
  no: 'bg-signal-no/10 text-signal-no',
}

function StatePill({ item, state }: { item: QueueItem; state: ReviewState }) {
  if (isDecided(item.status)) return <Tag tone={APPLICATION_STATUS_TONE[item.status]}>{APPLICATION_STATUS_LABEL[item.status]}</Tag>
  if (state === 'waiting') return <span className="rounded-full bg-cream px-2 py-0.5 text-[11px] font-bold text-ink">Waiting</span>
  if (state === 'seen') return <span className="rounded-full bg-line px-2 py-0.5 text-[11px] font-semibold text-ink/70">Seen</span>
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-link/25 bg-link/5 px-2 py-0.5 text-[11px] font-bold text-link">
      <span className="h-1.5 w-1.5 rounded-full bg-link" />
      Unseen
    </span>
  )
}

/**
 * List View — la vue par défaut de l'Audition Review Queue™.
 *
 * Pas une ligne de tableur : la tape d'abord (vignette, durée, lecture), puis
 * l'identité, le contexte, l'avancement, l'avis de l'équipe, le signal du feed
 * et les gestes courants — sans ouvrir l'audition.
 */
export const ReviewRow = forwardRef<
  HTMLDivElement,
  {
    item: QueueItem
    tape: QueueTape | undefined
    state: ReviewState
    myVote: ReviewVote | undefined
    selected: boolean
    selectable: boolean
    active: boolean
    showRole: boolean
    showWhy: boolean
    labels: ReviewLabelRow[]
    assignee: { name: string; avatar: string | undefined; isMe: boolean } | null
    /** Shortlist / Pass en un clic, pour les rôles qui décident. */
    decide: { busy: boolean; onShortlist: () => void; onPass: () => void } | null
    onToggle: () => void
    onOpen: () => void
    onFocusRow: () => void
  }
>(function ReviewRow(
  { item, tape, state, myVote, selected, selectable, active, showRole, showWhy, labels, assignee, decide, onToggle, onOpen, onFocusRow },
  ref,
) {
  const videoRef = useRef<HTMLVideoElement>(null)
  const [whyOpen, setWhyOpen] = useState(false)
  const [confirmPass, setConfirmPass] = useState(false)
  const decided = isDecided(item.status)
  const reasons = item.feed?.reasons ?? []
  const firstTime = reasons.some((reason) => reason.code === 'new_to_you')
  const signals = orderedSignals(reasons, item.feed?.band)
  const duration = formatSeconds(tape?.durationSeconds)
  const age =
    item.playing_age_min != null && item.playing_age_max != null ? `${item.playing_age_min}–${item.playing_age_max}` : null
  const votes = item.good_count + item.maybe_count + item.no_count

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
              <Sparkles className="h-2.5 w-2.5" /> New
            </span>
          )}
        </button>

        {/* identité + contexte */}
        <div className="min-w-0 flex-1">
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
            <StatePill item={item} state={state} />
          </div>
          <p className="mt-0.5 truncate text-[12.5px] text-muted">
            {[showRole ? item.role_name : null, item.city, age, item.submitted_at ? relativeTime(item.submitted_at) : null]
              .filter(Boolean)
              .join(' · ')}
          </p>

          {/* équipe, étiquettes, attribution — sur une ligne */}
          <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11.5px]">
            {votes === 0 ? (
              <span className="text-muted">No team vote yet</span>
            ) : (
              <>
                {item.good_count > 0 && <span className="rounded-full bg-signal-good-bg px-2 py-0.5 font-semibold text-signal-good">{item.good_count} good</span>}
                {item.maybe_count > 0 && <span className="rounded-full bg-cream px-2 py-0.5 font-semibold text-ink">{item.maybe_count} maybe</span>}
                {item.no_count > 0 && <span className="rounded-full bg-signal-no/10 px-2 py-0.5 font-semibold text-signal-no">{item.no_count} no go</span>}
              </>
            )}
            {myVote && <span className={cn('rounded-full px-2 py-0.5 font-semibold', VOTE_TONE[myVote])}>You: {VOTE_LABEL[myVote]}</span>}
            <LabelChips labels={labels} max={2} />
            {assignee && (
              <span className="inline-flex items-center gap-1 text-muted">
                <Avatar src={assignee.avatar} name={assignee.name} size="xs" />
                {assignee.isMe ? <strong className="text-ink">You</strong> : assignee.name}
              </span>
            )}
          </div>

          {/* mobile : le signal passe sous la ligne */}
          {showWhy && signals.length > 0 && (
            <button
              type="button"
              onClick={(event) => {
                event.stopPropagation()
                setWhyOpen((open) => !open)
              }}
              aria-expanded={whyOpen}
              className="mt-1.5 flex max-w-full items-center gap-1.5 text-left text-[12px] font-semibold text-link lg:hidden"
            >
              <Sparkles className="h-3 w-3 shrink-0" />
              <span className="truncate">{signals[0].title}</span>
              <ChevronDown className={cn('h-3.5 w-3.5 shrink-0 transition-transform', whyOpen && 'rotate-180')} />
            </button>
          )}
        </div>

        {/* signal du feed — grand écran */}
        {showWhy && (
          <div className="hidden w-[260px] shrink-0 xl:w-[300px] lg:block">
            {signals.length > 0 ? (
              <button
                type="button"
                onClick={(event) => {
                  event.stopPropagation()
                  setWhyOpen((open) => !open)
                }}
                aria-expanded={whyOpen}
                className="w-full rounded-[12px] px-2.5 py-1.5 text-left transition-colors hover:bg-paper"
              >
                <SignalCard signal={signals[0]} compact />
                <span className="mt-0.5 inline-flex items-center gap-1 text-[11.5px] font-semibold text-ink/60">
                  Why this audition?{signals.length > 1 ? ` · ${signals.length} signals` : ''}
                  <ChevronDown className={cn('h-3 w-3 transition-transform', whyOpen && 'rotate-180')} />
                </span>
              </button>
            ) : (
              <span className="px-2.5 text-[12px] text-muted">No specific signal</span>
            )}
          </div>
        )}

        {/* gestes courants */}
        <div className="hidden shrink-0 items-center justify-end gap-1.5 sm:flex md:w-[236px]" onClick={(event) => event.stopPropagation()}>
          {decide && !decided && (
            <>
              <button
                type="button"
                disabled={decide.busy}
                onClick={decide.onShortlist}
                title="Shortlist (S)"
                className="inline-flex h-8 items-center gap-1 rounded-full border border-line bg-card px-2.5 text-[12px] font-semibold text-ink transition-colors hover:border-signal-good hover:bg-signal-good-bg hover:text-signal-good disabled:opacity-50"
              >
                <Star className="h-3.5 w-3.5" /> Shortlist
              </button>
              {confirmPass ? (
                <button
                  type="button"
                  disabled={decide.busy}
                  onClick={() => {
                    setConfirmPass(false)
                    decide.onPass()
                  }}
                  onBlur={() => setConfirmPass(false)}
                  autoFocus
                  className="inline-flex h-8 items-center gap-1 rounded-full bg-signal-no px-2.5 text-[12px] font-semibold text-white disabled:opacity-50"
                >
                  Confirm pass
                </button>
              ) : (
                <button
                  type="button"
                  disabled={decide.busy}
                  onClick={() => setConfirmPass(true)}
                  aria-label={`Pass on ${item.name}`}
                  className="inline-flex h-8 items-center gap-1 rounded-full border border-line bg-card px-2.5 text-[12px] font-semibold text-ink transition-colors hover:border-signal-no hover:text-signal-no disabled:opacity-50"
                >
                  <ThumbsDown className="h-3.5 w-3.5" /> Pass
                </button>
              )}
            </>
          )}
          <button
            type="button"
            onClick={onOpen}
            className="inline-flex h-8 items-center gap-1 rounded-full bg-ink px-3 text-[12px] font-semibold text-white transition-colors hover:bg-ink/85"
          >
            <Play className="h-3 w-3 fill-current" /> Watch
          </button>
        </div>
      </div>

      {whyOpen && signals.length > 0 && (
        <div className="grid gap-2 px-4 pb-3 sm:grid-cols-2 lg:grid-cols-3 lg:pl-[200px]" onClick={(event) => event.stopPropagation()}>
          {signals.map((signal, index) => (
            <SignalCard key={index} signal={signal} />
          ))}
        </div>
      )}
    </div>
  )
})
