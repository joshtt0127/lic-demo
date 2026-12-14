import { useEffect, useRef, useState } from 'react'
import { Check, Film, MessageSquare, Minus, ThumbsDown, ThumbsUp } from 'lucide-react'
import { Avatar, Button, FormError, FormField, Spinner, Tag } from '@/components/ui'
import { EditModal, TextArea } from '@/components/EditModal'
import { EmptyState } from '@/components/EmptyState'
import { RequestCallbackModal } from '@/studio/RequestCallbackModal'
import { useRecordEngagement } from '@/features/intelligence/queries'
import { useAuth } from '@/features/auth/AuthProvider'
import { useProjectAccess, useProjectTeam } from '@/features/projects/access'
import { callsFor, canRevert } from '@/features/review/decisions'
import { canRate, canSeeProject, isSolo } from '@/lib/access'
import {
  useCandidateNotes,
  useCandidateReviews,
  useStudioMutations,
} from '@/features/studio/queries'
import { useSelfTapes } from '@/features/selftapes/queries'
import { TapeCheckCard } from '@/components/upload/TapeCheckCard'
import { AiTapeReview } from './AiTapeReview'
import { APPLICATION_STATUS_LABEL, relativeTime } from '@/lib/format'
import { formatBytes } from '@/lib/storage'
import { errorMessage } from '@/lib/supabase'
import { cn } from '@/lib/cn'
import type { CandidateViewRow, ReviewVote, RoleRow } from '@/types/database'

/**
 * Candidate review: the self-tape, the team's votes, the notes and the decision.
 *
 * Everything written here lands on the application the talent submitted — the
 * status they will see, and votes/notes they will never see (RLS keeps those
 * inside the organization).
 */

/**
 * `callback` ne figure plus ici : un callback est un rendez-vous, pas un
 * statut qu'on choisit dans une liste. Il se propose avec sa date, son lieu ou
 * son lien — et c'est l'envoi qui fait avancer la candidature.
 */

const VOTES: { value: ReviewVote; label: string; icon: typeof ThumbsUp; tone: string }[] = [
  { value: 'no', label: 'No', icon: ThumbsDown, tone: 'text-signal-no' },
  { value: 'maybe', label: 'Maybe', icon: Minus, tone: 'text-signal-maybe' },
  { value: 'good', label: 'Yes', icon: ThumbsUp, tone: 'text-signal-good' },
]

export function CandidateReviewModal({
  candidate,
  role,
  orgId,
  onClose,
  onMessage,
}: {
  candidate: CandidateViewRow
  /** The role they applied for — the AI read needs its brief. */
  role?: RoleRow | null
  orgId: string | undefined
  onClose: () => void
  /** Write to the actor — the parent owns the message modal. */
  onMessage?: () => void
}) {
  const { profile } = useAuth()
  const team = useProjectTeam(candidate.project_id)
  const access = useProjectAccess(candidate.project_id).data
  const mutations = useStudioMutations(orgId, profile?.id)

  // Project roles (Production Spec): Deciders and Reviewers rate; the whole
  // team watches and comments; decisions follow the permissions matrix.
  const solo = isSolo(access)
  const mayReview = canRate(access) && !solo
  const calls = callsFor(candidate.status, access)
  const mayRevert = canRevert(candidate.status, access)
  const [callbackOpen, setCallbackOpen] = useState(false)
  const [confirmCast, setConfirmCast] = useState(false)
  const mayNote = canSeeProject(access)
  const selfTapes = useSelfTapes(candidate.application_id)
  const reviews = useCandidateReviews(candidate.application_id)
  const notes = useCandidateNotes(candidate.application_id)

  const [note, setNote] = useState('')
  const [voteComment, setVoteComment] = useState('')
  const [error, setError] = useState<string | null>(null)

  // First open by anyone on the team: New → In review.
  useEffect(() => {
    if (candidate.status !== 'submitted' || !canSeeProject(access)) return
    mutations.markViewed.mutate(candidate.application_id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [candidate.application_id, Boolean(access)])

  /**
   * Ce que l'équipe regarde, et jusqu'où.
   *
   * `markViewed` ci-dessus ne dit qu'une chose, une seule fois : la candidature
   * a été ouverte au moins une fois. Ça ne distingue pas un coup d'œil de trois
   * visionnages complets — or c'est exactement cette différence qui dit où va
   * l'attention d'une équipe, et c'est elle qui alimente la bande « Priority ».
   *
   * Rien de tout ça n'est visible du comédien : ce sont des données de
   * délibération, et la policy de `events` les lui refuse.
   */
  const engagement = useRecordEngagement()
  const watched = useRef({ opened: false, completed: false, plays: 0 })

  useEffect(() => {
    watched.current = { opened: false, completed: false, plays: 0 }
    engagement.mutate({ applicationId: candidate.application_id, kind: 'AUDITION_OPENED' })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [candidate.application_id])

  const myVote = (reviews.data ?? []).find((review) => review.reviewer_id === profile?.id)?.vote

  const reviewByMember = new Map((reviews.data ?? []).map((review) => [review.reviewer_id, review]))
  const teamReviews = (team.data ?? [])
    .filter((member) => member.role !== 'viewer')
    .map((member) => ({
      id: member.profileId,
      name: member.name,
      avatarUrl: member.avatarUrl,
      review: reviewByMember.get(member.profileId) ?? null,
    }))
  const teamCount = teamReviews.length
  const votedCount = teamReviews.filter((member) => member.review).length
  const reviewsWithComment = (reviews.data ?? []).filter((review) => review.comment?.trim())

  const tape = selfTapes.data?.[0] ?? null
  const tapeSeconds = tape?.durationSeconds ?? null
  const tapeDuration =
    tapeSeconds && Number.isFinite(tapeSeconds)
      ? `${Math.floor(Math.round(tapeSeconds) / 60)}:${`${Math.round(tapeSeconds) % 60}`.padStart(2, '0')}`
      : null

  async function run(action: () => Promise<unknown>, message: string) {
    setError(null)
    try {
      await action()
    } catch (actionError) {
      setError(errorMessage(actionError, message))
    }
  }

  return (
    <EditModal open title={candidate.name} onClose={onClose}>
      {error && <FormError>{error}</FormError>}

      <div className="flex items-center gap-3">
        <Avatar src={candidate.avatar_url ?? undefined} name={candidate.name} size="md" />
        <div className="min-w-0">
          <p className="truncate text-[15px] font-bold text-ink">{candidate.name}</p>
          <p className="truncate text-[13px] text-muted">
            {[
              candidate.role_name,
              candidate.city,
              candidate.playing_age_min && candidate.playing_age_max
                ? `${candidate.playing_age_min}–${candidate.playing_age_max}`
                : null,
            ]
              .filter(Boolean)
              .join(' · ')}
          </p>
        </div>
        <Tag className="ml-auto shrink-0">{APPLICATION_STATUS_LABEL[candidate.status]}</Tag>
      </div>

      {candidate.note && (
        <p className="rounded-field bg-paper p-3 text-[13px] text-ink/90">
          <span className="font-semibold">Their note: </span>
          {candidate.note}
        </p>
      )}

      {/* ── Self-tape ── */}
      <FormField label="Self-tape" plainLabel>
        {selfTapes.isLoading ? (
          <span className="flex items-center gap-2 text-[13px] text-muted">
            <Spinner />
            Opening the private tape…
          </span>
        ) : selfTapes.error ? (
          <FormError>
            {errorMessage(selfTapes.error, 'Could not open this tape')}
          </FormError>
        ) : tape ? (
          <div className="flex flex-col gap-2">
            <video
              // CHG‑17 : le player ne propose pas de télécharger la vidéo.
              controlsList="nodownload noplaybackrate noremoteplayback"
              disablePictureInPicture
              onContextMenu={(event) => event.preventDefault()}
              src={tape.url}
              controls
              preload="metadata"
              className="w-full rounded-btn border border-line bg-black"
              onPlay={() => {
                watched.current.plays += 1
                // Revenir sur une tape déjà lue est un signal en soi : c'est le
                // geste d'une équipe qui hésite, pas celui d'un premier tri.
                if (watched.current.plays > 1) {
                  engagement.mutate({
                    applicationId: candidate.application_id,
                    kind: 'AUDITION_REWATCHED',
                  })
                }
              }}
              onTimeUpdate={(event) => {
                if (watched.current.completed) return
                const video = event.currentTarget
                if (!video.duration || !Number.isFinite(video.duration)) return
                const progress = video.currentTime / video.duration
                // 90 % plutôt que `onEnded` : personne ne regarde la fin d'une
                // self-tape, et `ended` ne part pas si on ferme la fiche sur
                // les dernières secondes.
                if (progress < 0.9) return
                watched.current.completed = true
                engagement.mutate({
                  applicationId: candidate.application_id,
                  kind: 'AUDITION_COMPLETED',
                  progress,
                })
              }}
            />
            {tape.check && <TapeCheckCard check={tape.check} />}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[12px] text-muted">
              <span>Sent {relativeTime(tape.submittedAt)}</span>
              {tapeDuration && <span className="font-mono">{tapeDuration}</span>}
              {tape.bytes && <span>{formatBytes(tape.bytes)}</span>}
              {(selfTapes.data?.length ?? 0) > 1 && (
                <span>{(selfTapes.data?.length ?? 0) - 1} earlier take(s) replaced</span>
              )}
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-2.5">
            <EmptyState
              compact
              icon={<Film className="h-4 w-4" />}
              title="No self-tape yet"
              description="They applied without a tape — you can ask them for one."
            />
            {onMessage && (
              <Button
                variant="secondary"
                size="sm"
                icon={<MessageSquare className="h-4 w-4" />}
                onClick={onMessage}
              >
                Ask for a self-tape
              </Button>
            )}
          </div>
        )}
      </FormField>

      {/* ── Team vote ── */}
      {!solo && (
      <FormField label="Right for the role?" plainLabel>
        {!mayReview ? (
          <p className="text-[13px] text-muted">
            Your role on this casting is Viewer: you can watch and comment, not rate.
          </p>
        ) : (
          <>
            {/* Trois choix, trois colonnes : au pouce, une grille vaut mieux
                qu'un retour à la ligne 2+1. */}
            <div className="grid grid-cols-3 gap-2 sm:flex sm:flex-wrap">
              {VOTES.map((vote) => {
                const Icon = vote.icon
                const active = myVote === vote.value
                return (
                  <button
                    key={vote.value}
                    type="button"
                    onClick={() =>
                      run(async () => {
                        await mutations.vote.mutateAsync({
                          applicationId: candidate.application_id,
                          vote: vote.value,
                          comment: voteComment.trim() || null,
                        })
                        setVoteComment('')
                      }, 'Could not save your vote')
                    }
                    className={cn(
                      'inline-flex items-center justify-center gap-1.5 rounded-field border px-2 py-2.5 text-[13px] font-semibold transition-colors sm:gap-2 sm:px-3.5 sm:text-[14px]',
                      active ? 'border-ink bg-ink text-white' : 'border-line bg-card hover:bg-paper',
                    )}
                  >
                    <Icon className={cn('h-4 w-4', !active && vote.tone)} />
                    {vote.label}
                  </button>
                )
              })}
            </div>

            <input
              value={voteComment}
              onChange={(event) => setVoteComment(event.target.value)}
              aria-label="Reason for your vote"
              placeholder="Add a reason (optional) — it is saved with your vote"
              className="mt-2 h-10 w-full rounded-field border border-line bg-card px-3 text-[13px] text-ink outline-none placeholder:text-muted/70 focus:border-ink/30"
            />
          </>
        )}

        {/* Who reviewed, and who the team is still waiting on. */}
        <div className="mt-3 flex flex-col gap-2">
          <span className="text-[12px] font-semibold text-muted">
            {votedCount} of {teamCount} teammate{teamCount === 1 ? '' : 's'} reviewed
          </span>
          <ul className="flex flex-wrap gap-2">
            {teamReviews.map(({ id, name, avatarUrl, review }) => (
              <li
                key={id}
                className={cn(
                  'inline-flex max-w-full items-center gap-1.5 rounded-full px-2.5 py-1 text-[12px]',
                  review ? 'bg-paper text-ink' : 'border border-dashed border-line text-muted',
                )}
                title={review?.comment ?? undefined}
              >
                <Avatar src={avatarUrl ?? undefined} name={name} size="xs" />
                <span className="truncate">{name}</span>
                <span className="shrink-0 font-semibold">
                  {review ? `· ${VOTES.find((vote) => vote.value === review.vote)?.label}` : '· not rated'}
                </span>
              </li>
            ))}
          </ul>

          {reviewsWithComment.length > 0 && (
            <ul className="flex flex-col gap-1.5">
              {reviewsWithComment.map((review) => (
                <li key={`why-${review.id}`} className="text-[12.5px] text-muted">
                  <span className="font-semibold text-ink">
                    {[review.reviewer?.first_name, review.reviewer?.last_name]
                      .filter(Boolean)
                      .join(' ') || 'Teammate'}
                    :
                  </span>{' '}
                  {review.comment}
                </li>
              ))}
            </ul>
          )}
        </div>
      </FormField>
      )}

      {callbackOpen && (
        <RequestCallbackModal
          applicationId={candidate.application_id}
          talentName={candidate.name ?? 'this talent'}
          onClose={() => setCallbackOpen(false)}
        />
      )}

      {/* ── Make the call for the team (Production Spec, S‑15) ── */}
      {(calls.length > 0 || mayRevert) && (
        <FormField label="Make the call for the team" plainLabel>
          <p className="mb-2 text-[12.5px] text-muted">This moves the candidate for everyone on the team.</p>
          <div className="flex flex-wrap gap-2">
            {calls.map((call) => (
              <Button
                key={call.status}
                size="sm"
                variant={call.status === 'not_selected' ? 'secondary' : 'primary'}
                disabled={mutations.setApplicationStatus.isPending}
                onClick={() => {
                  if (call.status === 'callback') return setCallbackOpen(true)
                  if (call.status === 'cast' && !confirmCast) return setConfirmCast(true)
                  setConfirmCast(false)
                  void run(
                    () => mutations.setApplicationStatus.mutateAsync({ applicationId: candidate.application_id, status: call.status }),
                    'Could not change the status',
                  )
                }}
              >
                {call.status === 'cast' && confirmCast ? 'Confirm: cast' : call.label}
              </Button>
            ))}
            {mayRevert && (
              <Button
                size="sm"
                variant="ghost"
                disabled={mutations.setApplicationStatus.isPending}
                onClick={() =>
                  void run(
                    () => mutations.setApplicationStatus.mutateAsync({ applicationId: candidate.application_id, status: 'under_review' }),
                    'Could not undo this decision',
                  )
                }
              >
                Undo: back to In review
              </Button>
            )}
          </div>
          <p className="mt-1.5 text-[12px] text-muted">
            Ratings, labels and comments stay inside your team. A pass is told to the talent only when the project ends.
          </p>
        </FormField>
      )}

      {callbackOpen && (
        <RequestCallbackModal
          applicationId={candidate.application_id}
          talentName={candidate.name ?? 'this talent'}
          onClose={() => setCallbackOpen(false)}
        />
      )}

      {/* L'avis de l'IA vient **après** le vote et la décision.
          Deux raisons, et la seconde compte plus que la première :
            · sur un téléphone, il fallait faire défiler une analyse entière
              avant d'atteindre les boutons — l'action principale était enterrée ;
            · le cahier des charges dit que l'IA reste assistive. Lire une note
              chiffrée avant de se prononcer, c'est se laisser influencer par
              elle. On regarde, on tranche, puis on confronte. */}
      {tape && (
        <AiTapeReview
          selfTapeId={tape.id}
          tapeUrl={tape.url}
          role={role ?? null}
          canRequest={mayReview}
        />
      )}

      {/* ── Notes ── */}
      <FormField label="Team notes — internal" htmlFor="candidate-note" plainLabel>
        <TextArea
          id="candidate-note"
          rows={2}
          disabled={!mayNote}
          placeholder={
            mayNote
              ? 'What you want the team to know. The actor never sees this.'
              : 'Your role cannot add notes.'
          }
          value={note}
          onChange={(event) => setNote(event.target.value)}
        />
        <div className="mt-2 flex justify-end">
          <Button
            size="sm"
            disabled={!mayNote || !note.trim() || mutations.addNote.isPending}
            icon={
              mutations.addNote.isPending ? <Spinner /> : <MessageSquare className="h-3.5 w-3.5" />
            }
            onClick={() =>
              run(async () => {
                await mutations.addNote.mutateAsync({
                  applicationId: candidate.application_id,
                  body: note,
                })
                setNote('')
              }, 'Could not save your note')
            }
          >
            Add note
          </Button>
        </div>

        {(notes.data ?? []).length > 0 && (
          <ul className="mt-2 flex flex-col gap-2">
            {(notes.data ?? []).map((item) => (
              <li key={item.id} className="rounded-field bg-paper p-3">
                <div className="flex items-center gap-2">
                  <Avatar
                    src={item.author?.avatar_url ?? undefined}
                    name={[item.author?.first_name, item.author?.last_name]
                      .filter(Boolean)
                      .join(' ')}
                    size="xs"
                  />
                  <span className="text-[12px] font-semibold text-ink">
                    {[item.author?.first_name, item.author?.last_name].filter(Boolean).join(' ')}
                  </span>
                  {item.author?.job_title && <span className="text-[11px] text-muted">{item.author.job_title}</span>}
                  <span className="text-[11px] text-muted">{relativeTime(item.created_at)}</span>
                </div>
                <p className="mt-1.5 text-[13px] text-ink/90">{item.body}</p>
              </li>
            ))}
          </ul>
        )}
      </FormField>

      <div className="flex flex-wrap items-center justify-end gap-2">
        {onMessage && (
          <Button
            variant="secondary"
            size="sm"
            icon={<MessageSquare className="h-4 w-4" />}
            onClick={onMessage}
          >
            Message {candidate.name.split(' ')[0]}
          </Button>
        )}
        <Button variant="secondary" size="sm" icon={<Check className="h-4 w-4" />} onClick={onClose}>
          Done
        </Button>
      </div>
    </EditModal>
  )
}
