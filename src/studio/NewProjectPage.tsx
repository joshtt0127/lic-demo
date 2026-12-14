import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { ArrowLeft, ArrowRight, Check, Copy, Pencil, Plus, Send, Trash2, Users } from 'lucide-react'
import { VisibilityIcon } from '@/features/projects/VisibilityBadge'
import {
  Button,
  Card,
  Checkbox,
  FormError,
  FormField,
  SelectInput,
  Spinner,
  Tag,
  TextField,
} from '@/components/ui'
import { EditModal, TextArea } from '@/components/EditModal'
import { EmptyState } from '@/components/EmptyState'
import { PosterImage } from '@/components/PosterImage'
import { SegmentedControl } from '@/components/form/SegmentedControl'
import { PosterField } from '@/components/upload/PosterField'
import { useToast } from '@/components/Toast'
import { BriefStudio, type BriefVideoValue } from '@/features/briefs/BriefStudio'
import { toCastingDraft, toProjectDraft, type Accepted } from '@/features/briefs/mapping'
import { useBriefMutations, useProjectBriefs } from '@/features/briefs/queries'
import { useAuth } from '@/features/auth/AuthProvider'
import { useCurrentOrganization, useOrgMembers } from '@/features/organizations/queries'
import { useProjectAccess, useProjectTeam } from '@/features/projects/access'
import {
  PROJECT_STATUS_LABEL,
  ROLE_TYPE_LABEL,
  roleMissing,
  SETUP_STEPS,
  VISIBILITY_LABEL,
  VISIBILITY_OPTIONS,
  type Visibility,
} from '@/features/projects/lifecycle'
import { useOrgProjects, useStudioMutations } from '@/features/studio/queries'
import {
  addTeammates,
  duplicateProject,
  getProjectSetup,
  publishMissing,
  publishProject,
  saveProjectSettings,
} from '@/data/repositories/projectLifecycle'
import type { RoleInput } from '@/data/repositories/castings'
import { can, canEditProject, PROJECT_ROLE_LABEL, TEAM_MODE_LABEL } from '@/lib/access'
import { track } from '@/lib/analytics'
import { formatDate } from '@/lib/format'
import { errorMessage } from '@/lib/supabase'
import { cn } from '@/lib/cn'
import type { ProjectRoleDb, RoleRow, TeamModeDb } from '@/types/database'
import { PRODUCTION_TYPES, RoleForm } from './RoleForm'

/**
 * New project (User Flow Production, PF3 · S‑10 to S‑13 ; CHG‑12).
 *
 *   1. The project — one Title, the casting fields (one casting per project),
 *      visibility, team mode and teammates. Saved as a Draft once it has a
 *      Title; invisible to talents.
 *   2. Roles — Role type Lead · Supporting · Day Player, criteria, sides,
 *      audition instructions, max length.
 *   3. Review & publish — « Publish now » per role (checked by default),
 *      « Publish » greyed with the list of what is missing.
 *
 * Always a blank form: an existing project is edited from its page, never
 * here. « Start from an existing project » duplicates one into a new Draft.
 * Leaving mid-form keeps the Draft; « Continue setup » reopens the step left.
 */

type Form = {
  title: string
  productionType: string
  genre: string
  companyName: string
  directorName: string
  location: string
  deadline: string
  pay: string
  visibility: Visibility
  teamMode: TeamModeDb
  instructions: string
  posterUrl: string | null
}

type FieldKey = keyof Form

const EMPTY: Form = {
  title: '',
  productionType: 'Film',
  genre: '',
  companyName: '',
  directorName: '',
  location: '',
  deadline: '',
  pay: '',
  visibility: 'public',
  teamMode: 'solo',
  instructions: '',
  posterUrl: null,
}

type PendingBrief = BriefVideoValue & { mediaAssetId: string; durationS: number | null }

function fieldId(key: FieldKey) {
  return `project-${key}`
}

/** Une erreur sous son champ, et l'écran qui y descend (CHG‑12). */
function revealField(key: string) {
  requestAnimationFrame(() => {
    const element = document.getElementById(key)
    element?.scrollIntoView({ block: 'center', behavior: 'smooth' })
    if (element instanceof HTMLElement) element.focus({ preventScroll: true })
  })
}

export function NewProjectPage() {
  const { projectId } = useParams()
  const [params, setParams] = useSearchParams()
  const navigate = useNavigate()
  const toast = useToast()
  const queryClient = useQueryClient()
  const { profile } = useAuth()
  const { organization, isLoading: orgLoading } = useCurrentOrganization(profile?.id)
  const mutations = useStudioMutations(organization?.id, profile?.id)
  const access = useProjectAccess(projectId).data
  // Après Publish, la confirmation S‑13 reste à l'écran même si le projet est Live.
  const [justPublished, setJustPublished] = useState(false)

  const requested = Number(params.get('step'))
  const step: 1 | 2 | 3 = projectId && (requested === 2 || requested === 3) ? requested : 1

  const setup = useQuery({
    queryKey: ['project-setup', projectId],
    queryFn: () => getProjectSetup(projectId as string),
    enabled: Boolean(projectId),
  })
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['project-setup', projectId] })

  const goTo = (next: 1 | 2 | 3, id = projectId) => {
    if (!id) return
    if (id !== projectId) navigate(`/studio/projects/${id}/setup?step=${next}`, { replace: true })
    else setParams({ step: String(next) }, { replace: true })
    window.scrollTo({ top: 0 })
  }

  if (orgLoading || (projectId && setup.isLoading)) return <Card className="h-40" />

  if (!organization) {
    return (
      <EmptyState
        title="You need an organization first"
        description="Projects belong to a team."
        action={<Link to="/onboarding" className="font-semibold text-link hover:underline">Set up my organization</Link>}
      />
    )
  }

  if (!can(organization.role, 'project:create')) {
    return (
      <EmptyState
        title="Your role cannot create a project"
        description="Ask an Owner or an Admin of your organization."
        action={<Link to="/studio/projects" className="font-semibold text-link hover:underline">Back to My Projects</Link>}
      />
    )
  }

  if (projectId && !setup.data) {
    return (
      <div className="flex flex-col gap-4">
        <FormError>{errorMessage(setup.error, 'This project is not available')}</FormError>
        <Link to="/studio/projects" className="text-sm font-semibold text-link hover:underline">Back to My Projects</Link>
      </div>
    )
  }

  // Un projet publié se modifie depuis sa page (« Edit project »), plus ici.
  if (setup.data && setup.data.project.status !== 'draft' && !justPublished) {
    const castingId = setup.data.casting?.id
    return (
      <EmptyState
        title={`${setup.data.project.title} is ${PROJECT_STATUS_LABEL[setup.data.project.status]}`}
        description="A published project is edited from its page, with « Edit project »."
        action={
          castingId ? (
            <Link to={`/studio/casting/${castingId}/review`} className="font-semibold text-link hover:underline">
              Open the project
            </Link>
          ) : undefined
        }
      />
    )
  }

  const mayEdit = !projectId || canEditProject(access)

  return (
    <div className="mx-auto flex w-full max-w-[860px] flex-col gap-6">
      <div>
        <Link
          to="/studio/projects"
          className="-ml-2 inline-flex h-9 items-center gap-1.5 rounded-btn px-2 text-sm font-medium text-muted transition-colors hover:bg-ink/5 hover:text-ink"
        >
          <ArrowLeft className="h-4 w-4" /> My Projects
        </Link>
        <h1 className="mt-3 font-display text-[1.8rem] font-extrabold tracking-[-0.025em] text-ink sm:text-[2.2rem]">
          {setup.data ? setup.data.project.title : 'New project'}
        </h1>
        {setup.data?.project.duplicated_from && <DuplicatedFrom sourceId={setup.data.project.duplicated_from} />}
        <p className="mt-1 text-[15px] text-muted">
          {setup.data
            ? 'Draft, invisible to talents until you publish.'
            : 'Three steps: the project, its roles, then review and publish. Nothing is visible to talents before you publish.'}
        </p>
      </div>

      <ol className="grid grid-cols-3 gap-2" aria-label="Steps">
        {SETUP_STEPS.map((label, index) => {
          const number = (index + 1) as 1 | 2 | 3
          const done = number < step
          const reachable = Boolean(projectId) && number !== step
          return (
            <li key={label}>
              <button
                type="button"
                disabled={!reachable}
                aria-current={number === step ? 'step' : undefined}
                onClick={() => goTo(number)}
                className="flex w-full flex-col gap-1.5 text-left disabled:cursor-default"
              >
                <span className={cn('h-[3px] w-full rounded-full', number <= step ? 'bg-ink' : 'bg-line')} />
                <span className={cn('text-[12.5px] font-semibold', number === step ? 'text-ink' : 'text-muted')}>
                  {done ? <Check className="mr-1 inline h-3.5 w-3.5" aria-hidden /> : `${number}. `}
                  {label}
                </span>
              </button>
            </li>
          )
        })}
      </ol>

      {!mayEdit && (
        <FormError>Only a Project Admin or a Decider can edit or publish this project.</FormError>
      )}

      {step === 1 && (
        <ProjectStep
          key={projectId ?? 'new'}
          orgId={organization.id}
          orgName={organization.name}
          profileId={profile?.id}
          setup={setup.data ?? null}
          onSaved={async (id) => {
            await refresh()
            goTo(2, id)
          }}
          mutations={mutations}
        />
      )}

      {step === 2 && setup.data && (
        <RolesStep
          setup={setup.data}
          mutations={mutations}
          onChanged={refresh}
          onBack={() => goTo(1)}
          onNext={async () => {
            await saveProjectSettings(setup.data!.project.id, { setupStep: 3 })
            await refresh()
            goTo(3)
          }}
        />
      )}

      {step === 3 && setup.data && (
        <ReviewStep
          setup={setup.data}
          mayPublish={mayEdit}
          onBack={() => goTo(2)}
          onEdit={(target) => goTo(target)}
          onPublished={() => {
            setJustPublished(true)
            toast('Your project is Live')
            void queryClient.invalidateQueries({ queryKey: ['studio'] })
            void queryClient.invalidateQueries({ queryKey: ['project-setup'] })
            void queryClient.invalidateQueries({ queryKey: ['studio-casting'] })
          }}
        />
      )}
    </div>
  )
}

// ── Step 1 · The project ─────────────────────────────────────────────────────

type StudioMutations = ReturnType<typeof useStudioMutations>
type Setup = NonNullable<Awaited<ReturnType<typeof getProjectSetup>>>

function ProjectStep({
  orgId,
  orgName,
  profileId,
  setup,
  onSaved,
  mutations,
}: {
  orgId: string
  orgName: string
  profileId: string | undefined
  setup: Setup | null
  onSaved: (projectId: string) => Promise<void>
  mutations: StudioMutations
}) {
  const toast = useToast()
  const navigate = useNavigate()
  const briefs = useBriefMutations()
  const projectBriefs = useProjectBriefs(setup?.project.id ?? null)
  const savedBrief = (projectBriefs.data ?? []).find((brief) => brief.role_id === null) ?? null
  const [pendingBrief, setPendingBrief] = useState<PendingBrief | null>(null)
  const members = useOrgMembers(orgId)
  const team = useProjectTeam(setup?.project.id)

  const [form, setForm] = useState<Form>(() => {
    if (!setup) return { ...EMPTY, companyName: orgName }
    const { project, casting } = setup
    return {
      title: project.title,
      productionType: project.production_type ?? 'Film',
      genre: project.genre ?? '',
      companyName: project.company_name ?? '',
      directorName: project.director_name ?? '',
      location: casting?.location ?? project.shooting_location ?? '',
      deadline: casting?.deadline_at ? casting.deadline_at.slice(0, 10) : '',
      pay: casting?.compensation ?? '',
      visibility: (casting?.visibility as Visibility | undefined) ?? 'public',
      teamMode: project.team_mode,
      instructions: casting?.description ?? '',
      posterUrl: project.poster_url,
    }
  })
  const [teammates, setTeammates] = useState<Record<string, ProjectRoleDb>>({})
  const [errors, setErrors] = useState<Partial<Record<FieldKey, string>>>({})
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [duplicating, setDuplicating] = useState<{ id: string; title: string } | null>(null)

  const set = <K extends FieldKey>(key: K, value: Form[K]) => {
    setForm((current) => ({ ...current, [key]: value }))
    if (errors[key]) setErrors((current) => ({ ...current, [key]: undefined }))
  }

  // L'équipe déjà sur le projet (Duplicate, ou un retour à l'étape 1).
  useEffect(() => {
    if (!team.data) return
    setTeammates((current) => {
      const next = { ...current }
      for (const member of team.data) {
        if (member.profileId !== profileId && !(member.profileId in next)) next[member.profileId] = member.role
      }
      return next
    })
  }, [team.data, profileId])

  function applyBrief(accepted: Accepted) {
    const project = toProjectDraft(accepted)
    const casting = toCastingDraft(accepted)
    setForm((current) => ({
      ...current,
      title: project.title ?? current.title,
      productionType: project.productionType ?? current.productionType,
      genre: project.genre ?? current.genre,
      companyName: project.companyName ?? current.companyName,
      directorName: project.directorName ?? current.directorName,
      location: casting.location ?? project.shootingLocation ?? current.location,
      deadline: casting.deadlineAt ? casting.deadlineAt.slice(0, 10) : current.deadline,
      pay: casting.compensation ?? current.pay,
      instructions: casting.description ?? current.instructions,
    }))
    toast('Brief applied: check the fields below')
  }

  // CHG‑12 : le Draft existe dès qu'il a un Title, et s'enregistre au fil de la saisie.
  const draftId = useRef<string | null>(setup?.project.id ?? null)
  const castingId = useRef<string | null>(setup?.casting?.id ?? null)
  const [autosaved, setAutosaved] = useState<'idle' | 'saving' | 'saved'>('idle')

  async function write(validDeadline: boolean): Promise<string> {
      const projectInput = {
        title: form.title,
        productionType: form.productionType,
        genre: form.genre || null,
        companyName: form.companyName || null,
        directorName: form.directorName || null,
        shootingLocation: form.location || null,
        posterUrl: form.posterUrl,
        // Ce que le formulaire ne montre pas reste tel quel.
        synopsis: setup?.project.synopsis ?? null,
        directorBrief: setup?.project.director_brief ?? null,
        castingDirectorName: setup?.project.casting_director_name ?? null,
        shootingStart: setup?.project.shooting_start ?? null,
        shootingEnd: setup?.project.shooting_end ?? null,
      }
      const castingInput = {
        title: form.title,
        description: form.instructions || null,
        location: form.location || null,
        deadlineAt: form.deadline && validDeadline ? new Date(`${form.deadline}T23:59:00`).toISOString() : null,
        compensation: form.pay || null,
        visibility: form.visibility,
      }

      let id = draftId.current ?? undefined
      if (!id) {
        const created = await mutations.createProject.mutateAsync({ ...projectInput, status: 'draft' })
        id = created.id
        track('project_created', { project_id: id, team_mode: form.teamMode })
        draftId.current = id
        castingId.current = (await mutations.createCasting.mutateAsync({ projectId: id, ...castingInput })).id
        if (pendingBrief) {
          await briefs.save.mutateAsync({
            projectId: id,
            roleId: null,
            url: pendingBrief.url,
            mediaAssetId: pendingBrief.mediaAssetId,
            durationS: pendingBrief.durationS,
            visibility: pendingBrief.visibility,
          })
        }
      } else {
        await mutations.updateProject.mutateAsync({ id, input: projectInput })
        if (castingId.current) await mutations.updateCasting.mutateAsync({ id: castingId.current, input: castingInput })
        else castingId.current = (await mutations.createCasting.mutateAsync({ projectId: id, ...castingInput })).id
      }
      return id

  }

  const writing = useRef(false)
  const firstRender = useRef(true)
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false
      return
    }
    if (!form.title.trim()) return
    const timer = setTimeout(async () => {
      if (writing.current) return
      writing.current = true
      setAutosaved('saving')
      try {
        const created = !draftId.current
        const id = await write(!form.deadline || new Date(form.deadline) > new Date())
        // Le Draft a une adresse : un rafraîchissement ou « Continue setup » y revient.
        if (created) window.history.replaceState(window.history.state, '', `/studio/projects/${id}/setup?step=1`)
        setAutosaved('saved')
      } catch {
        setAutosaved('idle')
      } finally {
        writing.current = false
      }
    }, 1200)
    return () => clearTimeout(timer)
  }, [form]) // eslint-disable-line react-hooks/exhaustive-deps

  async function save() {
    setError(null)
    // A Draft exists once it has a Title. The rest is checked at « Publish ».
    const next: Partial<Record<FieldKey, string>> = {}
    if (!form.title.trim()) next.title = 'Give your project a title'
    if (form.deadline && new Date(form.deadline) <= new Date()) next.deadline = 'Choose a deadline in the future'
    setErrors(next)
    const first = (Object.keys(next) as FieldKey[])[0]
    if (first) {
      revealField(fieldId(first))
      return
    }

    setBusy(true)
    try {
      // Un enregistrement automatique en cours finit d'abord : jamais deux Drafts.
      while (writing.current) await new Promise((resolve) => setTimeout(resolve, 100))
      writing.current = true
      let id: string
      try {
        id = await write(true)
      } finally {
        writing.current = false
      }
      await saveProjectSettings(id, { teamMode: form.teamMode, setupStep: 2 })
      if (form.teamMode !== 'solo') {
        await addTeammates(
          id,
          Object.entries(teammates).map(([profileId, projectRole]) => ({ profileId, projectRole })),
        )
      }
      await onSaved(id)
    } catch (saveError) {
      setError(errorMessage(saveError, 'The project could not be saved'))
    } finally {
      setBusy(false)
    }
  }

  const others = (members.data ?? []).filter(
    (member) => member.status === 'active' && member.profile_id !== profileId,
  )

  return (
    <div className="flex flex-col gap-5">
      {!setup && <DuplicateList onDuplicate={setDuplicating} />}

      <Card className="flex flex-col gap-5">
        <h2 className="font-display text-[19px] font-bold text-ink">1. The project</h2>

        <BriefStudio
          target="project"
          orgId={orgId}
          profileId={profileId}
          video={setup ? (savedBrief ? { url: savedBrief.url, visibility: savedBrief.visibility } : null) : pendingBrief}
          onVideo={async (input) => {
            if (!setup) return setPendingBrief({ ...input, visibility: 'applicants' })
            await briefs.save.mutateAsync({
              projectId: setup.project.id,
              roleId: null,
              url: input.url,
              mediaAssetId: input.mediaAssetId,
              durationS: input.durationS,
              visibility: savedBrief?.visibility ?? 'applicants',
            })
          }}
          onVisibility={(visibility) => {
            if (!setup) setPendingBrief((current) => (current ? { ...current, visibility } : current))
            else if (savedBrief) briefs.visibility.mutate({ id: savedBrief.id, visibility })
          }}
          onRemove={() => {
            if (!setup) setPendingBrief(null)
            else if (savedBrief) briefs.remove.mutate(savedBrief.id)
          }}
          onApply={applyBrief}
        />

        <FormField label="Poster" plainLabel optional>
          <PosterField profileId={profileId} value={form.posterUrl} onChange={(url) => set('posterUrl', url)} />
        </FormField>

        <TextField
          id={fieldId('title')}
          label="Title"
          plainLabel
          fieldSize="lg"
          placeholder="No Criminal Record"
          value={form.title}
          error={errors.title}
          onChange={(event) => set('title', event.target.value)}
        />

        <div className="grid gap-4 sm:grid-cols-2">
          <FormField label="Type" htmlFor={fieldId('productionType')} plainLabel>
            <SelectInput
              id={fieldId('productionType')}
              fieldSize="lg"
              value={form.productionType}
              onChange={(event) => set('productionType', event.target.value)}
            >
              {PRODUCTION_TYPES.map((type) => (
                <option key={type} value={type}>
                  {type}
                </option>
              ))}
            </SelectInput>
          </FormField>
          <TextField
            id={fieldId('genre')}
            label="Genre"
            plainLabel
            optional
            fieldSize="lg"
            placeholder="Psychological thriller"
            value={form.genre}
            onChange={(event) => set('genre', event.target.value)}
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            id={fieldId('companyName')}
            label="Production company"
            plainLabel
            optional
            fieldSize="lg"
            value={form.companyName}
            onChange={(event) => set('companyName', event.target.value)}
          />
          <TextField
            id={fieldId('directorName')}
            label="Director"
            plainLabel
            optional
            fieldSize="lg"
            value={form.directorName}
            onChange={(event) => set('directorName', event.target.value)}
          />
        </div>

        <div className="grid gap-4 sm:grid-cols-3">
          <TextField
            id={fieldId('location')}
            label="Location"
            plainLabel
            fieldSize="lg"
            placeholder="Los Angeles"
            value={form.location}
            error={errors.location}
            onChange={(event) => set('location', event.target.value)}
          />
          <TextField
            id={fieldId('deadline')}
            label="Deadline"
            plainLabel
            fieldSize="lg"
            type="date"
            value={form.deadline}
            error={errors.deadline}
            onChange={(event) => set('deadline', event.target.value)}
          />
          <TextField
            id={fieldId('pay')}
            label="Pay"
            plainLabel
            optional
            fieldSize="lg"
            placeholder="SAG scale + 10%"
            value={form.pay}
            onChange={(event) => set('pay', event.target.value)}
          />
        </div>

        <FormField label="Visibility" plainLabel>
          <div role="radiogroup" aria-label="Visibility" className="grid gap-2 sm:grid-cols-3">
            {VISIBILITY_OPTIONS.map((option) => {
              const active = form.visibility === option.value
              return (
                <button
                  key={option.value}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => set('visibility', option.value)}
                  className={cn(
                    'flex flex-col gap-1 rounded-field border p-3 text-left transition-colors',
                    active ? 'border-ink bg-paper' : 'border-line hover:border-ink/30',
                  )}
                >
                  <span className="inline-flex items-center gap-1.5 text-[14px] font-semibold text-ink">
                    <VisibilityIcon visibility={option.value} />
                    {option.label}
                  </span>
                  <span className="text-[12.5px] text-muted">{option.hint}</span>
                </button>
              )
            })}
          </div>
        </FormField>

        <FormField
          label="Instructions"
          htmlFor={fieldId('instructions')}
          plainLabel
          optional
          hint="What every talent reads before applying: the project, the tone, how to send a tape."
        >
          <TextArea
            id={fieldId('instructions')}
            rows={3}
            value={form.instructions}
            onChange={(event) => set('instructions', event.target.value)}
          />
        </FormField>

        <FormField label="Team mode" plainLabel hint={TEAM_MODE_HINT[form.teamMode]}>
          <SegmentedControl
            options={(['solo', 'team', 'large_team'] as TeamModeDb[]).map((mode) => ({
              value: mode,
              label: TEAM_MODE_LABEL[mode],
            }))}
            value={form.teamMode}
            onChange={(value) => value && set('teamMode', value as TeamModeDb)}
          />
        </FormField>

        {form.teamMode !== 'solo' && (
          <section className="flex flex-col gap-2 rounded-field bg-paper p-4" aria-label="Add teammates">
            <h3 className="inline-flex items-center gap-1.5 text-[15px] font-semibold text-ink">
              <Users className="h-4 w-4" aria-hidden /> Add teammates
              <span className="text-[13px] font-normal text-muted">Optional</span>
            </h3>
            <p className="text-[13px] text-muted">
              You are Project Admin and Decider. Give each teammate a role on this project.
            </p>
            {members.isLoading ? (
              <Spinner />
            ) : others.length === 0 ? (
              <p className="text-[13px] text-muted">Nobody else in {orgName} yet. Invite your team from the Team page.</p>
            ) : (
              <ul className="flex flex-col divide-y divide-line">
                {others.map((member) => {
                  const name =
                    [member.profile?.first_name, member.profile?.last_name].filter(Boolean).join(' ') || 'A teammate'
                  return (
                    <li key={member.profile_id} className="flex items-center justify-between gap-3 py-2">
                      <span className="min-w-0 truncate text-[14px] text-ink">{name}</span>
                      <SelectInput
                        aria-label={`Role of ${name} on this project`}
                        value={teammates[member.profile_id] ?? ''}
                        onChange={(event) =>
                          setTeammates((current) => {
                            const next = { ...current }
                            if (event.target.value) next[member.profile_id] = event.target.value as ProjectRoleDb
                            else delete next[member.profile_id]
                            return next
                          })
                        }
                        className="w-40"
                      >
                        <option value="">Not on this project</option>
                        {(['decider', 'reviewer', 'viewer'] as ProjectRoleDb[]).map((role) => (
                          <option key={role} value={role}>
                            {PROJECT_ROLE_LABEL[role]}
                          </option>
                        ))}
                      </SelectInput>
                    </li>
                  )
                })}
              </ul>
            )}
          </section>
        )}

        {error && <FormError>{error}</FormError>}

        <div className="flex justify-end">
          {autosaved !== 'idle' && (
            <span className="text-[12.5px] text-muted" aria-live="polite">
              {autosaved === 'saving' ? 'Saving draft…' : 'Draft saved'}
            </span>
          )}
          <Button onClick={save} disabled={busy} icon={busy ? <Spinner /> : <ArrowRight className="h-4 w-4" />}>
            {setup ? 'Save and continue' : 'Create and add roles'}
          </Button>
        </div>
      </Card>

      {duplicating && (
        <DuplicateDialog
          source={duplicating}
          onClose={() => setDuplicating(null)}
          onDone={(id) => {
            toast(`Duplicated from ${duplicating.title}. The original is untouched.`)
            navigate(`/studio/projects/${id}/setup?step=1`, { replace: true })
          }}
        />
      )}
    </div>
  )
}

const TEAM_MODE_HINT: Record<TeamModeDb, string> = {
  solo: 'One person reviews and decides. Ratings and assignments are hidden.',
  team: 'A few people: Reviewers rate and shortlist, Deciders make the calls.',
  large_team: 'Many reviewers: auditions are split into individual queues.',
}

/** « Start from an existing project » : une ligne par projet, un bouton Duplicate. */
function DuplicateList({ onDuplicate }: { onDuplicate: (source: { id: string; title: string }) => void }) {
  const { profile } = useAuth()
  const { organization } = useCurrentOrganization(profile?.id)
  const projects = useOrgProjects(organization?.id)
  const [open, setOpen] = useState(false)
  const list = projects.data ?? []
  if (projects.isLoading || list.length === 0) return null
  return (
    <Card className="flex flex-col gap-3">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
        className="flex items-center justify-between text-left"
      >
        <span>
          <span className="block font-display text-[16px] font-bold text-ink">Start from an existing project</span>
          <span className="block text-[13px] text-muted">
            Copies the setup, team and roles; never the title, dates, auditions or decisions.
          </span>
        </span>
        <span className="text-[13px] font-semibold text-link">{open ? 'Hide' : `Show ${list.length}`}</span>
      </button>
      {open && (
        <ul className="flex flex-col divide-y divide-line">
          {list.map((project) => (
            <li key={project.id} className="flex items-center gap-3 py-2.5">
              <span className="h-12 w-9 shrink-0 overflow-hidden rounded-[8px] bg-line">
                {project.poster_url && <PosterImage src={project.poster_url} />}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[14px] font-semibold text-ink">{project.title}</span>
                <span className="block truncate text-[12.5px] text-muted">
                  {[project.production_type, project.genre, PROJECT_STATUS_LABEL[project.status]].filter(Boolean).join(' · ')}
                </span>
              </span>
              <Button size="sm" variant="secondary" onClick={() => onDuplicate({ id: project.id, title: project.title })}>
                Duplicate
              </Button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  )
}

function DuplicateDialog({
  source,
  onClose,
  onDone,
}: {
  source: { id: string; title: string }
  onClose: () => void
  onDone: (projectId: string) => void
}) {
  const [title, setTitle] = useState('')
  const [options, setOptions] = useState({ poster: true, brief: true, roles: true })
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  async function run() {
    if (!title.trim()) {
      setError('Give the new project a title')
      revealField('duplicate-title')
      return
    }
    setBusy(true)
    setError(null)
    try {
      const id = await duplicateProject(source.id, title, options)
      track('project_duplicated', { project_id: id, from: source.id })
      onDone(id)
    } catch (runError) {
      setError(errorMessage(runError, 'The project could not be duplicated'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <EditModal open title={`Duplicate ${source.title}`} onClose={onClose}>
      <div className="flex flex-col gap-4">
        <p className="text-[13px] text-muted">
          A new Draft with the same type, genre, company, director, pay, location, instructions, visibility, team
          mode and team. Never the title, dates, deadline, auditions, ratings, statuses, Wall or history.
        </p>
        <TextField
          id="duplicate-title"
          label="New title"
          plainLabel
          value={title}
          error={error && !title.trim() ? error : null}
          onChange={(event) => setTitle(event.target.value)}
        />
        <div className="flex flex-col gap-2">
          <Checkbox id="dup-poster" checked={options.poster} onChange={(checked) => setOptions((o) => ({ ...o, poster: checked }))} label="Copy the poster" />
          <Checkbox id="dup-brief" checked={options.brief} onChange={(checked) => setOptions((o) => ({ ...o, brief: checked }))} label="Copy the brief videos" />
          <Checkbox id="dup-roles" checked={options.roles} onChange={(checked) => setOptions((o) => ({ ...o, roles: checked }))} label="Copy the roles (as Draft)" />
        </div>
        {error && title.trim() && <FormError>{error}</FormError>}
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={run} disabled={busy} icon={busy ? <Spinner /> : undefined}>
            Duplicate
          </Button>
        </div>
      </div>
    </EditModal>
  )
}

// ── Step 2 · Roles ───────────────────────────────────────────────────────────

export function roleToInput(role: RoleRow): RoleInput {
  return {
    name: role.name,
    description: role.description,
    roleType: role.role_type,
    roleGroup: role.role_group,
    genderPref: role.gender_pref,
    playingAgeMin: role.playing_age_min,
    playingAgeMax: role.playing_age_max,
    location: role.location,
    languages: role.languages ?? [],
    accents: role.accents ?? [],
    skills: role.skills ?? [],
    requirements: role.requirements,
    compensation: role.compensation,
    selftapeInstructions: role.selftape_instructions,
    selfTapeRequired: role.self_tape_required,
    sidesUrl: role.sides_url,
    talentType: role.talent_type,
    selftapeMaxSeconds: role.selftape_max_seconds,
  }
}

function RolesStep({
  setup,
  mutations,
  onChanged,
  onBack,
  onNext,
}: {
  setup: Setup
  mutations: StudioMutations
  onChanged: () => Promise<unknown>
  onBack: () => void
  onNext: () => Promise<void>
}) {
  const toast = useToast()
  const [draft, setDraft] = useState<RoleInput | null>(setup.roles.length === 0 ? { name: '', roleType: 'lead' } : null)
  const [editing, setEditing] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const castingId = setup.casting?.id

  async function saveRole() {
    if (!draft || !castingId) return
    setError(null)
    if (!draft.name.trim()) {
      setError('A role needs a name')
      revealField('role-form')
      return
    }
    if (draft.playingAgeMin != null && draft.playingAgeMax != null && draft.playingAgeMin > draft.playingAgeMax) {
      setError('The upper age must be greater than the lower one')
      revealField('role-age-to')
      return
    }
    setBusy(true)
    try {
      if (editing) {
        await mutations.updateRole.mutateAsync({ id: editing, input: draft })
        toast('Role saved')
      } else {
        await mutations.createRole.mutateAsync({ castingId, input: { ...draft, sortOrder: setup.roles.length } })
        track('role_created', { project_id: setup.project.id })
        toast('Role added')
      }
      await onChanged()
      setDraft(null)
      setEditing(null)
    } catch (saveError) {
      setError(errorMessage(saveError, 'The role could not be saved'))
    } finally {
      setBusy(false)
    }
  }

  async function removeRole(role: RoleRow) {
    if (!window.confirm(`Delete the role « ${role.name} »?`)) return
    try {
      await mutations.deleteRole.mutateAsync(role.id)
      await onChanged()
    } catch (deleteError) {
      setError(errorMessage(deleteError, 'The role could not be deleted'))
    }
  }

  return (
    <Card className="flex flex-col gap-5">
      <div>
        <h2 className="font-display text-[19px] font-bold text-ink">2. Roles</h2>
        <p className="mt-1 text-[14px] text-muted">
          Each role needs a name, a description and audition instructions before it can go live.
        </p>
      </div>

      {setup.roles.length > 0 && (
        <ul className="flex flex-col divide-y divide-line rounded-field border border-line">
          {setup.roles.map((role) => {
            const missing = roleMissing(role)
            return (
              <li key={role.id} className="flex items-start gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-ink">{role.name}</span>
                    <Tag>{ROLE_TYPE_LABEL[role.role_type]}</Tag>
                    {role.published_at ? <Tag tone="good">Live</Tag> : <Tag>Draft</Tag>}
                  </p>
                  <p className={cn('mt-0.5 text-[12.5px]', missing.length ? 'text-signal-no' : 'text-muted')}>
                    {missing.length ? `Still needs ${missing.join(', ')}` : role.description}
                  </p>
                </div>
                <button
                  type="button"
                  aria-label={`Edit ${role.name}`}
                  onClick={() => {
                    setEditing(role.id)
                    setDraft(roleToInput(role))
                    revealField('role-form')
                  }}
                  className="flex h-8 w-8 items-center justify-center rounded-full text-muted hover:bg-ink/5 hover:text-ink"
                >
                  <Pencil className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  aria-label={`Delete ${role.name}`}
                  onClick={() => removeRole(role)}
                  className="flex h-8 w-8 items-center justify-center rounded-full text-muted hover:bg-signal-no/10 hover:text-signal-no"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </li>
            )
          })}
        </ul>
      )}

      {draft ? (
        <div id="role-form" tabIndex={-1} className="outline-none">
          <RoleForm
            draft={draft}
            onChange={setDraft}
            onAdd={saveRole}
            onCancel={setup.roles.length ? () => (setDraft(null), setEditing(null)) : undefined}
            busy={busy}
            submitLabel={editing ? 'Save role' : 'Add this role'}
          />
        </div>
      ) : (
        <Button
          variant="secondary"
          icon={<Plus className="h-4 w-4" />}
          onClick={() => setDraft({ name: '', roleType: 'supporting' })}
          className="self-start"
        >
          Add role
        </Button>
      )}

      {error && <FormError>{error}</FormError>}

      <div className="flex justify-between gap-2">
        <Button variant="ghost" icon={<ArrowLeft className="h-4 w-4" />} onClick={onBack}>
          The project
        </Button>
        <Button
          disabled={setup.roles.length === 0 || busy}
          icon={<ArrowRight className="h-4 w-4" />}
          onClick={async () => {
            setBusy(true)
            try {
              await onNext()
            } finally {
              setBusy(false)
            }
          }}
        >
          Review & publish
        </Button>
      </div>
    </Card>
  )
}

// ── Step 3 · Review & publish ────────────────────────────────────────────────

function ReviewStep({
  setup,
  mayPublish,
  onBack,
  onEdit,
  onPublished,
}: {
  setup: Setup
  mayPublish: boolean
  onBack: () => void
  onEdit: (step: 1 | 2) => void
  onPublished: () => void
}) {
  const { project, casting, roles } = setup
  const drafts = roles.filter((role) => !role.published_at)
  const [checked, setChecked] = useState<Set<string>>(() => new Set(drafts.map((role) => role.id)))
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [published, setPublished] = useState(false)
  const checkedIds = useMemo(() => [...checked].sort(), [checked])

  const missing = useQuery({
    queryKey: ['publish-missing', project.id, checkedIds, casting?.updated_at, roles.map((role) => role.updated_at)],
    queryFn: () => publishMissing(project.id, checkedIds),
  })
  const items = missing.data ?? []
  const ready = !missing.isLoading && items.length === 0

  async function publish() {
    setBusy(true)
    setError(null)
    try {
      await publishProject(project.id, checkedIds)
      track('casting_published', { project_id: project.id, roles: checkedIds.length })
      setPublished(true)
      onPublished()
    } catch (publishError) {
      setError(errorMessage(publishError, 'The project could not be published'))
    } finally {
      setBusy(false)
    }
  }

  const visibility = (casting?.visibility as Visibility | undefined) ?? 'public'

  return (
    <Card className="flex flex-col gap-5">
      <h2 className="font-display text-[19px] font-bold text-ink">3. Review & publish</h2>

      <section className="flex gap-4">
        <span className="h-28 w-20 shrink-0 overflow-hidden rounded-btn bg-line">
          {project.poster_url && <PosterImage src={project.poster_url} />}
        </span>
        <dl className="grid min-w-0 flex-1 grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1 text-[13.5px]">
          <Summary label="Title" value={project.title} />
          <Summary label="Type" value={[project.production_type, project.genre].filter(Boolean).join(' · ')} />
          <Summary label="Company" value={project.company_name} />
          <Summary label="Director" value={project.director_name} />
          <Summary label="Location" value={casting?.location} />
          <Summary label="Deadline" value={casting?.deadline_at ? formatDate(casting.deadline_at) : null} />
          <Summary label="Pay" value={casting?.compensation} />
          <Summary
            label="Visibility"
            value={
              <span className="inline-flex items-center gap-1">
                <VisibilityIcon visibility={visibility} />
                {VISIBILITY_LABEL[visibility]}
              </span>
            }
          />
          <Summary label="Team mode" value={TEAM_MODE_LABEL[project.team_mode]} />
        </dl>
        <button type="button" onClick={() => onEdit(1)} className="self-start text-[13px] font-semibold text-link hover:underline">
          Edit
        </button>
      </section>

      <section className="flex flex-col gap-2">
        <div className="flex items-baseline justify-between">
          <h3 className="text-[15px] font-semibold text-ink">Roles</h3>
          <button type="button" onClick={() => onEdit(2)} className="text-[13px] font-semibold text-link hover:underline">
            Edit roles
          </button>
        </div>
        <ul className="flex flex-col divide-y divide-line rounded-field border border-line">
          {roles.map((role) => {
            const roleMiss = roleMissing(role)
            return (
              <li key={role.id} className="flex items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-ink">{role.name}</span>
                    <Tag>{ROLE_TYPE_LABEL[role.role_type]}</Tag>
                  </p>
                  {roleMiss.length > 0 && <p className="text-[12.5px] text-signal-no">Still needs {roleMiss.join(', ')}</p>}
                </div>
                {role.published_at ? (
                  <Tag tone="good">Live</Tag>
                ) : (
                  <Checkbox
                    id={`publish-${role.id}`}
                    checked={checked.has(role.id)}
                    onChange={(value) =>
                      setChecked((current) => {
                        const next = new Set(current)
                        if (value) next.add(role.id)
                        else next.delete(role.id)
                        return next
                      })
                    }
                    label="Publish now"
                  />
                )}
              </li>
            )
          })}
        </ul>
        <p className="text-[12.5px] text-muted">Unchecked roles stay Draft, invisible to talents, until « Publish role ».</p>
      </section>

      {items.length > 0 && (
        <div role="status" className="rounded-field border border-signal-maybe/40 bg-signal-maybe/10 px-4 py-3 text-[13.5px]">
          <p className="font-semibold text-ink">Before you can publish:</p>
          <ul className="mt-1 list-disc pl-5 text-ink">
            {items.map((item) => (
              <li key={item}>{item}</li>
            ))}
          </ul>
        </div>
      )}

      {error && <FormError>{error}</FormError>}

      <div className="flex justify-between gap-2">
        <Button variant="ghost" icon={<ArrowLeft className="h-4 w-4" />} onClick={onBack}>
          Roles
        </Button>
        <Button
          onClick={publish}
          disabled={!ready || !mayPublish || busy}
          title={!mayPublish ? 'Only a Project Admin or a Decider can publish' : undefined}
          icon={busy ? <Spinner /> : <Send className="h-4 w-4" />}
        >
          Publish
        </Button>
      </div>

      {published && casting && <PublishedDialog castingId={casting.id} visibility={visibility} title={project.title} />}
    </Card>
  )
}

function Summary({ label, value }: { label: string; value: ReactNode }) {
  return (
    <>
      <dt className="text-muted">{label}</dt>
      <dd className={cn('min-w-0 truncate', value ? 'text-ink' : 'text-muted/70')}>{value || 'Not set'}</dd>
    </>
  )
}

/** S‑13 · Open ou Unlisted : « Copy link » + « Invite talents » ; Closed : « Invite talents » seulement. */
function PublishedDialog({ castingId, visibility, title }: { castingId: string; visibility: Visibility; title: string }) {
  const navigate = useNavigate()
  const toast = useToast()
  const link = `${window.location.origin}/casting/${castingId}`
  const projectUrl = `/studio/casting/${castingId}/review`
  return (
    <EditModal open title={`${title} is Live`} onClose={() => navigate(projectUrl)}>
      <div className="flex flex-col gap-4">
        <p className="text-[14px] text-ink">
          {visibility === 'invite_only'
            ? 'Closed: only the talents you invite can see it and apply.'
            : visibility === 'private_link'
              ? 'Unlisted: anyone with the link can apply.'
              : 'Open: talents can find it and apply.'}
        </p>
        {visibility !== 'invite_only' && (
          <div className="flex items-center gap-2 rounded-field border border-line bg-paper px-3 py-2">
            <span className="min-w-0 flex-1 truncate font-mono text-[12.5px] text-muted">{link}</span>
            <Button
              size="sm"
              variant="secondary"
              icon={<Copy className="h-3.5 w-3.5" />}
              onClick={async () => {
                await navigator.clipboard?.writeText(link).catch(() => {})
                toast('Link copied')
              }}
            >
              Copy link
            </Button>
          </div>
        )}
        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="secondary" icon={<Users className="h-4 w-4" />} onClick={() => navigate(`${projectUrl}?invite=1`)}>
            Invite talents
          </Button>
          <Button onClick={() => navigate(projectUrl)} icon={<ArrowRight className="h-4 w-4" />}>
            Go to project
          </Button>
        </div>
      </div>
    </EditModal>
  )
}

/** « Duplicated from » : le lien vers le projet d'origine, jamais modifié. */
function DuplicatedFrom({ sourceId }: { sourceId: string }) {
  const source = useQuery({ queryKey: ['project-setup', sourceId], queryFn: () => getProjectSetup(sourceId) })
  const title = source.data?.project.title
  const castingId = source.data?.casting?.id
  if (!title) return null
  return (
    <p className="mt-1 text-[13px] text-muted">
      Duplicated from{' '}
      {castingId ? (
        <Link to={`/studio/casting/${castingId}/review`} className="font-semibold text-link hover:underline">
          {title}
        </Link>
      ) : (
        <span className="font-semibold text-ink">{title}</span>
      )}
    </p>
  )
}
