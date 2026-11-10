import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ArrowLeft, Download, LayoutGrid, Play, Search, X } from 'lucide-react'
import { Button, FormError } from '@/components/ui'
import { Skeleton } from '@/components/Skeleton'
import { EmptyState } from '@/components/EmptyState'
import { useToast } from '@/components/Toast'
import { useAuth } from '@/features/auth/AuthProvider'
import { useCurrentOrganization, useOrgMembers } from '@/features/organizations/queries'
import { useAssign, useAssignments } from '@/features/review/assignments'
import { useCandidatesForRoles, useOrgCasting } from '@/features/studio/queries'
import { useIntelligenceFeed } from '@/features/intelligence/queries'
import { BAND_DESCRIPTION, BAND_LABEL, explainReason } from '@/features/intelligence/reasons'
import { ReviewCard } from '@/features/review/ReviewCard'
import { ReviewRow } from '@/features/review/ReviewRow'
import { ViewToggle } from '@/features/review/ViewToggle'
import { useReviewView } from '@/features/review/viewMode'
import { WatchMode, type WallAction } from '@/features/review/WatchMode'
import { SortControl } from '@/features/review/SortControl'
import { useWallMutations, useWallRoles } from '@/features/wall/queries'
import { useBatchStatus, useMySeen, useMyVotes, useQueueTapes } from '@/features/review/queries'
import { useApplicationLabels, useLabelMutations, useOrgLabels } from '@/features/review/labels'
import {
  DEFAULT_DIR,
  isDecided as isDecidedStatus,
  buildQueue,
  matchesProgress,
  progress,
  reviewState,
  sortQueue,
  toCsv,
  type ProgressFilter,
  type QueueItem,
  type SortDir,
  type SortMode,
} from '@/features/review/sort'
import { CandidateReviewModal } from '@/studio/CandidateReviewModal'
import { can } from '@/lib/access'
import { APPLICATION_STATUS_LABEL } from '@/lib/format'
import { errorMessage } from '@/lib/supabase'
import { cn } from '@/lib/cn'
import type { ApplicationStatus, AttentionBand, ReviewLabelRow, ReviewLabelTone } from '@/types/database'

const PAGE = 48
const MOVE_TO: ApplicationStatus[] = ['under_review', 'shortlisted', 'offer', 'cast', 'not_selected']
const BANDS = Object.fromEntries(
  (['priority', 'discovery', 'all'] as AttentionBand[]).map((band) => [band, { title: BAND_LABEL[band], description: BAND_DESCRIPTION[band] }]),
) as Record<AttentionBand, { title: string; description: string }>

/**
 * Audition Review Queue™ — See who matters first.
 *
 * Toutes les auditions d'un casting (ou d'un rôle), en cartes jouables. Par
 * défaut l'Intelligence Feed™ ordonne l'attention ; la date, le nom et le rôle
 * sont à un clic, sans jamais rien masquer. On regarde, on juge, on décide —
 * seul ou en lot — et chaque geste nourrit la mémoire de l'équipe.
 */
export function ReviewQueuePage() {
  const { castingId } = useParams()
  const [params, setParams] = useSearchParams()
  const toast = useToast()
  const { profile } = useAuth()
  const { organization } = useCurrentOrganization(profile?.id)
  const mayReview = can(organization?.role, 'candidate:review')
  const mayDecide = can(organization?.role, 'candidate:decide')

  const casting = useOrgCasting(castingId)
  const navigate = useNavigate()
  const location = useLocation()
  const projectId = casting.data?.project_id
  const wallRoles = useWallRoles(projectId)
  const wallSelect = useWallMutations(projectId).select
  const mayPlace = can(organization?.role, 'wall:select')
  const roles = casting.data?.roles ?? []
  const roleIds = roles.map((role) => role.id)
  const candidates = useCandidatesForRoles(roleIds)
  const feed = useIntelligenceFeed(castingId)
  const batch = useBatchStatus()

  // L'état de la file vit dans l'URL : un lien partagé ouvre la même vue.
  const roleId = params.get('role') ?? 'all'
  const singleRole = roleId !== 'all'
  const rawSort = (params.get('sort') as SortMode) ?? 'intelligence'
  const sort: SortMode = singleRole && rawSort === 'role' ? 'intelligence' : rawSort
  const dir = ((params.get('dir') as SortDir) ?? DEFAULT_DIR[sort]) as SortDir
  const show = (params.get('show') as ProgressFilter) ?? 'all'
  const setParam = (key: string, value: string | null) => {
    const next = new URLSearchParams(params)
    if (value === null) next.delete(key)
    else next.set(key, value)
    if (key === 'sort') next.delete('dir')
    setParams(next, { replace: true })
  }

  const [query, setQuery] = useState('')
  const [limit, setLimit] = useState(PAGE)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [watching, setWatching] = useState<number | null>(null)
  const [reviewing, setReviewing] = useState<QueueItem | null>(null)
  const [localSeen, setLocalSeen] = useState<Set<string>>(new Set())
  const [confirmPass, setConfirmPass] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [view, setView] = useReviewView()
  const toggleSelected = useCallback(
    (id: string) =>
      setSelected((current) => {
        const next = new Set(current)
        if (next.has(id)) next.delete(id)
        else next.add(id)
        return next
      }),
    [],
  )
  // La position de revue : l'audition « sous le curseur », gardée d'une vue à l'autre.
  const [cursor, setCursor] = useState<string | null>(null)
  const rowRefs = useRef(new Map<string, HTMLDivElement>())

  const all = useMemo(() => buildQueue(candidates.data ?? [], feed.data), [candidates.data, feed.data])
  const inRole = useMemo(() => (singleRole ? all.filter((item) => item.role_id === roleId) : all), [all, roleId, singleRole])
  const ids = useMemo(() => inRole.map((item) => item.application_id), [inRole])
  const seenQuery = useMySeen(profile?.id, ids)
  const votes = useMyVotes(profile?.id, ids)
  const seen = useMemo(() => new Set([...(seenQuery.data ?? []), ...localSeen]), [seenQuery.data, localSeen])
  const orgLabels = useOrgLabels(organization?.id)
  const applied = useApplicationLabels(ids)
  const labelMutations = useLabelMutations(organization?.id, profile?.id)
  const labelId = params.get('label')
  const assignedFilter = params.get('assigned')
  const members = useOrgMembers(organization?.id)
  const assignments = useAssignments(ids)
  const assign = useAssign(profile?.id)
  // Les membres à qui on peut confier une audition : actifs, et pas viewer.
  const reviewers = useMemo(
    () =>
      (members.data ?? [])
        .filter((member) => member.status === 'active' && member.role !== 'viewer')
        .map((member) => ({
          id: member.profile_id,
          name: [member.profile?.first_name, member.profile?.last_name].filter(Boolean).join(' ') || 'Member',
          avatar: member.profile?.avatar_url ?? undefined,
        })),
    [members.data],
  )
  const reviewerById = useMemo(() => new Map(reviewers.map((reviewer) => [reviewer.id, reviewer])), [reviewers])
  // Un responsable attribue à tout le monde ; un membre, à lui-même seulement.
  const assignOptions = mayDecide ? reviewers : reviewers.filter((reviewer) => reviewer.id === profile?.id)
  const assigneeOf = (applicationId: string) => {
    const id = assignments.data?.[applicationId]
    if (!id) return null
    const reviewer = reviewerById.get(id)
    return { name: reviewer?.name ?? 'A teammate', avatar: reviewer?.avatar, isMe: id === profile?.id }
  }
  const labelsById = useMemo(() => new Map((orgLabels.data ?? []).map((label) => [label.id, label])), [orgLabels.data])
  const labelled = useMemo(
    () => new Set(Object.entries(applied.data ?? {}).filter(([, list]) => list.length > 0).map(([id]) => id)),
    [applied.data],
  )
  const labelsOf = (applicationId: string): ReviewLabelRow[] =>
    (applied.data?.[applicationId] ?? []).map((id) => labelsById.get(id)).filter((label): label is ReviewLabelRow => Boolean(label))

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return inRole.filter(
      (item) =>
        matchesProgress(item, show, seen, labelled) &&
        (!needle || item.name.toLowerCase().includes(needle)) &&
        (!labelId || (applied.data?.[item.application_id] ?? []).includes(labelId)) &&
        (!assignedFilter ||
          (assignedFilter === 'none'
            ? !assignments.data?.[item.application_id]
            : assignments.data?.[item.application_id] === (assignedFilter === 'me' ? profile?.id : assignedFilter))),
    )
  }, [inRole, show, seen, labelled, query, labelId, applied.data, assignedFilter, assignments.data, profile?.id])
  const sections = useMemo(() => sortQueue(filtered, sort, dir, BANDS), [filtered, sort, dir])
  const ordered = useMemo(() => sections.flatMap((section) => section.items), [sections])

  // Les cartes affichées (pagination) : seules leurs tapes sont signées.
  const visibleIds = useMemo(() => new Set(ordered.slice(0, limit).map((item) => item.application_id)), [ordered, limit])
  const tapes = useQueueTapes([...visibleIds])
  const stats = progress(inRole, seen, labelled)

  // Changer de vue ne perd pas sa place : on revient à l'audition en cours.
  const lastView = useRef(view)
  useEffect(() => {
    if (lastView.current === view) return
    lastView.current = view
    if (!cursor) return
    requestAnimationFrame(() => document.getElementById(`audition-${cursor}`)?.scrollIntoView({ block: 'center' }))
  }, [view, cursor])

  const decideOne = useCallback(
    async (item: QueueItem, status: ApplicationStatus) => {
      setError(null)
      const result = await batch.mutateAsync({ ids: [item.application_id], status })
      if (result.failed.length) setError(`${item.name} could not be updated.`)
      else toast(`${item.name} → ${APPLICATION_STATUS_LABEL[status]}`)
    },
    [batch, toast],
  )

  // Clavier (vue List) : ↑↓ ou J K pour avancer, Entrée pour regarder, X pour sélectionner, S pour shortlister.
  useEffect(() => {
    if (view !== 'list' || watching !== null || reviewing) return
    const visible = ordered.slice(0, limit)
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      if (target && (/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) || target.isContentEditable)) return
      if (event.metaKey || event.ctrlKey || event.altKey || visible.length === 0) return
      const index = cursor ? visible.findIndex((item) => item.application_id === cursor) : -1
      const go = (next: number) => {
        const item = visible[Math.max(0, Math.min(visible.length - 1, next))]
        setCursor(item.application_id)
        const row = rowRefs.current.get(item.application_id)
        row?.focus({ preventScroll: true })
        row?.scrollIntoView({ block: 'nearest' })
      }
      const key = event.key.toLowerCase()
      if (key === 'arrowdown' || key === 'j') {
        event.preventDefault()
        go(index + 1)
      } else if (key === 'arrowup' || key === 'k') {
        event.preventDefault()
        go(index < 0 ? 0 : index - 1)
      } else if (index >= 0 && key === 'enter') {
        if (target?.tagName === 'BUTTON' && target.closest('[role=row]') !== rowRefs.current.get(visible[index].application_id)) return
        event.preventDefault()
        setWatching(ordered.indexOf(visible[index]))
      } else if (index >= 0 && key === 'x' && mayReview) {
        event.preventDefault()
        toggleSelected(visible[index].application_id)
      } else if (index >= 0 && key === 's' && mayDecide && !batch.isPending && !isDecidedStatus(visible[index].status)) {
        event.preventDefault()
        void decideOne(visible[index], 'shortlisted')
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [view, watching, reviewing, ordered, limit, cursor, mayReview, mayDecide, batch.isPending, decideOne])

  const loading = casting.isLoading || (roleIds.length > 0 && candidates.isLoading)
  if (loading) {
    return (
      <div className="flex flex-col gap-4">
        <Skeleton className="h-24" />
        <Skeleton className="h-96" />
      </div>
    )
  }
  if (!casting.data) {
    return <FormError>{errorMessage(casting.error, 'This casting is not available.')}</FormError>
  }

  // The Wall™ : la file est l'endroit où l'on choisit, le mur celui où le choix se voit.
  const fromWall = Boolean((location.state as { fromWall?: boolean } | null)?.fromWall) || params.has('wall')
  const wallUrl = `/studio/projects/${casting.data.project_id}/wall`
  const backToWall = () => {
    if ((location.state as { fromWall?: boolean } | null)?.fromWall) navigate(-1)
    else navigate(wallUrl)
  }
  const wallCard = (roleKey: string) => wallRoles.data?.find((row) => row.role_id === roleKey)
  const wall: WallAction | undefined =
    mayPlace && wallRoles.data
      ? {
          status: (item) => {
            const card = wallCard(item.role_id)
            if (!card?.application_id) return { state: 'none', actorName: null }
            return { state: card.application_id === item.application_id ? 'on' : 'other', actorName: card.actor_name }
          },
          canPlace: (item) => item.has_self_tape && !['draft', 'withdrawn'].includes(item.status),
          onPlace: async (item) => {
            setError(null)
            try {
              await wallSelect.mutateAsync({ roleId: item.role_id, applicationId: item.application_id, actorName: item.name })
              toast(`${item.name} placed on the Wall as ${item.role_name}`)
            } catch (placeError) {
              setError(errorMessage(placeError, 'This audition could not be placed on the Wall'))
            }
          },
          busy: wallSelect.isPending,
        }
      : undefined
  const focusRole = singleRole ? roles.find((role) => role.id === roleId) : undefined
  const focusCard = focusRole ? wallCard(focusRole.id) : undefined

  const counts = { all: stats.total, unseen: stats.unseen, seen: stats.seen, waiting: stats.waiting, decided: stats.decided }
  const selectedItems = ordered.filter((item) => selected.has(item.application_id))
  const toggle = toggleSelected
  const firstUnseen = ordered.findIndex((item) => reviewState(item, seen, labelled) === 'unseen')

  function exportCsv(items: QueueItem[]) {
    const csv = toCsv(
      items,
      (item) => (item.feed?.reasons ?? []).map(explainReason).join(' | '),
      (item) => labelsOf(item.application_id).map((label) => label.name).join(' | '),
    )
    const blob = new Blob([`﻿${csv}`], { type: 'text/csv;charset=utf-8' })
    const link = document.createElement('a')
    link.href = URL.createObjectURL(blob)
    link.download = `${casting.data?.title ?? 'auditions'} — review queue.csv`.replace(/[/\\?%*:|"<>]/g, '-')
    link.click()
    URL.revokeObjectURL(link.href)
  }

  async function setLabel(applicationIds: string[], label: ReviewLabelRow, on: boolean) {
    setError(null)
    try {
      await labelMutations.set.mutateAsync({ applicationIds, labelId: label.id, on })
    } catch (labelError) {
      setError(errorMessage(labelError, 'Could not update the label'))
    }
  }

  async function createAndSet(applicationIds: string[], name: string, tone: ReviewLabelTone) {
    setError(null)
    try {
      const label = await labelMutations.create.mutateAsync({ name, tone })
      await labelMutations.set.mutateAsync({ applicationIds, labelId: label.id, on: true })
      return label
    } catch (labelError) {
      setError(errorMessage(labelError, 'Could not create the label'))
      return null
    }
  }

  async function assignTo(applicationIds: string[], assigneeId: string | null) {
    setError(null)
    try {
      await assign.mutateAsync({ applicationIds, assigneeId })
      const who = assigneeId ? reviewerById.get(assigneeId)?.name ?? 'a teammate' : null
      toast(
        who
          ? `${applicationIds.length} audition${applicationIds.length > 1 ? 's' : ''} assigned to ${assigneeId === profile?.id ? 'you' : who}`
          : 'Unassigned',
      )
    } catch (assignError) {
      setError(errorMessage(assignError, 'Could not assign these auditions'))
    }
  }

  async function applyBatch(status: ApplicationStatus) {
    setError(null)
    setConfirmPass(false)
    const result = await batch.mutateAsync({ ids: selectedItems.map((item) => item.application_id), status })
    if (result.failed.length) {
      setError(`${result.failed.length} audition${result.failed.length > 1 ? 's' : ''} could not be updated.`)
      setSelected(new Set(result.failed))
    } else {
      toast(`${result.done} audition${result.done > 1 ? 's' : ''} → ${APPLICATION_STATUS_LABEL[status]}`)
      setSelected(new Set())
    }
  }

  return (
    <div className="flex flex-col gap-5 pb-28">
      {fromWall && (
        <div className="flex flex-col gap-3 rounded-[20px] border border-line bg-card px-4 py-3 shadow-card sm:flex-row sm:items-center sm:justify-between">
          <div className="flex min-w-0 items-center gap-3">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gold/20 text-ink">
              <LayoutGrid className="h-4 w-4" aria-hidden />
            </span>
            <p className="min-w-0 text-[13.5px] leading-snug text-ink">
              {focusRole ? (
                <>
                  <span className="font-semibold">Choosing an actor for {focusRole.name}.</span>{' '}
                  <span className="text-muted">
                    {focusCard?.application_id
                      ? `${focusCard.actor_name} is on the card now.`
                      : 'The card is empty.'}{' '}
                    {mayPlace ? 'Watch an audition, then Place on Wall (W).' : ''}
                  </span>
                </>
              ) : (
                <span className="font-semibold">Opened from The Wall™.</span>
              )}
            </p>
          </div>
          <Button variant="secondary" size="sm" icon={<ArrowLeft className="h-3.5 w-3.5" />} onClick={backToWall} className="shrink-0">
            Back to The Wall
          </Button>
        </div>
      )}

      <div>
        <Link
          to={`/studio/casting/${castingId}`}
          className="-ml-2 inline-flex h-9 items-center gap-1.5 rounded-btn px-2 text-sm font-medium text-muted transition-colors hover:bg-ink/5 hover:text-ink"
        >
          <ArrowLeft className="h-4 w-4" />
          {casting.data.project?.title ?? casting.data.title}
        </Link>
        <div className="mt-2 flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <p className="text-label font-semibold uppercase tracking-label text-muted">Audition Review Queue™ · See who matters first</p>
            <div className="mt-1 flex flex-wrap items-center gap-3">
              <h1 className="font-display text-[1.9rem] font-extrabold tracking-[-0.025em] text-ink sm:text-[2.3rem]">
                Auditions — {focusRole?.name ?? casting.data.title}
              </h1>
              <span className="rounded-full border border-line bg-card px-3 py-1 text-[13px] font-semibold tabular-nums text-ink">
                {inRole.length.toLocaleString('en-US')} submission{inRole.length === 1 ? '' : 's'}
              </span>
            </div>
          </div>
          {firstUnseen >= 0 && (
            <Button variant="premium" icon={<Play className="h-4 w-4 fill-current" />} onClick={() => setWatching(firstUnseen)}>
              Watch from the first unseen
            </Button>
          )}
        </div>
      </div>

      {/* Rôles */}
      {roles.length > 1 && (
        <div className="flex flex-wrap gap-2">
          {[{ id: 'all', name: 'All roles' }, ...roles].map((role) => {
            const count = role.id === 'all' ? all.length : all.filter((item) => item.role_id === role.id).length
            const active = roleId === role.id
            return (
              <button
                key={role.id}
                type="button"
                onClick={() => {
                  setParam('role', role.id === 'all' ? null : role.id)
                  setSelected(new Set())
                }}
                className={cn(
                  'rounded-full border px-3.5 py-1.5 text-[13px] font-semibold transition-colors',
                  active ? 'border-ink bg-ink text-white' : 'border-line bg-card text-ink hover:border-ink/30',
                )}
              >
                {role.name} <span className={active ? 'text-white/60' : 'text-muted'}>{count}</span>
              </button>
            )
          })}
        </div>
      )}

      {/* Barre de tri et progression */}
      <div className="flex flex-col gap-3 rounded-card border border-line bg-card p-3.5 shadow-card">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
          <div className="flex min-w-0 flex-1 flex-col gap-3 sm:flex-row sm:items-start sm:gap-6">
            <ViewToggle view={view} onView={setView} />
            <div className="min-w-0 flex-1">
            <SortControl
              sort={sort}
              dir={dir}
              withRole={!singleRole && roles.length > 1}
              onSort={(mode) => setParam('sort', mode === 'intelligence' ? null : mode)}
              onFlip={() => setParam('dir', dir === 'asc' ? 'desc' : 'asc')}
            />
            </div>
          </div>
          <label className="relative w-full lg:w-56">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Find an actor"
              aria-label="Find an actor"
              className="h-9 w-full rounded-btn border border-line bg-paper pl-9 pr-3 text-[13.5px] outline-none focus:border-ink/30"
            />
          </label>
        </div>

        <div className="h-px bg-line" />

        <div className="flex flex-wrap items-center gap-2">
          <span className="text-label font-semibold uppercase tracking-label text-muted">Show</span>
          {(['all', 'unseen', 'seen', 'waiting', 'decided'] as ProgressFilter[]).map((key) => (
            <button
              key={key}
              type="button"
              onClick={() => setParam('show', key === 'all' ? null : key)}
              className={cn(
                'rounded-full border px-3 py-1 text-[12.5px] font-semibold capitalize transition-colors',
                show === key ? 'border-ink bg-ink text-white' : 'border-line text-ink hover:border-ink/30',
              )}
            >
              {key} <span className={show === key ? 'text-white/60' : 'text-muted'}>{counts[key]}</span>
            </button>
          ))}
          <select
            aria-label="Filter by assignee"
            value={assignedFilter ?? ''}
            onChange={(event) => setParam('assigned', event.target.value || null)}
            className={cn(
              'h-8 rounded-full border px-3 text-[12.5px] font-semibold',
              assignedFilter ? 'border-ink bg-ink text-white' : 'border-line bg-card text-ink',
            )}
          >
            <option value="">Anyone</option>
            <option value="me">Assigned to me</option>
            <option value="none">Unassigned</option>
            {reviewers
              .filter((reviewer) => reviewer.id !== profile?.id)
              .map((reviewer) => (
                <option key={reviewer.id} value={reviewer.id}>
                  Assigned to {reviewer.name}
                </option>
              ))}
          </select>
          {(orgLabels.data ?? []).length > 0 && (
            <select
              aria-label="Filter by label"
              value={labelId ?? ''}
              onChange={(event) => setParam('label', event.target.value || null)}
              className={cn(
                'h-8 rounded-full border px-3 text-[12.5px] font-semibold',
                labelId ? 'border-ink bg-ink text-white' : 'border-line bg-card text-ink',
              )}
            >
              <option value="">Any label</option>
              {(orgLabels.data ?? []).map((label) => (
                <option key={label.id} value={label.id}>
                  {label.name}
                </option>
              ))}
            </select>
          )}
          {/* Progression personnelle de la revue */}
          {stats.total > 0 && (
            <div className="ml-auto flex min-w-[180px] flex-1 items-center gap-2 sm:max-w-xs" aria-label="Your review progress">
              <div className="flex h-2 flex-1 overflow-hidden rounded-full bg-line">
                <span className="bg-ink" style={{ width: `${(stats.decided / stats.total) * 100}%` }} />
                <span className="bg-ink/55" style={{ width: `${(stats.waiting / stats.total) * 100}%` }} />
                <span className="bg-ink/25" style={{ width: `${(stats.seen / stats.total) * 100}%` }} />
              </div>
              <span className="whitespace-nowrap text-[12px] text-muted">
                {stats.decided} decided · {stats.waiting} waiting · {stats.seen} seen · {stats.unseen} unseen
              </span>
            </div>
          )}
        </div>
      </div>

      {sort === 'intelligence' && sections.length > 1 && (
        <nav aria-label="Jump to a lane" className="flex flex-wrap items-center gap-2">
          {sections.map((section) => (
            <a
              key={section.key}
              href={`#lane-${section.key}`}
              className={cn(
                'inline-flex items-center gap-2 rounded-full border px-3.5 py-1.5 text-[13px] font-semibold transition-colors',
                section.band === 'discovery' ? 'border-signal-good/30 bg-signal-good-bg text-signal-good hover:border-signal-good' : 'border-line bg-card text-ink hover:border-ink/30',
              )}
            >
              {section.title}
              <span className="tabular-nums opacity-70">{section.items.length}</span>
            </a>
          ))}
          <span className="text-[12.5px] text-muted">Prioritized is not “best” — every lane stays one click away.</span>
        </nav>
      )}

      {error && <FormError>{error}</FormError>}

      {view === 'list' && ordered.length > 0 && (
        <p className="-mb-2 hidden text-[12px] text-muted md:block">
          <kbd className="rounded border border-line bg-card px-1 font-mono text-[11px]">↑</kbd>{' '}
          <kbd className="rounded border border-line bg-card px-1 font-mono text-[11px]">↓</kbd> move ·{' '}
          <kbd className="rounded border border-line bg-card px-1 font-mono text-[11px]">Enter</kbd> watch
          {mayReview && (
            <>
              {' '}· <kbd className="rounded border border-line bg-card px-1 font-mono text-[11px]">X</kbd> select
            </>
          )}
          {mayDecide && (
            <>
              {' '}· <kbd className="rounded border border-line bg-card px-1 font-mono text-[11px]">S</kbd> shortlist
            </>
          )}
        </p>
      )}

      {inRole.length === 0 ? (
        <EmptyState title="No audition yet" description="Submissions appear here as soon as talents apply." />
      ) : ordered.length === 0 ? (
        <EmptyState title="Nothing matches" description="Try another filter — every audition is still here." />
      ) : (
        (() => {
          let shown = 0
          return sections.map((section) => {
            const remaining = Math.max(0, limit - shown)
            const items = section.items.slice(0, remaining)
            shown += items.length
            if (items.length === 0) return null
            return (
              <section key={section.key} id={`lane-${section.key}`} className="flex scroll-mt-24 flex-col gap-3">
                {section.title && (
                  <div className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                    <h2 className="font-display text-[1.25rem] font-extrabold text-ink">{section.title}</h2>
                    <span className="text-[13px] text-muted">
                      {section.items.length} audition{section.items.length > 1 ? 's' : ''}
                      {section.description ? ` · ${section.description}` : ''}
                    </span>
                  </div>
                )}
                {view === 'list' ? (
                  <div role="grid" aria-label={section.title ?? 'Auditions'} className="overflow-hidden rounded-card border border-line bg-card shadow-card">
                    {items.map((item) => (
                      <ReviewRow
                        key={item.application_id}
                        ref={(node) => {
                          if (node) rowRefs.current.set(item.application_id, node)
                          else rowRefs.current.delete(item.application_id)
                        }}
                        item={item}
                        tape={tapes.data?.[item.application_id]}
                        state={reviewState(item, seen, labelled)}
                        myVote={votes.data?.[item.application_id]}
                        selected={selected.has(item.application_id)}
                        selectable={mayReview}
                        active={cursor === item.application_id}
                        showRole={!singleRole && roles.length > 1}
                        showWhy={sort === 'intelligence'}
                        labels={labelsOf(item.application_id)}
                        assignee={assigneeOf(item.application_id)}
                        decide={
                          mayDecide
                            ? {
                                busy: batch.isPending,
                                onShortlist: () => void decideOne(item, 'shortlisted'),
                                onPass: () => void decideOne(item, 'not_selected'),
                              }
                            : null
                        }
                        onToggle={() => toggle(item.application_id)}
                        onFocusRow={() => setCursor(item.application_id)}
                        onOpen={() => {
                          setCursor(item.application_id)
                          setWatching(ordered.indexOf(item))
                        }}
                      />
                    ))}
                  </div>
                ) : (
                <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
                  {items.map((item) => (
                    <ReviewCard
                      key={item.application_id}
                      item={item}
                      active={cursor === item.application_id}
                      tape={tapes.data?.[item.application_id]}
                      state={reviewState(item, seen, labelled)}
                      myVote={votes.data?.[item.application_id]}
                      selected={selected.has(item.application_id)}
                      selectable={mayReview}
                      showRole={!singleRole && roles.length > 1}
                      showWhy={sort === 'intelligence'}
                      labels={labelsOf(item.application_id)}
                      assignee={assigneeOf(item.application_id)}
                      onToggle={() => toggle(item.application_id)}
                      onOpen={() => {
                        setCursor(item.application_id)
                        setWatching(ordered.indexOf(item))
                      }}
                    />
                  ))}
                </div>
                )}
              </section>
            )
          })
        })()
      )}

      {ordered.length > limit && (
        <Button variant="secondary" className="self-center" onClick={() => setLimit((value) => value + PAGE)}>
          Show {Math.min(PAGE, ordered.length - limit)} more · {ordered.length - limit} left
        </Button>
      )}

      {/* Lot : sélection multiple, décision, export */}
      {selected.size > 0 ? (
        <div className="fixed inset-x-3 bottom-4 z-40 mx-auto flex max-w-4xl flex-wrap items-center gap-2 rounded-card bg-ink px-4 py-3 text-white shadow-panel sm:inset-x-6">
          <span className="text-[14px] font-bold">{selected.size} selected</span>
          <button type="button" onClick={() => setSelected(new Set(ordered.map((item) => item.application_id)))} className="text-[12.5px] font-semibold text-white/70 underline-offset-2 hover:underline">
            Select all {ordered.length}
          </button>
          <span className="flex-1" />
          {wall && selectedItems.length === 1 && wall.canPlace(selectedItems[0]) && wall.status(selectedItems[0]).state !== 'on' && (
            <Button
              size="sm"
              variant="premium"
              icon={<LayoutGrid className="h-3.5 w-3.5" />}
              disabled={wall.busy}
              onClick={() => void wall.onPlace(selectedItems[0]).then(() => setSelected(new Set()))}
            >
              Place on Wall
            </Button>
          )}
          {mayDecide && (
            <>
              <Button size="sm" variant="premium" disabled={batch.isPending} onClick={() => void applyBatch('shortlisted')}>
                Shortlist
              </Button>
              {confirmPass ? (
                <Button size="sm" variant="secondary" disabled={batch.isPending} onClick={() => void applyBatch('not_selected')}>
                  Confirm: pass {selected.size}
                </Button>
              ) : (
                <Button size="sm" variant="secondary" onClick={() => setConfirmPass(true)}>
                  Pass
                </Button>
              )}
              <select
                aria-label="Move selected auditions to a status"
                value=""
                disabled={batch.isPending}
                onChange={(event) => event.target.value && void applyBatch(event.target.value as ApplicationStatus)}
                className="h-9 rounded-btn border border-white/20 bg-transparent px-2.5 text-[13px] font-semibold text-white"
              >
                <option value="" className="text-ink">Move to…</option>
                {MOVE_TO.map((status) => (
                  <option key={status} value={status} className="text-ink">
                    {APPLICATION_STATUS_LABEL[status]}
                  </option>
                ))}
              </select>
            </>
          )}
          {mayReview && assignOptions.length > 0 && (
            <select
              aria-label="Assign the selected auditions"
              value=""
              disabled={assign.isPending}
              onChange={(event) => {
                const value = event.target.value
                if (!value) return
                void assignTo(
                  selectedItems.map((item) => item.application_id),
                  value === 'none' ? null : value,
                )
              }}
              className="h-9 rounded-btn border border-white/20 bg-transparent px-2.5 text-[13px] font-semibold text-white"
            >
              <option value="" className="text-ink">Assign to…</option>
              {assignOptions.map((option) => (
                <option key={option.id} value={option.id} className="text-ink">
                  {option.id === profile?.id ? `Me (${option.name})` : option.name}
                </option>
              ))}
              <option value="none" className="text-ink">Unassign</option>
            </select>
          )}
          {mayReview && (
            <select
              aria-label="Label the selected auditions"
              value=""
              disabled={labelMutations.set.isPending || labelMutations.create.isPending}
              onChange={(event) => {
                const value = event.target.value
                if (!value) return
                const ids = selectedItems.map((item) => item.application_id)
                if (value.startsWith('new:')) {
                  const name = window.prompt('Name of the new label')
                  if (name?.trim()) void createAndSet(ids, name, 'neutral').then((label) => label && toast(`“${label.name}” added to ${ids.length}`))
                  return
                }
                const label = labelsById.get(value)
                if (label) void setLabel(ids, label, true).then(() => toast(`“${label.name}” added to ${ids.length}`))
              }}
              className="h-9 rounded-btn border border-white/20 bg-transparent px-2.5 text-[13px] font-semibold text-white"
            >
              <option value="" className="text-ink">Label…</option>
              {(orgLabels.data ?? []).map((label) => (
                <option key={label.id} value={label.id} className="text-ink">
                  {label.name}
                </option>
              ))}
              <option value="new:" className="text-ink">+ New label…</option>
            </select>
          )}
          <Button size="sm" variant="secondary" icon={<Download className="h-3.5 w-3.5" />} onClick={() => exportCsv(selectedItems)}>
            Export
          </Button>
          <button type="button" onClick={() => { setSelected(new Set()); setConfirmPass(false) }} aria-label="Clear selection" className="flex h-9 w-9 items-center justify-center rounded-btn text-white/70 hover:bg-white/10">
            <X className="h-4 w-4" />
          </button>
        </div>
      ) : (
        mayReview && ordered.length > 0 && (
          <button type="button" onClick={() => exportCsv(ordered)} className="inline-flex items-center gap-1.5 self-start text-[13px] font-semibold text-muted hover:text-ink">
            <Download className="h-3.5 w-3.5" /> Export this list (CSV)
          </button>
        )
      )}

      {watching !== null && ordered[watching] && (
        <WatchMode
          items={ordered}
          index={watching}
          onIndex={setWatching}
          onClose={() => {
            const last = ordered[watching]
            if (last) setCursor(last.application_id)
            setWatching(null)
          }}
          onOpenFullReview={(item) => {
            setWatching(null)
            setReviewing(item)
          }}
          onSeen={(id) => setLocalSeen((current) => new Set(current).add(id))}
          labels={orgLabels.data ?? []}
          appliedLabels={new Set(applied.data?.[ordered[watching].application_id] ?? [])}
          labelsBusy={labelMutations.set.isPending || labelMutations.create.isPending}
          onToggleLabel={(applicationId, label, on) => void setLabel([applicationId], label, on)}
          onCreateLabel={(applicationId, name, tone) => void createAndSet([applicationId], name, tone)}
          assigneeId={assignments.data?.[ordered[watching].application_id] ?? null}
          assignOptions={assignOptions}
          onAssign={(applicationId, assigneeId) => void assignTo([applicationId], assigneeId)}
          tapes={tapes.data}
          wall={wall}
        />
      )}

      {reviewing && (
        <CandidateReviewModal
          candidate={reviewing}
          role={roles.find((role) => role.id === reviewing.role_id) ?? null}
          orgId={organization?.id}
          onClose={() => setReviewing(null)}
        />
      )}
    </div>
  )
}
