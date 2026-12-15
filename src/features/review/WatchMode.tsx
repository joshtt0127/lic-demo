import { useEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, ArrowRight, ExternalLink, LayoutGrid, MessageSquare, Minus, Sparkles, ThumbsDown, ThumbsUp, Undo2, X } from 'lucide-react'
import { Avatar, Spinner, Tag } from '@/components/ui'
import { useAuth } from '@/features/auth/AuthProvider'
import { useCurrentOrganization } from '@/features/organizations/queries'
import { useProjectAccess, useProjectTeam } from '@/features/projects/access'
import { MessageTalentModal } from '@/features/messaging/MessageTalentModal'
import { AddToPlaylist, useTalentTapes } from '@/features/review/playlists'
import { tapeUrl, type TalentTape } from '@/data/repositories/playlists'
import { formatSeconds } from './ReviewCard'
import { useTalentProfile } from '@/features/talent/queries'
import { formatDateShort } from '@/lib/format'
import { RequestCallbackModal } from '@/studio/RequestCallbackModal'
import { useCandidateNotes, useCandidateReviews, useSelfTape, useStudioMutations } from '@/features/studio/queries'
import { useRecordEngagement } from '@/features/intelligence/queries'
import { orderedSignals } from '@/features/intelligence/reasons'
import { SignalCard } from '@/features/intelligence/SignalCard'
import { canRate, canSeeProject, isSolo } from '@/lib/access'
import { callsFor, canRevert } from './decisions'
import { APPLICATION_STATUS_LABEL, APPLICATION_STATUS_TONE } from '@/lib/format'
import { cn } from '@/lib/cn'
import { errorMessage } from '@/lib/supabase'
import type { ApplicationStatus, ReviewLabelRow, ReviewLabelTone, ReviewVote } from '@/types/database'
import { LabelPicker } from './LabelPicker'
import type { QueueTape } from './queries'
import type { QueueItem } from './sort'

export type WallAction = {
  /** `on` : cette audition est sur le mur ; `other` : quelqu'un d'autre occupe la carte. */
  status: (item: QueueItem) => { state: 'on' | 'other' | 'none'; actorName: string | null }
  canPlace: (item: QueueItem) => boolean
  onPlace: (item: QueueItem) => Promise<void>
  busy: boolean
}

const VOTES: { value: ReviewVote; label: string; key: string; icon: typeof ThumbsUp; on: string }[] = [
  { value: 'no', label: 'No', key: '1', icon: ThumbsDown, on: 'bg-signal-no text-white border-signal-no' },
  { value: 'maybe', label: 'Maybe', key: '2', icon: Minus, on: 'bg-signal-maybe text-ink border-signal-maybe' },
  { value: 'good', label: 'Yes', key: '3', icon: ThumbsUp, on: 'bg-signal-good text-white border-signal-good' },
]

/** A rating's colour on the team initials (grey when not rated). */
export const RATING_CHIP: Record<ReviewVote, string> = {
  no: 'bg-signal-no text-white',
  maybe: 'bg-signal-maybe text-ink',
  good: 'bg-signal-good text-white',
}

/**
 * Watch & Advance — regarder, juger, décider, passer à la suivante, sans
 * quitter le clavier. Les mêmes signaux que la fiche de revue (ouverte,
 * revue, regardée à 90 %) : l'Intelligence Feed apprend de la même façon,
 * quel que soit l'écran.
 */
export function WatchMode({
  items,
  index,
  onIndex,
  onClose,
  onOpenFullReview,
  onSeen,
  labels,
  appliedLabels,
  onToggleLabel,
  onCreateLabel,
  labelsBusy,
  assigneeId,
  assignOptions,
  onAssign,
  tapes,
  wall,
  views,
  focusComments = false,
  castingItems,
  onJump,
}: {
  items: QueueItem[]
  index: number
  onIndex: (index: number) => void
  onClose: () => void
  onOpenFullReview: (item: QueueItem) => void
  onSeen: (applicationId: string) => void
  labels: ReviewLabelRow[]
  /** Étiquettes posées sur l'audition affichée. */
  appliedLabels: Set<string>
  onToggleLabel: (applicationId: string, label: ReviewLabelRow, on: boolean) => void
  onCreateLabel: (applicationId: string, name: string, tone: ReviewLabelTone) => void
  labelsBusy?: boolean
  assigneeId: string | null
  /** Ce que cette personne a le droit d'attribuer (tout le monde, ou soi-même). */
  assignOptions: { id: string; name: string }[]
  onAssign: (applicationId: string, assigneeId: string | null) => void
  /** Les tapes déjà signées par la file, par candidature. */
  tapes?: Record<string, QueueTape>
  /** The Wall : poser l'audition affichée sur la carte de son rôle. */
  wall?: WallAction
  /** Team views of each audition (« Not viewed yet » / « N views »). */
  views?: Record<string, number>
  /** Opened from a comment bubble: scroll to the comments. */
  focusComments?: boolean
  /** CHG‑16 : le menu saute vers n'importe quelle audition du casting. */
  castingItems?: QueueItem[]
  /** Une audition hors de la liste en cours : la page rouvre le lecteur dessus. */
  onJump?: (item: QueueItem) => void
}) {
  const item = items[index]
  const { profile } = useAuth()
  const { organization } = useCurrentOrganization(profile?.id)
  const access = useProjectAccess(item?.project_id).data
  const solo = isSolo(access)
  // Rating, assignment and labels: Deciders and Reviewers. Viewers watch and comment.
  const mayReview = canRate(access)
  const mutations = useStudioMutations(organization?.id, profile?.id)
  const teamQuery = useProjectTeam(item?.project_id)
  const [messaging, setMessaging] = useState(false)
  const [callbackFor, setCallbackFor] = useState<QueueItem | null>(null)
  const [confirmCast, setConfirmCast] = useState(false)
  const queryClient = useQueryClient()
  const notes = useCandidateNotes(item?.application_id)
  const [comment, setComment] = useState('')
  const commentsRef = useRef<HTMLElement>(null)
  useEffect(() => {
    if (focusComments) commentsRef.current?.scrollIntoView({ block: 'start' })
  }, [focusComments, item?.application_id])
  const tape = useSelfTape(item?.application_id)
  // La file a déjà signé les tapes visibles : la lecture démarre sans attendre.
  const talentTapes = useTalentTapes(item?.talent_id, item?.casting_call_id)
  const [picked, setPicked] = useState<{ applicationId: string; tapeId: string; url: string } | null>(null)
  const pickedHere = picked && picked.applicationId === item?.application_id ? picked : null
  const src = pickedHere?.url || (item && tapes?.[item.application_id]?.url) || tape.data?.url
  const nextSrc = items[index + 1] ? tapes?.[items[index + 1].application_id]?.url : undefined
  const reviews = useCandidateReviews(item?.application_id)
  const engagement = useRecordEngagement()
  const videoRef = useRef<HTMLVideoElement>(null)
  const watched = useRef({ completed: false, plays: 0 })
  const [error, setError] = useState<string | null>(null)
  const [status, setStatus] = useState<ApplicationStatus | null>(null)
  // Le vote s'affiche à la frappe, la base suit.
  const [pendingVote, setPendingVote] = useState<ReviewVote | null>(null)

  const myVote = pendingVote ?? (reviews.data ?? []).find((review) => review.reviewer_id === profile?.id)?.vote
  const atEnd = index >= items.length - 1

  // Ouvrir une audition : le signal « ouverte », et « vue » si elle ne l'était pas.
  useEffect(() => {
    if (!item) return
    watched.current = { completed: false, plays: 0 }
    setError(null)
    setStatus(null)
    setPendingVote(null)
    setConfirmCast(false)
    engagement.mutate({ applicationId: item.application_id, kind: 'AUDITION_OPENED' })
    onSeen(item.application_id)
    // First open by anyone on the team: New → In review.
    if (item.status === 'submitted' && canSeeProject(access)) mutations.markViewed.mutate(item.application_id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [item?.application_id])

  const next = () => (atEnd ? onClose() : onIndex(index + 1))
  const prev = () => index > 0 && onIndex(index - 1)

  async function vote(value: ReviewVote) {
    if (!item || !mayReview || solo) return
    setError(null)
    setPendingVote(value)
    try {
      await mutations.vote.mutateAsync({ applicationId: item.application_id, vote: value })
      await reviews.refetch()
    } catch (voteError) {
      setError(errorMessage(voteError, 'Could not save your vote'))
    }
    setPendingVote(null)
  }

  const currentOf = () => (item ? status ?? item.status : null)
  const allowed = (value: ApplicationStatus) => {
    const from = currentOf()
    return Boolean(from && callsFor(from, access).some((call) => call.status === value))
  }

  async function decide(value: ApplicationStatus) {
    if (!item || !allowed(value)) return
    // A callback is an appointment: type, instructions, date — the request moves the status.
    if (value === 'callback') {
      setCallbackFor(item)
      return
    }
    if (value === 'cast' && !confirmCast) {
      setConfirmCast(true)
      return
    }
    setConfirmCast(false)
    setError(null)
    try {
      await mutations.setApplicationStatus.mutateAsync({ applicationId: item.application_id, status: value })
      setStatus(value)
      // Décider, c'est avancer : la suivante arrive aussitôt.
      window.setTimeout(next, 350)
    } catch (decideError) {
      setError(errorMessage(decideError, 'Could not update the status'))
    }
  }

  /** Undo a decision: back to In review, never to New. History is kept. */
  async function undo() {
    if (!item) return
    setError(null)
    try {
      await mutations.setApplicationStatus.mutateAsync({ applicationId: item.application_id, status: 'under_review' })
      setStatus('under_review')
    } catch (undoError) {
      setError(errorMessage(undoError, 'Could not undo this decision'))
    }
  }

  // Raccourcis clavier — jamais pendant une saisie.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      if (target && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName))) return
      if (event.metaKey || event.ctrlKey || event.altKey) return
      const video = videoRef.current
      switch (event.key) {
        case 'Escape':
          onClose()
          break
        case 'ArrowRight':
        case 'j':
          next()
          break
        case 'ArrowLeft':
        case 'k':
          prev()
          break
        case ' ':
          event.preventDefault()
          if (video) void (video.paused ? video.play() : video.pause())
          break
        case '1':
        case '2':
        case '3':
          if (!solo) void vote(VOTES[Number(event.key) - 1].value)
          break
        case 's':
          void decide('shortlisted')
          break
        case 'x':
          void decide('not_selected')
          break
        case 'w':
          if (wall && item && wall.canPlace(item) && wall.status(item).state !== 'on') void wall.onPlace(item)
          break
        default:
          return
      }
    }
    window.addEventListener('keydown', onKey)
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      window.removeEventListener('keydown', onKey)
      document.body.style.overflow = overflow
    }
  })

  if (!item) return null
  const currentStatus = status ?? item.status
  const reasons = item.feed?.reasons ?? []
  const reviewBy = new Map((reviews.data ?? []).map((review) => [review.reviewer_id, review]))
  // Team ratings: Deciders and Reviewers (Viewers do not rate).
  const team = (teamQuery.data ?? [])
    .filter((member) => member.role !== 'viewer')
    .map((member) => ({
      id: member.profileId,
      name: member.name,
      initials: member.initials,
      review: reviewBy.get(member.profileId) ?? null,
    }))
  const viewCount = views?.[item.application_id] ?? 0
  const calls = callsFor(currentStatus, access)
  const mayRevert = canRevert(currentStatus, access)

  return createPortal(
    <div role="dialog" aria-modal="true" aria-label={`Watching ${item.name}`} className="fixed inset-0 z-[90] flex flex-col bg-[#0d0c09] text-white">
      <header className="flex items-center gap-2 border-b border-white/10 px-3 py-3 sm:gap-3 sm:px-6">
        <span className="hidden sm:block">
          <Avatar src={item.avatar_url ?? undefined} name={item.name} size="sm" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate font-display text-[17px] font-bold">{item.name}</p>
          <p className="truncate text-[12.5px] text-white/60">
            {[item.role_name, item.city].filter(Boolean).join(' · ')}
          </p>
          {/* Rules : l'indicateur de vues, sous le nom, total de l'équipe. */}
          <p className="truncate text-[12px] text-white/55">{viewCount === 0 ? 'Not viewed yet' : `${viewCount} view${viewCount > 1 ? 's' : ''}`}</p>
        </div>
        <label className="flex items-center gap-2">
          <span className="sr-only">Go to audition</span>
          <select
            aria-label="Go to audition"
            value={item.application_id}
            onChange={(event) => {
              const id = event.target.value
              const position = items.findIndex((candidate) => candidate.application_id === id)
              if (position >= 0) return onIndex(position)
              const target = (castingItems ?? []).find((candidate) => candidate.application_id === id)
              if (target) onJump?.(target)
            }}
            className="h-9 w-16 rounded-btn border border-white/15 bg-white/5 px-1.5 font-mono text-[12.5px] text-white sm:w-auto sm:max-w-[320px] sm:px-2"
          >
            {(castingItems && castingItems.length > 0 ? castingItems : items).map((candidate, position) => (
              <option key={candidate.application_id} value={candidate.application_id} className="text-ink">
                {position + 1}. {candidate.name} · {candidate.role_name}
              </option>
            ))}
          </select>
          <span className="hidden font-mono text-[12.5px] text-white/55 sm:inline">
            {(castingItems?.length || items.length)} audition{(castingItems?.length || items.length) === 1 ? '' : 's'}
          </span>
        </label>
        <button type="button" onClick={prev} disabled={index === 0} aria-label="Previous audition" className="flex h-10 w-10 items-center justify-center rounded-btn text-white/80 hover:bg-white/10 disabled:opacity-30">
          <ArrowLeft className="h-5 w-5" />
        </button>
        <button type="button" onClick={next} aria-label={atEnd ? 'Close' : 'Next audition'} className="flex h-10 w-10 items-center justify-center rounded-btn text-white/80 hover:bg-white/10">
          <ArrowRight className="h-5 w-5" />
        </button>
        <button type="button" onClick={onClose} aria-label="Close" className="flex h-10 w-10 items-center justify-center rounded-btn text-white/80 hover:bg-white/10">
          <X className="h-5 w-5" />
        </button>
      </header>

      <div className="grid min-h-0 flex-1 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="flex min-h-0 flex-col items-center justify-center gap-3 bg-black p-3 sm:p-6">
          {src ? (
            <video
              // CHG‑17 : le player ne propose pas de télécharger la vidéo.
              controlsList="nodownload noplaybackrate noremoteplayback"
              disablePictureInPicture
              onContextMenu={(event) => event.preventDefault()}
              key={`${item.application_id}-${pickedHere?.tapeId ?? 'latest'}`}
              ref={videoRef}
              src={src}
              controls
              autoPlay
              playsInline
              className="max-h-full w-full max-w-5xl rounded-btn bg-black object-contain"
              onPlay={() => {
                watched.current.plays += 1
                if (watched.current.plays > 1) engagement.mutate({ applicationId: item.application_id, kind: 'AUDITION_REWATCHED' })
              }}
              onTimeUpdate={(event) => {
                const video = event.currentTarget
                if (watched.current.completed || !video.duration || !Number.isFinite(video.duration)) return
                const progress = video.currentTime / video.duration
                if (progress < 0.9) return
                watched.current.completed = true
                engagement.mutate({ applicationId: item.application_id, kind: 'AUDITION_COMPLETED', progress })
              }}
            />
          ) : tape.isLoading ? (
            <Spinner />
          ) : (
            <p className="text-[14px] text-white/60">No self-tape for this audition yet.</p>
          )}
          {(talentTapes.data?.length ?? 0) > 1 && (
            <TapeStrip
              tapes={talentTapes.data ?? []}
              currentId={pickedHere?.tapeId ?? talentTapes.data!.filter((t) => t.applicationId === item.application_id).at(-1)?.id}
              onPick={async (picked) => {
                const url = await tapeUrl(picked)
                if (picked.applicationId !== item.application_id) {
                  const position = items.findIndex((candidate) => candidate.application_id === picked.applicationId)
                  if (position >= 0) onIndex(position)
                }
                setPicked({ applicationId: picked.applicationId, tapeId: picked.id, url })
              }}
            />
          )}
          {/* La suivante se charge pendant qu'on regarde : Watch & Advance sans attente. */}
          {nextSrc && <video key={`next-${nextSrc}`} src={nextSrc} preload="auto" muted hidden aria-hidden />}
        </div>

        <aside className="flex min-h-0 flex-col gap-5 overflow-y-auto border-l border-white/10 bg-[#15140f] p-5">
          <div className="flex items-center justify-between gap-2">
            <span className="flex items-center gap-2">
              <Tag tone={APPLICATION_STATUS_TONE[currentStatus]}>{APPLICATION_STATUS_LABEL[currentStatus]}</Tag>
            </span>
            <button type="button" onClick={() => onOpenFullReview(item)} className="inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-white/70 hover:text-white">
              <ExternalLink className="h-3.5 w-3.5" />
              Full review, notes & AI read
            </button>
          </div>

          <TalentCard talentId={item.talent_id} />

          {reasons.length > 0 && (
            <details className="group">
              <summary className="flex cursor-pointer list-none items-center gap-1.5 text-label font-semibold uppercase tracking-label text-white/50 hover:text-white/80">
                <Sparkles className="h-3.5 w-3.5" /> Why this audition? · {reasons.length} signal{reasons.length > 1 ? 's' : ''}
              </summary>
              <div className="mt-2 flex flex-col gap-2">
                {orderedSignals(reasons, item.feed?.band).map((signal, i) => (
                  <SignalCard key={i} signal={signal} tone="dark" />
                ))}
              </div>
              <p className="mt-2 text-[11.5px] text-white/45">The feed prioritizes attention. It does not automate judgment: your team decides.</p>
            </details>
          )}

          {mayReview && !solo && (
            <section>
              <p className="text-label font-semibold uppercase tracking-label text-white/50">Right for the role?</p>
              <div className="mt-2 grid grid-cols-3 gap-2">
                {VOTES.map(({ value, label, key, icon: Icon, on }) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => void vote(value)}
                    aria-pressed={myVote === value}
                    className={cn(
                      'flex flex-col items-center gap-1 rounded-btn border px-2 py-2.5 text-[12.5px] font-bold transition-colors',
                      myVote === value ? on : 'border-white/15 text-white/85 hover:border-white/40',
                    )}
                  >
                    <Icon className="h-4 w-4" />
                    {label}
                    <kbd className="font-mono text-[10px] opacity-60">{key}</kbd>
                  </button>
                ))}
              </div>
            </section>
          )}

          {!solo && (
            <section>
              <p className="text-label font-semibold uppercase tracking-label text-white/50">Team ratings</p>
              <ul className="mt-2 flex flex-wrap gap-1.5">
                {team.map((member) => (
                  <li
                    key={member.id}
                    title={`${member.id === profile?.id ? 'You' : member.name}${member.review ? ` · ${VOTES.find((v) => v.value === member.review!.vote)?.label}` : ' · not rated'}`}
                    className={cn(
                      'flex h-7 min-w-7 items-center justify-center rounded-full px-1.5 text-[11px] font-bold',
                      member.review ? RATING_CHIP[member.review.vote] : 'bg-white/15 text-white/70',
                    )}
                  >
                    {member.initials}
                  </li>
                ))}
              </ul>
              {team.some((member) => member.review?.comment) && (
                <ul className="mt-2 flex flex-col gap-1">
                  {team
                    .filter((member) => member.review?.comment)
                    .map((member) => (
                      <li key={member.id} className="text-[12px] italic text-white/60">
                        <span className="not-italic font-semibold text-white/80">{member.initials}</span> “{member.review!.comment}”
                      </li>
                    ))}
                </ul>
              )}
            </section>
          )}

          {mayReview && !solo && (
            <section>
              <label className="text-label font-semibold uppercase tracking-label text-white/50" htmlFor="watch-assignee">
                Assigned to
              </label>
              <select
                id="watch-assignee"
                value={assigneeId ?? ''}
                onChange={(event) => onAssign(item.application_id, event.target.value || null)}
                className="mt-2 h-9 w-full rounded-btn border border-white/20 bg-transparent px-2.5 text-[13px] font-semibold text-white"
              >
                <option value="" className="text-ink">Nobody</option>
                {assigneeId && !assignOptions.some((option) => option.id === assigneeId) && (
                  <option value={assigneeId} className="text-ink">
                    {team.find((member) => member.id === assigneeId)?.name ?? 'A teammate'}
                  </option>
                )}
                {assignOptions.map((option) => (
                  <option key={option.id} value={option.id} className="text-ink">
                    {option.id === profile?.id ? `Me (${option.name})` : option.name}
                  </option>
                ))}
              </select>
            </section>
          )}

          {!mayReview && appliedLabels.size > 0 && (
            <section>
              <p className="text-label font-semibold uppercase tracking-label text-white/50">Labels</p>
              <ul className="mt-2 flex flex-wrap gap-1.5">
                {labels
                  .filter((label) => appliedLabels.has(label.id))
                  .map((label) => (
                    <li key={label.id} className="rounded-full bg-white/10 px-2.5 py-1 text-[12px] font-semibold text-white/85">
                      {label.name}
                    </li>
                  ))}
              </ul>
            </section>
          )}

          {mayReview && (
            <section>
              <p className="text-label font-semibold uppercase tracking-label text-white/50">Labels</p>
              <div className="mt-2">
                <LabelPicker
                  dark
                  labels={labels}
                  active={appliedLabels}
                  busy={labelsBusy}
                  onToggle={(label, on) => onToggleLabel(item.application_id, label, on)}
                  onCreate={(name, tone) => onCreateLabel(item.application_id, name, tone)}
                />
              </div>
              <p className="mt-2 text-[11.5px] text-white/45">Team labels — the video keeps playing. Talents never see them.</p>
            </section>
          )}

          {wall && wall.canPlace(item) && (
            <WallSection item={item} wall={wall} />
          )}

          {(calls.length > 0 || mayRevert) && (
            <section>
              <p className="text-label font-semibold uppercase tracking-label text-white/50">Make the call for the team</p>
              <p className="mt-1 text-[11.5px] text-white/45">This moves the candidate for everyone on the team.</p>
              {calls.length > 0 && (
                <div className="mt-2 grid grid-cols-2 gap-2">
                  {calls.map((call) => (
                    <button
                      key={call.status}
                      type="button"
                      disabled={mutations.setApplicationStatus.isPending}
                      onClick={() => void decide(call.status)}
                      className={cn(
                        'rounded-btn px-3 py-2.5 text-[13px] font-bold disabled:opacity-50',
                        call.status === 'not_selected'
                          ? 'border border-white/20 text-white hover:border-white/50'
                          : 'bg-white text-ink hover:brightness-95',
                      )}
                    >
                      {call.status === 'cast' && confirmCast ? 'Confirm: cast' : call.label}
                      {call.status === 'shortlisted' && <kbd className="ml-1 font-mono text-[10px] opacity-50">S</kbd>}
                      {call.status === 'not_selected' && <kbd className="ml-1 font-mono text-[10px] opacity-50">X</kbd>}
                    </button>
                  ))}
                </div>
              )}
              {mayRevert && (
                <button
                  type="button"
                  disabled={mutations.setApplicationStatus.isPending}
                  onClick={() => void undo()}
                  className="mt-2 inline-flex items-center gap-1.5 text-[12.5px] font-semibold text-white/70 hover:text-white disabled:opacity-50"
                >
                  <Undo2 className="h-3.5 w-3.5" /> Undo: back to In review
                </button>
              )}
            </section>
          )}

          <button
            type="button"
            onClick={() => setMessaging(true)}
            className="inline-flex items-center justify-center gap-1.5 rounded-btn border border-white/20 px-3 py-2.5 text-[13px] font-bold text-white hover:border-white/50"
          >
            <MessageSquare className="h-3.5 w-3.5" /> Message this talent
          </button>
          <AddToPlaylist projectId={item.project_id} applicationId={item.application_id} tone="dark" />

          <section ref={commentsRef}>
            <p className="text-label font-semibold uppercase tracking-label text-white/50">Comments</p>
            <ul className="mt-2 flex flex-col gap-2">
              {(notes.data ?? []).map((note) => (
                <li key={note.id} className="rounded-btn bg-white/5 px-3 py-2 text-[13px]">
                  <span className="block text-[11.5px] font-semibold text-white/60">
                    {note.author_id === profile?.id
                      ? 'You'
                      : [note.author?.first_name, note.author?.last_name].filter(Boolean).join(' ') || 'A teammate'}
                    {note.author?.job_title && <span className="font-normal text-white/45"> · {note.author.job_title}</span>}
                    {' · '}
                    {new Date(note.created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                  </span>
                  {note.body}
                </li>
              ))}
              {notes.data?.length === 0 && <li className="text-[12.5px] text-white/45">No comment yet.</li>}
            </ul>
            <form
              className="mt-2 flex gap-2"
              onSubmit={(event) => {
                event.preventDefault()
                if (!comment.trim()) return
                mutations.addNote.mutate(
                  { applicationId: item.application_id, body: comment },
                  {
                    onSuccess: () => {
                      setComment('')
                      void queryClient.invalidateQueries({ queryKey: ['comment-counts'] })
                    },
                    onError: (noteError) => setError(errorMessage(noteError, 'Could not post your comment')),
                  },
                )
              }}
            >
              <input
                value={comment}
                onChange={(event) => setComment(event.target.value)}
                placeholder="Add a comment for the team"
                aria-label="Add a comment for the team"
                className="h-9 min-w-0 flex-1 rounded-btn border border-white/20 bg-transparent px-2.5 text-[13px] text-white placeholder:text-white/40"
              />
              <button type="submit" disabled={!comment.trim() || mutations.addNote.isPending} className="rounded-btn bg-white px-3 text-[12.5px] font-bold text-ink disabled:opacity-40">
                Post
              </button>
            </form>
            <p className="mt-1.5 text-[11.5px] text-white/45">Signed and shared with the team. Never with the talent.</p>
          </section>

          {error && <p className="rounded-btn bg-signal-no/20 px-3 py-2 text-[13px] text-white">{error}</p>}

          <p className="mt-auto border-t border-white/10 pt-3 text-[11.5px] leading-relaxed text-white/45">
            <kbd className="font-mono">← →</kbd> previous / next · <kbd className="font-mono">Space</kbd> play / pause ·{' '}
            {!solo && mayReview && (
              <>
                <kbd className="font-mono">1 2 3</kbd> No · Maybe · Yes ·{' '}
              </>
            )}
            {calls.length > 0 && (
              <>
                <kbd className="font-mono">S</kbd> shortlist · <kbd className="font-mono">X</kbd> pass ·{' '}
              </>
            )}
            {wall && (
              <>
                <kbd className="font-mono">W</kbd> place on Wall ·{' '}
              </>
            )}
            <kbd className="font-mono">Esc</kbd> close
          </p>
        </aside>
      </div>
      {messaging && (
        <MessageTalentModal
          talent={{ id: item.talent_id, name: item.name, avatarUrl: item.avatar_url }}
          subject={item.role_name}
          contextType="application"
          contextId={item.application_id}
          orgId={organization?.id}
          onClose={() => setMessaging(false)}
        />
      )}
      {callbackFor && (
        <RequestCallbackModal
          applicationId={callbackFor.application_id}
          talentName={callbackFor.name}
          onClose={() => {
            setCallbackFor(null)
            // A sent request moves Shortlisted to Callback (database trigger).
            void queryClient.invalidateQueries({ queryKey: ['candidates-roles'] })
            void queryClient.invalidateQueries({ queryKey: ['candidates-project'] })
          }}
        />
      )}
    </div>,
    document.body,
  )
}

/** The Wall dans le lecteur : la sélection est un choix de travail, jamais une réservation. */
function WallSection({ item, wall }: { item: QueueItem; wall: WallAction }) {
  const { state, actorName } = wall.status(item)
  return (
    <section>
      <p className="text-label font-semibold uppercase tracking-label text-white/50">The Wall · {item.role_name}</p>
      {state === 'on' ? (
        <p className="mt-2 inline-flex items-center gap-1.5 rounded-btn bg-white/10 px-3 py-2.5 text-[13px] font-bold text-white">
          <LayoutGrid className="h-3.5 w-3.5" aria-hidden /> On the Wall
        </p>
      ) : (
        <button
          type="button"
          disabled={wall.busy}
          onClick={() => void wall.onPlace(item)}
          className="mt-2 inline-flex w-full items-center justify-center gap-1.5 rounded-btn bg-gold px-3 py-2.5 text-[13px] font-bold text-ink hover:brightness-95 disabled:opacity-50"
        >
          <LayoutGrid className="h-3.5 w-3.5" aria-hidden /> Place on Wall <kbd className="ml-1 font-mono text-[10px] opacity-50">W</kbd>
        </button>
      )}
      <p className="mt-2 text-[11.5px] text-white/45">
        {state === 'other' && actorName
          ? `Replaces ${actorName} on the ${item.role_name} card — nothing is erased.`
          : 'A provisional choice for the team — it never books the actor.'}
      </p>
    </section>
  )
}

/** Toutes les tapes du talent sur ce casting, datées : un clic change la vidéo. */
/** CHG‑16 : toutes les tapes datées, en vraies vignettes ; un callback se distingue. */
function TapeStrip({ tapes, currentId, onPick }: { tapes: TalentTape[]; currentId: string | undefined; onPick: (tape: TalentTape) => void }) {
  return (
    <ul aria-label="All tapes for this casting" className="flex max-w-5xl flex-wrap justify-center gap-2">
      {tapes.map((tape) => (
        <li key={tape.id}>
          <button
            type="button"
            aria-current={tape.id === currentId}
            onClick={() => onPick(tape)}
            className={`flex w-32 flex-col overflow-hidden rounded-btn border text-left text-[11.5px] ${tape.id === currentId ? 'border-white text-white' : 'border-white/15 text-white/65 hover:border-white/40'}`}
          >
            <TapeThumb tape={tape} />
            <span className="flex items-center gap-1 px-2 pt-1 font-semibold">
              {tape.kind === 'callback' && <span className="rounded-full bg-gold px-1.5 text-[10px] font-bold text-ink">Callback</span>}
              {tape.kind === 'audition' ? 'Audition' : tape.kind === 'take' ? 'New take' : null}
            </span>
            <span className="truncate px-2 pb-1.5 font-mono text-[10.5px] opacity-70">
              {tape.roleName} · {formatDateShort(tape.submittedAt)}
            </span>
          </button>
        </li>
      ))}
    </ul>
  )
}

function TapeThumb({ tape }: { tape: TalentTape }) {
  const url = useQuery({ queryKey: ['tape-url', tape.id], queryFn: () => tapeUrl(tape), staleTime: 30 * 60_000 })
  return (
    <span className="relative block aspect-video w-full bg-white/5">
      {url.data && (
        <video
          src={`${url.data}#t=0.5`}
          preload="metadata"
          muted
          playsInline
          disablePictureInPicture
          controlsList="nodownload"
          onContextMenu={(event) => event.preventDefault()}
          className="h-full w-full object-cover"
        />
      )}
      {tape.durationSeconds != null && (
        <span className="absolute bottom-1 right-1 rounded bg-black/70 px-1 font-mono text-[10px] text-white">{formatSeconds(tape.durationSeconds)}</span>
      )}
    </span>
  )
}

const LINKS: { key: 'imdb_url' | 'resume_url' | 'reel_url' | 'website' | 'instagram_url' | 'tiktok_url'; label: string }[] = [
  { key: 'imdb_url', label: 'IMDb' },
  { key: 'resume_url', label: 'Resume' },
  { key: 'reel_url', label: 'Reel' },
  { key: 'website', label: 'Website' },
  { key: 'instagram_url', label: 'Instagram' },
  { key: 'tiktok_url', label: 'TikTok' },
]

const safeHref = (value: string) => (/^https?:\/\//i.test(value) ? value : `https://${value}`)

/** Fiche talent du player : photo, lieu, taille, langues, agence et contact, liens. */
function TalentCard({ talentId }: { talentId: string }) {
  const full = useTalentProfile(talentId).data
  if (!full) return null
  const { profile, talent, languages } = full
  const place = [profile.city, profile.country].filter(Boolean).join(', ')
  const links = LINKS.filter((link) => talent[link.key])
  const facts = [
    place && ['Location', place],
    talent.height_cm && ['Height', `${talent.height_cm} cm`],
    languages.length > 0 && ['Languages', languages.map((language) => language.name).join(', ')],
    talent.agency_name && ['Agency', talent.agency_name],
    talent.agent_name && ['Agent', talent.agent_name],
    talent.agent_email && ['Email', talent.agent_email],
    talent.agent_phone && ['Phone', talent.agent_phone],
  ].filter(Boolean) as [string, string][]
  return (
    <section aria-label="Talent" className="rounded-field border border-white/10 p-3">
      <div className="flex items-center gap-3">
        <Avatar src={profile.avatar_url ?? undefined} name={`${profile.first_name ?? ''} ${profile.last_name ?? ''}`} size="md" />
        <a href={`/studio/talent/${talentId}`} target="_blank" rel="noreferrer" className="text-[14px] font-bold hover:underline">
          {talent.professional_name || `${profile.first_name ?? ''} ${profile.last_name ?? ''}`}
        </a>
      </div>
      {facts.length > 0 && (
        <dl className="mt-3 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 text-[12.5px]">
          {facts.map(([label, value]) => (
            <div key={label} className="contents">
              <dt className="text-white/45">{label}</dt>
              <dd className="truncate text-white/85">{value}</dd>
            </div>
          ))}
        </dl>
      )}
      {links.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-1.5">
          {links.map((link) => (
            <li key={link.key}>
              <a href={safeHref(talent[link.key] as string)} target="_blank" rel="noreferrer" className="inline-flex h-7 items-center rounded-full border border-white/15 px-2.5 text-[12px] font-semibold text-white/80 hover:border-white/40">
                {link.label}
              </a>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
