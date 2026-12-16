import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, Copy, ExternalLink, Film, LayoutGrid, Pencil, RotateCcw, Square, UserPlus } from 'lucide-react'
import { Button, FormError, Spinner, TextField } from '@/components/ui'
import { EditModal } from '@/components/EditModal'
import { useToast } from '@/components/Toast'
import { endSubmissions, getProjectSetup, reopenSubmissions } from '@/data/repositories/projectLifecycle'
import { canEditProject } from '@/lib/access'
import { formatDate } from '@/lib/format'
import { errorMessage } from '@/lib/supabase'
import { cn } from '@/lib/cn'
import { useProjectAccess } from './access'
import { setupUrl, type Visibility } from './lifecycle'
import { ProjectStatusBadges } from './VisibilityBadge'
import { InviteTalentsModal } from '@/features/talents/InviteTalentsModal'

/**
 * The casting header shared by every project screen (Production Spec, S‑14
 * to S‑19): « Back to My Projects », thumbnail, title, then the tabs. One
 * casting per project, so the project and its casting read as one place.
 */
export function ProjectHeader({
  castingId,
  projectId,
  title,
  posterUrl,
  subtitle,
  back,
}: {
  /** Le Wall, sous-page du projet, revient au projet (CHG‑10). */
  back?: { to: string; label: string }
  castingId: string
  projectId: string
  title: string
  posterUrl?: string | null
  subtitle?: string | null
}) {
  const setup = useProjectSetup(projectId)
  const access = useProjectAccess(projectId).data
  const project = setup.data?.project
  const casting = setup.data?.casting
  const toast = useToast()
  const location = useLocation()
  const overview = `/studio/casting/${castingId}`
  const tabs = [
    { to: `${overview}/review`, label: 'Casting Room' },
    { to: `${overview}?tab=roles`, label: 'Roles' },
    { to: overview, label: 'Overview' },
    { to: `${overview}?tab=team`, label: 'Team' },
    { to: `${overview}?tab=activity`, label: 'Activity' },
  ]
  const here = location.pathname + (new URLSearchParams(location.search).get('tab') ? `?tab=${new URLSearchParams(location.search).get('tab')}` : '')
  const mayEdit = canEditProject(access)
  const visibility = casting?.visibility as Visibility | undefined
  const publicLink = `${window.location.origin}/casting/${castingId}`
  // Rules : la même ligne sur chaque écran du projet (type, dates, lieu).
  const line = [
    project?.production_type,
    casting?.deadline_at ? `Deadline ${formatDate(casting.deadline_at)}` : null,
    project?.shooting_start
      ? `Shooting ${formatDate(project.shooting_start)}${project.shooting_end ? ` – ${formatDate(project.shooting_end)}` : ''}`
      : null,
    casting?.location ?? project?.shooting_location,
  ]
    .filter(Boolean)
    .join(' · ')
  // « Invite talents » (CHG‑18) ; ?invite=1 l'ouvre (fenêtre « is Live » de la publication).
  // État local : la Casting Room réécrit l'URL (filtres) et effacerait ?invite.
  const [params] = useSearchParams()
  const [inviting, setInviting] = useState(() => params.get('invite') === '1')
  // CHG‑9 : au défilement, le header se réduit à une barre compacte collante (titre + tabs).
  const fullRef = useRef<HTMLDivElement>(null)
  const [compact, setCompact] = useState(false)
  useEffect(() => {
    const node = fullRef.current
    if (!node || typeof IntersectionObserver === 'undefined') return
    const observer = new IntersectionObserver(([entry]) => setCompact(!entry.isIntersecting), { rootMargin: '-96px 0px 0px 0px' })
    observer.observe(node)
    return () => observer.disconnect()
  }, [])
  // Le bloc collant est frère du header complet, pas son enfant : un élément
  // sticky ne colle que dans son parent, et le header complet s'arrête aux onglets.
  return (
    <>
    <div className="flex flex-col gap-3">
      <Link
        to={back?.to ?? '/studio/projects'}
        className="-ml-2 inline-flex h-9 w-fit items-center gap-1.5 rounded-btn px-2 text-sm font-medium text-muted transition-colors hover:bg-ink/5 hover:text-ink"
      >
        <ArrowLeft className="h-4 w-4" />
        {back?.label ?? 'Back to My Projects'}
      </Link>
      <div ref={fullRef} className="flex flex-wrap items-center gap-3">
        {/* Rules : l'affiche et le titre ramènent à la page projet. */}
        <Link
          to={overview}
          aria-label={`Open ${title}`}
          className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-[12px] bg-ink/5 transition-opacity hover:opacity-85"
        >
          {posterUrl ? <img src={posterUrl} alt="" className="h-full w-full object-cover" /> : <Film className="h-5 w-5 text-muted" aria-hidden />}
        </Link>
        {/* Au moins 26rem pour le titre et sa ligne : sinon les boutons passent dessous. */}
        <div className="min-w-0 flex-1 basis-[min(100%,26rem)]">
          <p className="flex flex-wrap items-center gap-2">
            <Link to={overview} className="truncate font-display text-[1.15rem] font-extrabold text-ink hover:underline">
              {title}
            </Link>
            {project && (
              <ProjectStatusBadges status={project.status} visibility={casting?.visibility as Visibility | undefined} />
            )}
          </p>
          {(line || subtitle) && <p className="text-[13px] leading-snug text-muted">{line || subtitle}</p>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {project?.status === 'draft' && mayEdit && (
            <Link
              to={setupUrl(projectId, project.setup_step)}
              className="inline-flex h-9 items-center gap-1.5 rounded-btn bg-ink px-3 text-[13px] font-semibold text-white hover:bg-ink/90"
            >
              <Pencil className="h-3.5 w-3.5" aria-hidden /> Continue setup
            </Link>
          )}
          {project && project.status !== 'draft' && mayEdit && (
            <Link
              to={`${overview}?edit=1`}
              className="inline-flex h-9 items-center gap-1.5 rounded-btn border border-line bg-card px-3 text-[13px] font-semibold text-ink hover:border-ink/30"
            >
              <Pencil className="h-3.5 w-3.5" aria-hidden /> Edit project
            </Link>
          )}
          {/* Un casting Closed n'a pas de lien partageable : on invite (CHG‑12). */}
          {project && project.status !== 'draft' && visibility !== 'invite_only' && (
            <Button
              variant="secondary"
              size="sm"
              icon={<Copy className="h-3.5 w-3.5" />}
              onClick={async () => {
                await navigator.clipboard?.writeText(publicLink).catch(() => {})
                toast('Link copied')
              }}
            >
              Copy link
            </Button>
          )}
          {project && project.status !== 'draft' && (
            <Button
              variant="secondary"
              size="sm"
              icon={<ExternalLink className="h-3.5 w-3.5" />}
              onClick={() => window.open(publicLink, '_blank', 'noopener')}
            >
              View as talent
            </Button>
          )}
          {project?.status === 'casting' && mayEdit && (
            <Button variant="secondary" size="sm" icon={<UserPlus className="h-3.5 w-3.5" />} onClick={() => setInviting(true)}>
              Invite talents
            </Button>
          )}
          {project && mayEdit && (
            <SubmissionsAction projectId={projectId} status={project.status} deadline={casting?.deadline_at ?? null} />
          )}
          <Link
            to={`/studio/projects/${projectId}/wall`}
            className="inline-flex h-9 items-center gap-1.5 rounded-btn border border-line bg-card px-3 text-[13px] font-semibold text-ink hover:border-ink/30"
          >
            <LayoutGrid className="h-3.5 w-3.5" aria-hidden /> The Wall
          </Link>
        </div>
      </div>
      {inviting && project && mayEdit && <InviteTalentsModal projectId={projectId} onClose={() => setInviting(false)} />}
    </div>
      {/* Sous lg, la barre du haut porte aussi la nav mobile (150 px). */}
      <div className="sticky top-[149px] z-20 -mx-4 -mt-2 bg-paper/95 px-4 backdrop-blur sm:-mx-8 sm:-mt-3 sm:px-8 lg:top-[89px]">
      {compact && (
        <Link to={overview} className="block truncate pt-2 font-display text-[14px] font-extrabold text-ink hover:underline">
          {title}
        </Link>
      )}
      <nav aria-label="Project" className="no-scrollbar flex gap-1 overflow-x-auto border-b border-line">
        {tabs.map((tab) => {
          const active = here === tab.to
          return (
            <Link
              key={tab.to}
              to={tab.to}
              aria-current={active ? 'page' : undefined}
              className={cn(
                '-mb-px shrink-0 border-b-2 px-3 py-2 text-[13.5px] font-semibold transition-colors',
                active ? 'border-ink text-ink' : 'border-transparent text-muted hover:text-ink',
              )}
            >
              {tab.label}
            </Link>
          )
        })}
      </nav>
      </div>
    </>
  )
}

export function useProjectSetup(projectId: string | undefined) {
  return useQuery({
    queryKey: ['project-setup', projectId],
    queryFn: () => getProjectSetup(projectId as string),
    enabled: Boolean(projectId),
  })
}

/**
 * Live → « End submissions » ; Selection → « Reopen submissions » avec une
 * nouvelle deadline (CHG‑10). Le mot « Close » est réservé à la visibilité.
 */
function SubmissionsAction({
  projectId,
  status,
  deadline,
}: {
  projectId: string
  status: string
  deadline: string | null
}) {
  const toast = useToast()
  const queryClient = useQueryClient()
  const [reopening, setReopening] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const [date, setDate] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ['project-setup', projectId] }),
      queryClient.invalidateQueries({ queryKey: ['studio'] }),
    ])

  async function run(action: () => Promise<void>, message: string) {
    setBusy(true)
    setError(null)
    try {
      await action()
      await refresh()
      toast(message)
      setReopening(false)
      setConfirming(false)
    } catch (runError) {
      setError(errorMessage(runError, 'That did not work'))
    } finally {
      setBusy(false)
    }
  }

  if (status === 'casting') {
    return (
      <>
        <Button variant="secondary" size="sm" icon={<Square className="h-3.5 w-3.5" />} onClick={() => setConfirming(true)}>
          End submissions
        </Button>
        {confirming && (
          <EditModal open title="End submissions?" onClose={() => setConfirming(false)}>
            <div className="flex flex-col gap-4">
              <p className="text-[14px] text-ink">
                The project moves to Selection: no new submissions, your team reviews and decides. You can reopen
                them later with a new deadline.
              </p>
              {error && <FormError>{error}</FormError>}
              <div className="flex justify-end gap-2">
                <Button variant="ghost" onClick={() => setConfirming(false)} disabled={busy}>
                  Cancel
                </Button>
                <Button
                  disabled={busy}
                  icon={busy ? <Spinner /> : undefined}
                  onClick={() => run(() => endSubmissions(projectId), 'Submissions ended: the project is in Selection')}
                >
                  End submissions
                </Button>
              </div>
            </div>
          </EditModal>
        )}
      </>
    )
  }

  if (status === 'selection') {
    return (
      <>
        <Button variant="secondary" size="sm" icon={<RotateCcw className="h-3.5 w-3.5" />} onClick={() => setReopening(true)}>
          Reopen submissions
        </Button>
        {reopening && (
          <EditModal open title="Reopen submissions" onClose={() => setReopening(false)}>
            <div className="flex flex-col gap-4">
              <p className="text-[14px] text-ink">
                {deadline ? `The last deadline was ${formatDate(deadline)}. ` : ''}Choose a new one: the project goes
                back to Live and talents can apply again.
              </p>
              <TextField
                id="reopen-deadline"
                label="New deadline"
                plainLabel
                type="date"
                value={date}
                onChange={(event) => setDate(event.target.value)}
              />
              {error && <FormError>{error}</FormError>}
              <div className="flex justify-end gap-2">
                <Button variant="ghost" onClick={() => setReopening(false)} disabled={busy}>
                  Cancel
                </Button>
                <Button
                  disabled={busy || !date}
                  icon={busy ? <Spinner /> : undefined}
                  onClick={() => {
                    const at = new Date(`${date}T23:59:00`)
                    if (at <= new Date()) return setError('Choose a deadline in the future')
                    void run(() => reopenSubmissions(projectId, at.toISOString()), 'Submissions reopened: the project is Live')
                  }}
                >
                  Reopen
                </Button>
              </div>
            </div>
          </EditModal>
        )}
      </>
    )
  }
  return null
}
