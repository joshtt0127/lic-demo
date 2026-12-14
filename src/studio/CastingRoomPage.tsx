import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { ArrowLeft, ChevronLeft, ChevronRight, ChevronsLeft, ChevronsRight, Download, LayoutGrid, Play, Printer, Search, X } from 'lucide-react'
import { Button, FormError } from '@/components/ui'
import { Skeleton } from '@/components/Skeleton'
import { EmptyState } from '@/components/EmptyState'
import { useToast } from '@/components/Toast'
import { useAuth } from '@/features/auth/AuthProvider'
import { useCurrentOrganization } from '@/features/organizations/queries'
import { useAssign, useAssignments } from '@/features/review/assignments'
import { useCandidatesForRoles, useOrgCasting } from '@/features/studio/queries'
import { useIntelligenceFeed } from '@/features/intelligence/queries'
import { explainReason } from '@/features/intelligence/reasons'
import { ReviewCard } from '@/features/review/ReviewCard'
import { ReviewRow } from '@/features/review/ReviewRow'
import { BoardView } from '@/features/review/BoardView'
import { ViewToggle } from '@/features/review/ViewToggle'
import { useReviewView } from '@/features/review/viewMode'
import { WatchMode, type WallAction } from '@/features/review/WatchMode'
import { SortControl } from '@/features/review/SortControl'
import type { TeamRating } from '@/features/review/AuditionMeta'
import { useWallMutations, useWallPlacements } from '@/features/wall/queries'
import { useBatchStatus, useQueueTapes } from '@/features/review/queries'
import { useApplicationLabels, useLabelMutations, useOrgLabels } from '@/features/review/labels'
import { DEFAULT_DIR, buildQueue, isIncomplete, parseSortMode, sortQueue, toCsv, type QueueItem, type SortDir } from '@/features/review/sort'
import { ProjectHeader } from '@/features/projects/ProjectHeader'
import { usePlaylistMutations, usePlaylists } from '@/features/review/playlists'
import { useCommentCounts, useProjectAccess, useProjectTeam, useTeamRatings, useTeamViews } from '@/features/projects/access'
import { listTalentContacts } from '@/data/repositories/projectTeam'
import { CandidateReviewModal } from '@/studio/CandidateReviewModal'
import { RequestCallbackModal } from '@/studio/RequestCallbackModal'
import { canEditProject, canRate, isSolo } from '@/lib/access'
import { APPLICATION_STATUS_LABEL, CANDIDATE_STATUSES, candidateStatus, type CandidateStatus } from '@/lib/format'
import { errorMessage } from '@/lib/supabase'
import { cn } from '@/lib/cn'
import type { ApplicationStatus, ReviewLabelRow, ReviewLabelTone } from '@/types/database'

const PAGE_SIZES = [25, 50, 100] as const
const PAGE_SIZE_KEY = 'lic:casting-room:rows'
type RatingFilter = 'yes' | 'maybe' | 'no' | 'none'

function readPageSize(): number {
  try {
    const stored = Number(localStorage.getItem(PAGE_SIZE_KEY))
    return (PAGE_SIZES as readonly number[]).includes(stored) ? stored : 50
  } catch {
    return 50
  }
}

/**
 * The Casting Room (Production Spec, PF4 · S‑14). One screen per casting:
 * pick what to watch and watch it. It replaces the Review Queue, the
 * Submissions page and the Casting console.
 *
 * List and Grid show the same auditions; Board groups them by status and is
 * the only place, with the player, where a status moves. No bulk action, no
 * row, no card ever changes a status.
 */
const MY_SIMULATION = { kind: 'mine' } as const

export function CastingRoomPage() {
  const { castingId } = useParams()
  const [params, setParams] = useSearchParams()
  const toast = useToast()
  const navigate = useNavigate()
  const location = useLocation()
  const { profile } = useAuth()
  const { organization } = useCurrentOrganization(profile?.id)

  const casting = useOrgCasting(castingId)
  const projectId = casting.data?.project_id
  const access = useProjectAccess(projectId).data
  const playlists = usePlaylists(projectId)
  const playlistMutations = usePlaylistMutations(projectId)
  const [newPlaylist, setNewPlaylist] = useState<string | null>(null)
  const team = useProjectTeam(projectId)
  const solo = isSolo(access)

  // CHG‑8, Large team : chaque Reviewer arrive sur sa queue (« Assigned to me »).
  const queueDefaulted = useRef(false)
  useEffect(() => {
    if (queueDefaulted.current || !access) return
    queueDefaulted.current = true
    if (access.mode === 'large_team' && access.role === 'reviewer' && !new URLSearchParams(window.location.search).has('assigned')) {
      setParam('assigned', 'me')
    }
  }, [access]) // eslint-disable-line react-hooks/exhaustive-deps

  // CHG‑8, Large team : un Decider réattribue la queue entière d'un Reviewer.
  const [reassignFrom, setReassignFrom] = useState('')
  const [reassignTo, setReassignTo] = useState('')
  const mayRate = canRate(access)
  // « Place on Wall » pose sur My simulation : jamais un statut, jamais Live.
  const myWall = useWallPlacements(projectId, MY_SIMULATION)
  const wallSelect = useWallMutations(projectId, MY_SIMULATION).select
  const roles = useMemo(() => casting.data?.roles ?? [], [casting.data?.roles])
  const roleIds = roles.map((role) => role.id)
  const candidates = useCandidatesForRoles(roleIds)
  const feed = useIntelligenceFeed(castingId)
  const batch = useBatchStatus()

  // The list state lives in the URL: a shared link opens the same view.
  const roleId = params.get('role') ?? 'all'
  const sort = parseSortMode(params.get('sort'))
  const dir = ((params.get('dir') as SortDir) ?? DEFAULT_DIR[sort]) as SortDir
  const rating = params.get('rating') as RatingFilter | null
  const by = params.get('by')
  const statusFilter = params.get('status') as CandidateStatus | null
  const labelId = params.get('label')
  const playlistId = params.get('playlist')
  const incompleteOnly = params.get('incomplete') === '1'
  const assignedFilter = params.get('assigned')
  // Toujours à partir de l'URL courante : deux filtres posés coup sur coup ne s'écrasent pas.
  const setParam = (key: string, value: string | null) => {
    setParams(
      () => {
        // L'URL réelle : la copie du routeur peut avoir une mise à jour de retard.
        const next = new URLSearchParams(window.location.search)
        if (value === null) next.delete(key)
        else next.set(key, value)
        if (key === 'sort') next.delete('dir')
        return next
      },
      { replace: true },
    )
    setPage(0)
  }

  const [query, setQuery] = useState('')
  const [page, setPage] = useState(0)
  const [pageSize, setPageSizeState] = useState(readPageSize)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [watching, setWatching] = useState<{ items: QueueItem[]; index: number; comments?: boolean } | null>(null)
  const [reviewing, setReviewing] = useState<QueueItem | null>(null)
  const [callbackFor, setCallbackFor] = useState<QueueItem | null>(null)
  const [castFor, setCastFor] = useState<QueueItem | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [view, setView] = useReviewView()
  const [cursor, setCursor] = useState<string | null>(null)
  const rowRefs = useRef(new Map<string, HTMLDivElement>())

  const setPageSize = (size: number) => {
    setPageSizeState(size)
    setPage(0)
    try {
      localStorage.setItem(PAGE_SIZE_KEY, String(size))
    } catch {
      /* private browsing: the size holds for the session */
    }
  }

  const all = useMemo(() => buildQueue(candidates.data ?? [], feed.data), [candidates.data, feed.data])
  const allIds = useMemo(() => all.map((item) => item.application_id), [all])
  const teamRatings = useTeamRatings(allIds)
  // Les labels sont ceux de l'organisation du projet : un Guest d'une autre
  // organisation lit et pose les mêmes que l'équipe (Rules, « Labels »).
  const labelsOrgId = casting.data?.project?.org_id ?? organization?.id
  const orgLabels = useOrgLabels(labelsOrgId)
  const applied = useApplicationLabels(allIds)
  const labelMutations = useLabelMutations(labelsOrgId, profile?.id)
  const assignments = useAssignments(allIds)
  const assign = useAssign(profile?.id)

  // Who can be given an audition: Deciders and Reviewers of this project.
  const raters = useMemo(() => (team.data ?? []).filter((member) => member.role !== 'viewer'), [team.data])
  const memberById = useMemo(() => new Map((team.data ?? []).map((member) => [member.profileId, member])), [team.data])
  // A Decider or a Project Admin assigns anyone; a Reviewer, themselves.
  const assignOptions = (canEditProject(access) ? raters : raters.filter((member) => member.profileId === profile?.id)).map(
    (member) => ({ id: member.profileId, name: member.name }),
  )
  const labelsById = useMemo(() => new Map((orgLabels.data ?? []).map((label) => [label.id, label])), [orgLabels.data])
  const labelsOf = (applicationId: string): ReviewLabelRow[] =>
    (applied.data?.[applicationId] ?? []).map((id) => labelsById.get(id)).filter((label): label is ReviewLabelRow => Boolean(label))

  const ratingsOf = useCallback(
    (item: QueueItem): TeamRating[] | null => {
      if (solo) return null
      const votes = teamRatings.data?.[item.application_id] ?? []
      return raters.map((member) => ({
        profileId: member.profileId,
        name: member.profileId === profile?.id ? 'You' : member.name,
        initials: member.initials,
        vote: votes.find((vote) => vote.reviewerId === member.profileId)?.vote ?? null,
      }))
    },
    [solo, teamRatings.data, raters, profile?.id],
  )

  const inRole = useMemo(() => (roleId === 'all' ? all : all.filter((item) => item.role_id === roleId)), [all, roleId])
  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase()
    return inRole.filter((item) => {
      if (needle && !item.name.toLowerCase().includes(needle)) return false
      if (statusFilter && candidateStatus(item.status) !== statusFilter) return false
      // Rating et By se combinent : « Not rated by You », « Yes by Sarah »…
      if (by) {
        const vote = (teamRatings.data?.[item.application_id] ?? []).find((entry) => entry.reviewerId === by)?.vote ?? null
        if (rating === 'none' ? vote !== null : rating ? vote !== (rating === 'yes' ? 'good' : rating) : vote === null) return false
      } else {
        if (rating === 'yes' && item.good_count === 0) return false
        if (rating === 'maybe' && item.maybe_count === 0) return false
        if (rating === 'no' && item.no_count === 0) return false
        if (rating === 'none' && item.good_count + item.maybe_count + item.no_count > 0) return false
      }
      if (playlistId && !(playlists.data?.find((playlist) => playlist.id === playlistId)?.applicationIds ?? []).includes(item.application_id)) return false
      if (labelId && !(applied.data?.[item.application_id] ?? []).includes(labelId)) return false
      if (incompleteOnly && !isIncomplete(item)) return false
      if (assignedFilter && !solo) {
        const assignee = assignments.data?.[item.application_id]
        if (assignedFilter === 'none' ? assignee : assignee !== (assignedFilter === 'me' ? profile?.id : assignedFilter)) return false
      }
      return true
    })
  }, [inRole, query, statusFilter, rating, by, teamRatings.data, playlistId, playlists.data, labelId, applied.data, incompleteOnly, assignedFilter, solo, assignments.data, profile?.id])
  const sections = useMemo(() => sortQueue(filtered, sort, dir, LANES), [filtered, sort, dir])
  // Le Board range par statut : il montre toutes les auditions filtrées, quel que
  // soit le classement (Intelligence Feed et Discovery se partagent la liste).
  const ordered = useMemo(
    () => (view === 'board' ? sortQueue(filtered, 'date', 'desc', LANES)[0]?.items ?? [] : sections.flatMap((section) => section.items)),
    [sections, view, filtered],
  )
  // CHG‑21 : Intelligence Feed ne montre que les talents connus ; s'il n'y en a
  // pas encore, l'état vide renvoie vers Discovery plutôt que « Nothing matches ».
  const toDiscover = useMemo(
    () => (sort === 'intelligence' ? sortQueue(filtered, 'discovery', dir, LANES).reduce((n, section) => n + section.items.length, 0) : 0),
    [sort, filtered, dir],
  )

  // ?watch=<application> : le Command Center ouvre le player sur une audition précise
  // (un désaccord d'équipe, par exemple). Une seule fois, puis le paramètre s'efface.
  const watchTarget = params.get('watch')
  useEffect(() => {
    if (!watchTarget || watching) return
    const pool = ordered.some((item) => item.application_id === watchTarget) ? ordered : all
    const index = pool.findIndex((item) => item.application_id === watchTarget)
    if (index < 0) return
    setWatching({ items: pool, index })
    setParam('watch', null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [watchTarget, ordered, all])

  const pages = Math.max(1, Math.ceil(ordered.length / pageSize))
  const safePage = Math.min(page, pages - 1)
  const pageItems = useMemo(() => ordered.slice(safePage * pageSize, (safePage + 1) * pageSize), [ordered, safePage, pageSize])
  const shownIds = useMemo(
    () => (view === 'board' ? ordered : pageItems).map((item) => item.application_id),
    [view, ordered, pageItems],
  )
  const tapes = useQueueTapes(view === 'board' ? [] : shownIds)
  const views = useTeamViews(shownIds)
  const comments = useCommentCounts(shownIds)
  const filtering = Boolean(query.trim() || statusFilter || rating || by || labelId || playlistId || incompleteOnly || (assignedFilter && !solo))
  const nameOf = (id: string | null) =>
    id === profile?.id ? 'You' : raters.find((member) => member.profileId === id)?.name ?? 'someone'
  // Rules : « 12 submissions for Harry Wise · rated Yes by Nora · Shortlisted ».
  const RATING_WORD: Record<string, string> = { yes: 'rated Yes', maybe: 'rated Maybe', no: 'rated No', none: 'Not rated' }
  const describedFilters = [
    rating && by ? `${RATING_WORD[rating]} by ${nameOf(by)}` : rating ? RATING_WORD[rating] : by ? `rated by ${nameOf(by)}` : null,
    statusFilter && APPLICATION_STATUS_LABEL[statusFilter],
    assignedFilter && !solo && (assignedFilter === 'none' ? 'Unassigned' : assignedFilter === 'me' ? 'Assigned to me' : `Assigned to ${nameOf(assignedFilter)}`),
    labelId && `Label: ${(orgLabels.data ?? []).find((label) => label.id === labelId)?.name ?? ''}`,
    playlistId && `Playlist: ${(playlists.data ?? []).find((playlist) => playlist.id === playlistId)?.name ?? ''}`,
    incompleteOnly && 'Incomplete',
    query.trim() && `“${query.trim()}”`,
  ].filter(Boolean) as string[]
  // « N new » et « Watch new auditions » : toutes les auditions New du rôle, quel que soit le classement.
  const newAuditions = useMemo(
    () => sortQueue(inRole.filter((item) => item.status === 'submitted'), 'date', 'asc', LANES)[0]?.items ?? [],
    [inRole],
  )
  // Rules : compteurs de nos statuts (filtre Status et barre de progression), sur le rôle choisi.
  const statusCounts = useMemo(() => {
    const counts = Object.fromEntries(CANDIDATE_STATUSES.map((status) => [status, 0])) as Record<CandidateStatus, number>
    for (const item of inRole) {
      const status = candidateStatus(item.status)
      if (status) counts[status] += 1
    }
    return counts
  }, [inRole])

  // Switching view keeps the place: back to the audition in progress.
  const lastView = useRef(view)
  useEffect(() => {
    if (lastView.current === view) return
    lastView.current = view
    if (!cursor) return
    requestAnimationFrame(() => document.getElementById(`audition-${cursor}`)?.scrollIntoView({ block: 'center' }))
  }, [view, cursor])

  // Keyboard (List): ↑↓ or J K to move, Enter to watch, X to select.
  useEffect(() => {
    if (view !== 'list' || watching || reviewing) return
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      if (target && (/^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName) || target.isContentEditable)) return
      if (event.metaKey || event.ctrlKey || event.altKey || pageItems.length === 0) return
      const index = cursor ? pageItems.findIndex((item) => item.application_id === cursor) : -1
      const go = (next: number) => {
        const item = pageItems[Math.max(0, Math.min(pageItems.length - 1, next))]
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
        event.preventDefault()
        setWatching({ items: ordered, index: ordered.indexOf(pageItems[index]) })
      } else if (index >= 0 && key === 'x') {
        event.preventDefault()
        toggleSelected(pageItems[index].application_id)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [view, watching, reviewing, pageItems, ordered, cursor])

  function toggleSelected(id: string) {
    setSelected((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const loading = casting.isLoading || (roleIds.length > 0 && candidates.isLoading)
  if (loading) {
    return (
      <div className="flex flex-col gap-4">
        <Skeleton className="h-24" />
        <Skeleton className="h-96" />
      </div>
    )
  }
  if (!casting.data || !castingId) {
    return <FormError>{errorMessage(casting.error, 'This casting is not available.')}</FormError>
  }

  const projectTitle = casting.data.project?.title ?? casting.data.title
  const fromWall = Boolean((location.state as { fromWall?: boolean } | null)?.fromWall) || params.has('wall')
  const wallBoard = params.get('board')
  const wallUrl = `/studio/projects/${casting.data.project_id}/wall${wallBoard ? `?board=${wallBoard}` : ''}`
  const wallCard = (key: string) => myWall.data?.find((row) => row.role_id === key)
  const wall: WallAction | undefined =
    mayRate && myWall.data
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
  const focusRole = roleId !== 'all' ? roles.find((role) => role.id === roleId) : undefined

  const watch = (item: QueueItem, options: { comments?: boolean } = {}) => {
    setCursor(item.application_id)
    setWatching({ items: ordered, index: ordered.indexOf(item), comments: options.comments })
  }

  async function move(item: QueueItem, to: ApplicationStatus) {
    // A callback is an appointment; a cast is confirmed. Both open their step.
    if (to === 'callback') return setCallbackFor(item)
    if (to === 'cast') return setCastFor(item)
    await setStatus(item, to)
  }

  async function setStatus(item: QueueItem, to: ApplicationStatus) {
    setError(null)
    const result = await batch.mutateAsync({ ids: [item.application_id], status: to })
    if (result.failed.length) setError(`${item.name} could not be moved to ${APPLICATION_STATUS_LABEL[to]}.`)
    else toast(`${item.name} → ${APPLICATION_STATUS_LABEL[to]}`)
  }

  async function exportCsv(items: QueueItem[]) {
    setError(null)
    try {
      const contacts = await listTalentContacts([...new Set(items.map((item) => item.talent_id))])
      const csv = toCsv(
        items,
        (item) => (item.feed?.reasons ?? []).map(explainReason).join(' | '),
        (item) => labelsOf(item.application_id).map((label) => label.name).join(' | '),
        (item) => contacts[item.talent_id] ?? '',
      )
      const blob = new Blob([`﻿${csv}`], { type: 'text/csv;charset=utf-8' })
      const link = document.createElement('a')
      link.href = URL.createObjectURL(blob)
      link.download = `${projectTitle} — The Casting Room.csv`.replace(/[/\\?%*:|"<>]/g, '-')
      link.click()
      URL.revokeObjectURL(link.href)
    } catch (exportError) {
      setError(errorMessage(exportError, 'The list could not be exported'))
    }
  }

  async function addSelectedToPlaylist(value: string) {
    if (!value) return
    setError(null)
    const ids = selectedItems.map((item) => item.application_id)
    try {
      let playlistId = value
      let name = (playlists.data ?? []).find((playlist) => playlist.id === value)?.name ?? ''
      if (value === 'new:') {
        const asked = window.prompt('Name of the new playlist')?.trim()
        if (!asked) return
        const created = await playlistMutations.create.mutateAsync(asked)
        playlistId = created.id
        name = asked
      }
      await playlistMutations.addMany.mutateAsync({ playlistId, applicationIds: ids })
      toast(`${ids.length} added to “${name}”`)
    } catch (playlistError) {
      setError(errorMessage(playlistError, 'Could not add to the playlist'))
    }
  }

  /** Print (Rules) : la liste affichée, avec les contacts de chaque talent. */
  async function printList(items: QueueItem[]) {
    setError(null)
    try {
      const contacts = await listTalentContacts([...new Set(items.map((item) => item.talent_id))])
      const escape = (value: string) => value.replace(/[&<>"]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char] as string)
      const rows = items
        .map(
          (item) =>
            `<tr><td>${escape(item.role_name)}</td><td><strong>${escape(item.name)}</strong></td><td>${escape(APPLICATION_STATUS_LABEL[item.status])}</td><td>${escape(contacts[item.talent_id] ?? '')}</td></tr>`,
        )
        .join('')
      const frame = document.createElement('iframe')
      frame.style.position = 'fixed'
      frame.style.width = '0'
      frame.style.height = '0'
      frame.style.border = '0'
      document.body.appendChild(frame)
      const doc = frame.contentDocument
      if (!doc) throw new Error('Print is not available in this browser')
      doc.open()
      doc.write(`<!DOCTYPE html><html><head><title>${escape(`The Casting Room — ${projectTitle}`)}</title><style>
        body{font:12px/1.4 Inter,system-ui,sans-serif;color:#15140F;margin:24px}
        h1{font-size:18px;margin:0 0 4px} p{color:#6E6A60;margin:0 0 16px}
        table{width:100%;border-collapse:collapse} th,td{text-align:left;padding:6px 8px;border-bottom:1px solid #ECEAE4;vertical-align:top}
        th{font-size:10px;text-transform:uppercase;letter-spacing:.08em;color:#6E6A60}
      </style></head><body><h1>${escape(`The Casting Room — ${projectTitle}`)}</h1><p>${escape(resultSentence(ordered.length, inRole.length, focusRole?.name, filtering, describedFilters))}</p>
      <table><thead><tr><th>Role</th><th>Talent</th><th>Status</th><th>Contact</th></tr></thead><tbody>${rows}</tbody></table></body></html>`)
      doc.close()
      frame.contentWindow?.focus()
      frame.contentWindow?.print()
      setTimeout(() => frame.remove(), 60_000)
    } catch (printError) {
      setError(errorMessage(printError, 'The list could not be printed'))
    }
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
      const who = assigneeId ? memberById.get(assigneeId)?.name ?? 'a teammate' : null
      toast(
        who
          ? `${applicationIds.length} audition${applicationIds.length > 1 ? 's' : ''} assigned to ${assigneeId === profile?.id ? 'you' : who}`
          : 'Unassigned',
      )
    } catch (assignError) {
      setError(errorMessage(assignError, 'Could not assign these auditions'))
    }
  }

  const queueOf = (memberId: string) => all.filter((item) => assignments.data?.[item.application_id] === memberId).map((item) => item.application_id)
  async function reassignQueue() {
    const ids = queueOf(reassignFrom)
    if (!reassignFrom || !reassignTo || ids.length === 0) return
    await assignTo(ids, reassignTo)
    setReassignFrom('')
    setReassignTo('')
  }

  const selectedItems = ordered.filter((item) => selected.has(item.application_id))
  const roleCount = (key: string) => (key === 'all' ? all.length : all.filter((item) => item.role_id === key).length)
  const clearFilters = () => {
    setParams(
      () => {
        const next = new URLSearchParams(window.location.search)
        for (const key of ['rating', 'by', 'status', 'label', 'assigned', 'playlist', 'incomplete']) next.delete(key)
        return next
      },
      { replace: true },
    )
    setQuery('')
    setPage(0)
  }

  return (
    <div className="flex flex-col gap-5 pb-28">
      {fromWall && (
        <div className="flex flex-col gap-3 rounded-[20px] border border-line bg-card px-4 py-3 shadow-card sm:flex-row sm:items-center sm:justify-between">
          <p className="flex min-w-0 items-center gap-3 text-[13.5px] leading-snug text-ink">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-gold/20">
              <LayoutGrid className="h-4 w-4" aria-hidden />
            </span>
            <span>
              <span className="font-semibold">{focusRole ? `Choosing an actor for ${focusRole.name}.` : 'Opened from The Wall.'}</span>{' '}
              {focusRole && <span className="text-muted">Watch an audition, then Place on Wall (W).</span>}
            </span>
          </p>
          <Button variant="secondary" size="sm" icon={<ArrowLeft className="h-3.5 w-3.5" />} onClick={() => navigate(wallUrl)} className="shrink-0">
            Back to The Wall
          </Button>
        </div>
      )}

      <ProjectHeader
        castingId={castingId}
        projectId={casting.data.project_id}
        title={projectTitle}
        posterUrl={casting.data.project?.poster_url}
        subtitle={casting.data.project?.company_name}
      />

      <div className="flex flex-wrap items-end justify-between gap-4">
        <div className="min-w-0">
          <h1 className="font-display text-[1.9rem] font-extrabold tracking-[-0.025em] text-ink sm:text-[2.3rem]">
            The Casting Room — {projectTitle}
          </h1>
          <p className="mt-1 text-[13.5px] text-muted">
            {all.length.toLocaleString('en-US')} submission{all.length === 1 ? '' : 's'} · {all.filter((item) => item.status === 'submitted').length} new
          </p>
        </div>
        {newAuditions.length > 0 && (
          <Button
            variant="premium"
            icon={<Play className="h-4 w-4 fill-current" />}
            onClick={() => setWatching({ items: newAuditions, index: 0 })}
          >
            Watch new auditions
          </Button>
        )}
      </div>

      {/* Roles */}
      {roles.length > 1 && (
        <div className="flex flex-wrap gap-2">
          {[{ id: 'all', name: 'All roles' }, ...roles].map((role) => {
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
                {role.name} <span className={active ? 'text-white/60' : 'text-muted'}>{roleCount(role.id)}</span>
              </button>
            )
          })}
        </div>
      )}

      {/* Casting progress bar (Rules) : nos six statuts, comptés, chacun filtre la liste. */}
      {inRole.length > 0 && (
        <div className="flex flex-col gap-2" aria-label="Casting progress">
          <div className="flex h-2 w-full overflow-hidden rounded-full bg-line">
            {CANDIDATE_STATUSES.map((status) =>
              statusCounts[status] > 0 ? (
                <span
                  key={status}
                  className={PROGRESS_TONE[status]}
                  style={{ width: `${(statusCounts[status] / inRole.length) * 100}%` }}
                  title={`${APPLICATION_STATUS_LABEL[status]} ${statusCounts[status]}`}
                />
              ) : null,
            )}
          </div>
          <div className="flex flex-wrap gap-x-4 gap-y-1 text-[12.5px]">
            {CANDIDATE_STATUSES.map((status) => (
              <button
                key={status}
                type="button"
                onClick={() => setParam('status', statusFilter === status ? null : status)}
                className={cn('inline-flex items-center gap-1.5 hover:text-ink', statusFilter === status ? 'font-semibold text-ink' : 'text-muted')}
              >
                <span className={cn('h-2 w-2 rounded-full', PROGRESS_TONE[status])} aria-hidden />
                {APPLICATION_STATUS_LABEL[status]} <span className="font-semibold text-ink">{statusCounts[status]}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {access?.mode === 'large_team' && canEditProject(access) && raters.length > 1 && (
        <div className="flex flex-wrap items-center gap-2 text-[13px]" aria-label="Reassign a queue">
          <span className="font-semibold text-ink">Reassign a queue</span>
          <select
            aria-label="Queue to reassign"
            value={reassignFrom}
            onChange={(event) => setReassignFrom(event.target.value)}
            className="h-8 rounded-full border border-line bg-card px-3 text-[12.5px] font-semibold text-ink"
          >
            <option value="">From…</option>
            {raters.map((member) => (
              <option key={member.profileId} value={member.profileId}>
                {member.name} ({queueOf(member.profileId).length})
              </option>
            ))}
          </select>
          <select
            aria-label="New owner of the queue"
            value={reassignTo}
            onChange={(event) => setReassignTo(event.target.value)}
            className="h-8 rounded-full border border-line bg-card px-3 text-[12.5px] font-semibold text-ink"
          >
            <option value="">To…</option>
            {raters
              .filter((member) => member.profileId !== reassignFrom)
              .map((member) => (
                <option key={member.profileId} value={member.profileId}>
                  {member.name}
                </option>
              ))}
          </select>
          <Button size="sm" variant="secondary" disabled={!reassignFrom || !reassignTo || queueOf(reassignFrom).length === 0 || assign.isPending} onClick={() => void reassignQueue()}>
            Reassign
          </Button>
        </div>
      )}

      {/* View, sort, filters */}
      <div className="flex flex-col gap-3 rounded-card border border-line bg-card p-3.5 shadow-card">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-start lg:justify-between">
          <div className="flex min-w-0 flex-1 flex-col gap-3 sm:flex-row sm:items-start sm:gap-6">
            <ViewToggle view={view} onView={setView} />
            <div className="min-w-0 flex-1">
              <SortControl
                sort={sort}
                dir={dir}
                onSort={(mode) => setParam('sort', mode === 'intelligence' ? null : mode)}
                onFlip={() => setParam('dir', dir === 'asc' ? 'desc' : 'asc')}
              />
            </div>
          </div>
          <label className="relative w-full lg:w-56">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
            <input
              value={query}
              onChange={(event) => {
                setQuery(event.target.value)
                setPage(0)
              }}
              placeholder="Find an actor"
              aria-label="Find an actor"
              className="h-9 w-full rounded-btn border border-line bg-paper pl-9 pr-3 text-[13.5px] outline-none focus:border-ink/30"
            />
          </label>
        </div>

        <div className="h-px bg-line" />

        <div className="flex flex-wrap items-center gap-2">
          <FilterSelect
            label="Status"
            value={statusFilter}
            onChange={(value) => setParam('status', value)}
            anyLabel="All"
            options={CANDIDATE_STATUSES.map((status) => ({ value: status, label: `${APPLICATION_STATUS_LABEL[status]} (${statusCounts[status]})` }))}
          />
          {!solo && (
            <>
              <FilterSelect
                label="Rating"
                anyLabel="All"
                value={rating}
                onChange={(value) => setParam('rating', value)}
                options={[
                  { value: 'yes', label: 'Yes' },
                  { value: 'maybe', label: 'Maybe' },
                  { value: 'no', label: 'No' },
                  { value: 'none', label: 'Not rated' },
                ]}
              />
              <FilterSelect
                label="By"
                anyLabel="Anyone"
                value={by}
                onChange={(value) => setParam('by', value)}
                options={raters.map((member) => ({
                  value: member.profileId,
                  label: member.profileId === profile?.id ? 'You' : member.name,
                }))}
              />
              <FilterSelect
                label="Assigned to"
                anyLabel="Anyone"
                bare
                value={assignedFilter}
                onChange={(value) => setParam('assigned', value)}
                options={[
                  { value: 'me', label: 'Assigned to me' },
                  { value: 'none', label: 'Unassigned' },
                ]}
              />
            </>
          )}
          <button
            type="button"
            aria-pressed={incompleteOnly}
            onClick={() => setParam('incomplete', incompleteOnly ? null : '1')}
            className={cn(
              'h-8 rounded-full border px-3 text-[12.5px] font-semibold',
              incompleteOnly ? 'border-ink bg-ink text-white' : 'border-line bg-card text-ink',
            )}
          >
            Incomplete ({inRole.filter(isIncomplete).length})
          </button>
          <FilterSelect
            label="Playlist"
            value={playlistId}
            onChange={(value) => (value === '__new' ? setNewPlaylist('') : setParam('playlist', value))}
            options={[
              ...(playlists.data ?? []).map((playlist) => ({ value: playlist.id, label: `${playlist.name} (${playlist.applicationIds.length})` })),
              { value: '__new', label: '+ Create new' },
            ]}
          />
          {newPlaylist !== null && (
            <form
              className="flex items-center gap-1.5"
              onSubmit={async (event) => {
                event.preventDefault()
                if (!newPlaylist.trim()) return
                try {
                  const created = await playlistMutations.create.mutateAsync(newPlaylist)
                  setNewPlaylist(null)
                  setParam('playlist', created.id)
                } catch (createError) {
                  setError(errorMessage(createError, 'Could not create the playlist'))
                }
              }}
            >
              <input
                autoFocus
                aria-label="New playlist name"
                placeholder="Playlist name"
                maxLength={60}
                value={newPlaylist}
                onChange={(event) => setNewPlaylist(event.target.value)}
                className="h-8 w-40 rounded-full border border-line px-3 text-[12.5px]"
              />
              <button type="submit" className="h-8 rounded-full bg-ink px-3 text-[12.5px] font-semibold text-white">Create</button>
              <button type="button" onClick={() => setNewPlaylist(null)} className="h-8 rounded-full px-2 text-[12.5px] text-muted">Cancel</button>
            </form>
          )}
          {(orgLabels.data ?? []).length > 0 && (
            <FilterSelect
              label="Label"
              value={labelId}
              onChange={(value) => setParam('label', value)}
              options={(orgLabels.data ?? []).map((label) => ({ value: label.id, label: label.name }))}
            />
          )}
        </div>

        <p className="text-[13px] text-ink" aria-live="polite">
          {resultSentence(ordered.length, inRole.length, focusRole?.name, filtering, describedFilters)}
          {filtering && (
            <button type="button" onClick={clearFilters} className="ml-2 font-semibold text-link hover:underline">
              Clear filters
            </button>
          )}
        </p>
      </div>

      {error && <FormError>{error}</FormError>}

      {inRole.length === 0 ? (
        <EmptyState title="No audition yet" description="Auditions appear here as soon as talents apply." />
      ) : ordered.length === 0 && toDiscover > 0 ? (
        <EmptyState
          title="No known talent yet"
          description={`Intelligence Feed lists talents your team already knows. ${toDiscover} ${toDiscover === 1 ? 'audition is' : 'auditions are'} waiting in Discovery.`}
          action={<Button onClick={() => setParam('sort', 'discovery')}>Open Discovery</Button>}
        />
      ) : ordered.length === 0 ? (
        <EmptyState title="Nothing matches" description="Try another filter: every audition is still here." />
      ) : view === 'board' ? (
        <BoardView
          items={ordered}
          access={access}
          ratingsOf={ratingsOf}
          viewsOf={(item) => views.data?.[item.application_id] ?? 0}
          commentsOf={(item) => comments.data?.[item.application_id] ?? 0}
          busy={batch.isPending}
          onMove={(item, to) => void move(item, to)}
          onRevert={(item) => void setStatus(item, 'under_review')}
          onOpen={(item) => watch(item)}
          onComments={(item) => watch(item, { comments: true })}
        />
      ) : view === 'list' ? (
        <div role="grid" aria-label="Auditions" className="overflow-hidden rounded-card border border-line bg-card shadow-card">
          {pageItems.map((item) => (
            <ReviewRow
              key={item.application_id}
              ref={(node) => {
                if (node) rowRefs.current.set(item.application_id, node)
                else rowRefs.current.delete(item.application_id)
              }}
              item={item}
              tape={tapes.data?.[item.application_id]}
              selected={selected.has(item.application_id)}
              selectable
              active={cursor === item.application_id}
              ratings={ratingsOf(item)}
              roleSelected={roleId !== 'all'}
              views={views.data?.[item.application_id] ?? 0}
              comments={comments.data?.[item.application_id] ?? 0}
              onToggle={() => toggleSelected(item.application_id)}
              onFocusRow={() => setCursor(item.application_id)}
              onOpen={() => watch(item)}
              onComments={() => watch(item, { comments: true })}
            />
          ))}
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4">
          {pageItems.map((item) => (
            <ReviewCard
              key={item.application_id}
              item={item}
              active={cursor === item.application_id}
              tape={tapes.data?.[item.application_id]}
              selected={selected.has(item.application_id)}
              selectable
              ratings={ratingsOf(item)}
              roleSelected={roleId !== 'all'}
              views={views.data?.[item.application_id] ?? 0}
              comments={comments.data?.[item.application_id] ?? 0}
              onToggle={() => toggleSelected(item.application_id)}
              onOpen={() => watch(item)}
              onComments={() => watch(item, { comments: true })}
            />
          ))}
        </div>
      )}

      {/* Footer: pagination, export, print */}
      {ordered.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 text-[13px] text-muted print:hidden">
          <div className="flex items-center gap-2">
            <button type="button" onClick={() => void exportCsv(ordered)} className="inline-flex items-center gap-1.5 font-semibold hover:text-ink">
              <Download className="h-3.5 w-3.5" /> Export list (CSV)
            </button>
            <span aria-hidden>·</span>
            <button type="button" onClick={() => void printList(ordered)} className="inline-flex items-center gap-1.5 font-semibold hover:text-ink">
              <Printer className="h-3.5 w-3.5" /> Print
            </button>
          </div>
          {view !== 'board' && (
            <div className="flex items-center gap-3">
              <label className="inline-flex items-center gap-1.5">
                Rows per page:
                <select
                  value={pageSize}
                  onChange={(event) => setPageSize(Number(event.target.value))}
                  className="h-8 rounded-btn border border-line bg-card px-2 font-semibold text-ink"
                >
                  {PAGE_SIZES.map((size) => (
                    <option key={size} value={size}>
                      {size}
                    </option>
                  ))}
                </select>
              </label>
              <span className="tabular-nums text-ink">
                {safePage * pageSize + 1}–{Math.min(ordered.length, (safePage + 1) * pageSize)} of {ordered.length.toLocaleString('en-US')}
              </span>
              <div className="flex items-center">
                <PageButton label="First page" disabled={safePage === 0} onClick={() => setPage(0)} icon={ChevronsLeft} />
                <PageButton label="Previous page" disabled={safePage === 0} onClick={() => setPage(safePage - 1)} icon={ChevronLeft} />
                <PageButton label="Next page" disabled={safePage >= pages - 1} onClick={() => setPage(safePage + 1)} icon={ChevronRight} />
                <PageButton label="Last page" disabled={safePage >= pages - 1} onClick={() => setPage(pages - 1)} icon={ChevronsRight} />
              </div>
            </div>
          )}
        </div>
      )}

      {/* Bulk (Rules) : Add to playlist, Assign to, Export. None changes the status. */}
      {selected.size > 0 && (
        <div className="fixed inset-x-3 bottom-4 z-40 mx-auto flex max-w-3xl flex-wrap items-center gap-2 rounded-card bg-ink px-4 py-3 text-white shadow-panel sm:inset-x-6">
          <span className="text-[14px] font-bold">{selected.size} selected</span>
          <button
            type="button"
            onClick={() => setSelected(new Set(ordered.map((item) => item.application_id)))}
            className="text-[12.5px] font-semibold text-white/70 underline-offset-2 hover:underline"
          >
            Select all {ordered.length}
          </button>
          <span className="flex-1" />
          {mayRate && !solo && assignOptions.length > 0 && (
            <select
              aria-label="Assign the selected auditions"
              value=""
              disabled={assign.isPending}
              onChange={(event) => {
                const value = event.target.value
                if (value) void assignTo(selectedItems.map((item) => item.application_id), value === 'none' ? null : value)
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
          <select
            aria-label="Add the selected auditions to a playlist"
            value=""
            disabled={playlistMutations.addMany.isPending || playlistMutations.create.isPending}
            onChange={(event) => void addSelectedToPlaylist(event.target.value)}
            className="h-9 rounded-btn border border-white/20 bg-transparent px-2.5 text-[13px] font-semibold text-white"
          >
            <option value="" className="text-ink">Add to playlist…</option>
            {(playlists.data ?? []).map((playlist) => (
              <option key={playlist.id} value={playlist.id} className="text-ink">
                {playlist.name}
              </option>
            ))}
            <option value="new:" className="text-ink">+ Create new</option>
          </select>
          <Button size="sm" variant="secondary" icon={<Download className="h-3.5 w-3.5" />} onClick={() => void exportCsv(selectedItems)}>
            Export
          </Button>
          <button
            type="button"
            onClick={() => setSelected(new Set())}
            aria-label="Clear selection"
            className="flex h-9 w-9 items-center justify-center rounded-btn text-white/70 hover:bg-white/10"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      {castFor && (
        <div role="dialog" aria-modal="true" aria-label="Confirm casting" className="fixed inset-0 z-[150] flex items-center justify-center bg-ink/40 p-4">
          <div className="w-full max-w-sm rounded-card bg-card p-5 shadow-panel">
            <p className="font-display text-[1.15rem] font-extrabold text-ink">
              Cast {castFor.name} as {castFor.role_name}?
            </p>
            <p className="mt-1 text-[13.5px] text-muted">This moves the candidate for everyone on the team. The photo appears on The Wall.</p>
            <div className="mt-4 flex justify-end gap-2">
              <Button variant="secondary" size="sm" onClick={() => setCastFor(null)}>
                Cancel
              </Button>
              <Button
                size="sm"
                disabled={batch.isPending}
                onClick={() => {
                  const item = castFor
                  setCastFor(null)
                  void setStatus(item, 'cast')
                }}
              >
                Confirm: cast
              </Button>
            </div>
          </div>
        </div>
      )}

      {callbackFor && (
        <RequestCallbackModal
          applicationId={callbackFor.application_id}
          talentName={callbackFor.name}
          onClose={() => {
            setCallbackFor(null)
            void candidates.refetch()
          }}
        />
      )}

      {watching && watching.items[watching.index] && (
        <WatchMode
          items={watching.items}
          index={watching.index}
          onIndex={(index) => setWatching((current) => (current ? { ...current, index, comments: false } : current))}
          onClose={() => {
            const last = watching.items[watching.index]
            if (last) setCursor(last.application_id)
            // CHG‑9 : si le player a avancé jusqu'à une autre page, on y retourne.
            const at = last ? ordered.indexOf(last) : -1
            if (at >= 0 && view !== 'board') setPage(Math.floor(at / pageSize))
            setWatching(null)
            // Closing the player returns to the exact spot.
            if (last) requestAnimationFrame(() => document.getElementById(`audition-${last.application_id}`)?.scrollIntoView({ block: 'center' }))
          }}
          onOpenFullReview={(item) => {
            setWatching(null)
            setReviewing(item)
          }}
          onSeen={() => {}}
          labels={orgLabels.data ?? []}
          appliedLabels={new Set(applied.data?.[watching.items[watching.index].application_id] ?? [])}
          labelsBusy={labelMutations.set.isPending || labelMutations.create.isPending}
          onToggleLabel={(applicationId, label, on) => void setLabel([applicationId], label, on)}
          onCreateLabel={(applicationId, name, tone) => void createAndSet([applicationId], name, tone)}
          assigneeId={assignments.data?.[watching.items[watching.index].application_id] ?? null}
          assignOptions={assignOptions}
          onAssign={(applicationId, assigneeId) => void assignTo([applicationId], assigneeId)}
          tapes={tapes.data}
          wall={wall}
          views={views.data}
          focusComments={watching.comments}
          castingItems={all}
          onJump={(target) => setWatching({ items: all, index: all.indexOf(target) })}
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

const LANES = {
  priority: { title: 'Priority review', description: 'Known talents with the strongest signals for this casting' },
  discovery: { title: 'Discovery', description: 'Talents your team has never rated' },
  all: { title: 'All other auditions', description: 'Known talents, in waiting order' },
}

/** « 12 submissions for Harry Wise · rated Yes by Nora · Shortlisted » (Rules), updated with every filter. */
export function resultSentence(
  shown: number,
  total: number,
  roleName: string | undefined,
  filtering: boolean,
  described: string[] = [],
): string {
  const noun = (count: number) => `submission${count === 1 ? '' : 's'}`
  const scope = roleName ? ` for ${roleName}` : ''
  const count = filtering ? shown : total
  return [`${count.toLocaleString('en-US')} ${noun(count)}${scope}`, ...described].join(' · ')
}

const PROGRESS_TONE: Record<CandidateStatus, string> = {
  submitted: 'bg-link',
  under_review: 'bg-ink/40',
  shortlisted: 'bg-signal-maybe',
  callback: 'bg-gold',
  cast: 'bg-signal-good',
  not_selected: 'bg-signal-no/70',
}

function FilterSelect({
  label,
  value,
  options,
  onChange,
  anyLabel = 'any',
  bare = false,
}: {
  label: string
  value: string | null
  options: { value: string; label: string }[]
  onChange: (value: string | null) => void
  /** « Status: All », « By: Anyone » (Rules). */
  anyLabel?: string
  /** Options déjà parlantes (« Assigned to me ») : sans le préfixe. */
  bare?: boolean
}) {
  return (
    <select
      aria-label={`Filter by ${label.toLowerCase()}`}
      value={value ?? ''}
      onChange={(event) => onChange(event.target.value || null)}
      className={cn(
        'h-8 rounded-full border px-3 text-[12.5px] font-semibold',
        value ? 'border-ink bg-ink text-white' : 'border-line bg-card text-ink',
      )}
    >
      <option value="">{label}: {anyLabel}</option>
      {options.map((option) => (
        <option key={option.value} value={option.value}>
          {bare ? option.label : `${label}: ${option.label}`}
        </option>
      ))}
    </select>
  )
}

function PageButton({
  label,
  disabled,
  onClick,
  icon: Icon,
}: {
  label: string
  disabled: boolean
  onClick: () => void
  icon: typeof ChevronLeft
}) {
  return (
    <button
      type="button"
      aria-label={label}
      disabled={disabled}
      onClick={onClick}
      className="flex h-8 w-8 items-center justify-center rounded-btn text-ink hover:bg-ink/5 disabled:opacity-30"
    >
      <Icon className="h-4 w-4" />
    </button>
  )
}
