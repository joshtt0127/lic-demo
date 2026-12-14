import { useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft, ArrowRight, Check, Plus } from 'lucide-react'
import {
  Button,
  Card,
  Checkbox,
  FormError,
  FormField,
  Input,
  SelectInput,
  Spinner,
  Tag,
  TextField,
} from '@/components/ui'
import { TextArea } from '@/components/EditModal'
import { EmptyState } from '@/components/EmptyState'
import { SegmentedControl } from '@/components/form/SegmentedControl'
import { MultiSelect } from '@/components/form/MultiSelect'
import { PosterField } from '@/components/upload/PosterField'
import { SidesField } from '@/components/upload/SidesField'
import { BriefStudio, type BriefVideoValue } from '@/features/briefs/BriefStudio'
import { useBriefMutations, useProjectBriefs } from '@/features/briefs/queries'
import {
  toCastingDraft,
  toProjectDraft,
  toRoleDraft,
  type Accepted,
} from '@/features/briefs/mapping'
import type { BriefVisibility } from '@/types/database'
import { useToast } from '@/components/Toast'
import { useAuth } from '@/features/auth/AuthProvider'
import { useCurrentOrganization } from '@/features/organizations/queries'
import { can } from '@/lib/access'
import { useOrgProjects, useStudioMutations } from '@/features/studio/queries'
import { useLanguagesCatalog, useSkillsCatalog } from '@/features/talent/queries'
import { track } from '@/lib/analytics'
import { errorMessage } from '@/lib/supabase'
import { cn } from '@/lib/cn'
import { languageFlag } from '@/lib/languageFlags'
import type { RoleInput } from '@/data/repositories/castings'
import { PosterImage } from '@/components/PosterImage'
import { ROLE_TYPE_OPTIONS } from '@/features/projects/lifecycle'

/**
 * Create a casting call — the production-side equivalent of the talent
 * onboarding: three steps, each one a real write.
 *
 *   1. the project (an existing one, or a new one created here)
 *   2. the casting call itself
 *   3. its roles, then publish
 *
 * Nothing is kept in local state beyond the current step: the project and the
 * casting are inserted as you go, so leaving mid-way leaves a real draft behind
 * rather than losing everything.
 */

/** Les trois portées d'une annonce, dites avec les mots de la production. */
export const VISIBILITIES: {
  value: 'public' | 'private_link' | 'invite_only'
  label: string
  hint: string
}[] = [
  { value: 'public', label: 'Everyone', hint: 'Listed, shareable, open to applications.' },
  { value: 'private_link', label: 'Anyone with the link', hint: 'Not listed anywhere.' },
  { value: 'invite_only', label: 'Invited talents only', hint: 'You choose who sees it.' },
]

export const PRODUCTION_TYPES = [
  'Film',
  'TV series',
  'Short film',
  'Commercial',
  'Music video',
  'Theatre',
  'Reality TV',
  'Documentary',
  'Voice over',
]

export function NewCastingPage() {
  const navigate = useNavigate()
  const toast = useToast()
  const { profile } = useAuth()
  const { organization, isLoading: orgLoading } = useCurrentOrganization(profile?.id)
  const projects = useOrgProjects(organization?.id)
  const mutations = useStudioMutations(organization?.id, profile?.id)

  // 1 = le projet et son annonce, 3 = les rôles (l'ancienne étape 2 est fusionnée dans la 1).
  const [step, setStep] = useState<1 | 3>(1)
  const [createdProjectId, setCreatedProjectId] = useState<string | null>(null)
  const [projectId, setProjectId] = useState<string | null>(null)
  const [castingId, setCastingId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)

  // Step 1 — project
  const [mode, setMode] = useState<'existing' | 'new'>('existing')
  const [project, setProject] = useState({
    title: '',
    productionType: 'Film',
    genre: '',
    companyName: organization?.name ?? '',
    directorName: '',
    shootingLocation: '',
    shootingStart: '',
    shootingEnd: '',
    synopsis: '',
    directorBrief: '',
    posterUrl: null as string | null,
  })

  // Step 2 — casting call
  const [casting, setCasting] = useState({
    title: '',
    description: '',
    location: '',
    deadlineAt: '',
    visibility: 'public' as 'public' | 'private_link' | 'invite_only',
    compensation: '',
  })

  // Step 3 — roles
  const [roles, setRoles] = useState<RoleInput[]>([])
  const [roleDraft, setRoleDraft] = useState<RoleInput>({ name: '', roleType: 'lead' })

  // Brief Once — les vidéos pas encore rattachées (le projet ou le rôle
  // n'existe pas encore au moment où l'on se filme).
  type PendingBrief = BriefVideoValue & { mediaAssetId: string; durationS: number | null }
  const [projectBrief, setProjectBrief] = useState<PendingBrief | null>(null)
  const [roleBrief, setRoleBrief] = useState<PendingBrief | null>(null)
  const [roleBriefKey, setRoleBriefKey] = useState(0)
  const briefs = useBriefMutations()
  const languagesCatalog = useLanguagesCatalog()

  const selectedProject = (projects.data ?? []).find((item) => item.id === projectId) ?? null
  const existingBriefs = useProjectBriefs(mode === 'existing' ? projectId : null)
  const existingProjectBrief =
    (existingBriefs.data ?? []).find((brief) => brief.role_id === null) ?? null

  /** Les champs validés du brief projet remplissent le projet ET l'annonce. */
  function applyProjectBrief(accepted: Accepted) {
    const projectDraft = toProjectDraft(accepted)
    const castingDraft = toCastingDraft(accepted)
    if (mode === 'new') setProject((current) => ({ ...current, ...projectDraft }))
    setCasting((current) => ({ ...current, ...castingDraft }))
    toast('Brief applied — review the project and casting call fields below')
  }

  async function saveExistingBrief(
    roleId: string | null,
    input: { url: string; mediaAssetId: string; durationS: number | null },
    visibility: BriefVisibility = 'applicants',
  ) {
    if (!projectId) return
    await briefs.save.mutateAsync({
      projectId,
      roleId,
      url: input.url,
      mediaAssetId: input.mediaAssetId,
      durationS: input.durationS,
      visibility,
    })
  }

  if (orgLoading) {
    return <Card className="h-40" />
  }

  if (organization && !can(organization.role, 'casting:create')) {
    return (
      <EmptyState
        title="Your role cannot open a casting"
        description={`You are ${organization.name}'s ${organization.role.replace('_', ' ')}. Ask an owner or a casting director to create it — you will still review the candidates.`}
        action={
          <Link
            to="/studio/casting-calls"
            className="inline-flex h-11 items-center rounded-field bg-ink px-5 text-[14px] font-bold text-white"
          >
            Back to castings
          </Link>
        }
      />
    )
  }

  if (!organization) {
    return (
      <EmptyState
        title="You need an organization first"
        description="Castings belong to a team."
        action={
          <Link
            to="/onboarding"
            className="inline-flex h-11 items-center rounded-field bg-ink px-5 text-[14px] font-bold text-white"
          >
            Set up my organization
          </Link>
        }
      />
    )
  }

  /** Le projet (choisi ou créé), puis l'annonce : un seul geste pour la production. */
  async function submitAll() {
    setError(null)
    if (mode === 'existing' && !projectId) {
      setError('Pick a project, or create a new one')
      return
    }
    if (mode === 'new' && !project.title.trim()) {
      setError('Your project needs a title')
      return
    }
    if (!casting.title.trim()) {
      setError('Give this casting call a title')
      return
    }
    const id = await submitProject()
    if (id) await submitCasting(id)
  }

  async function submitProject(): Promise<string | null> {
    try {
      if (mode === 'existing') return projectId
      // Déjà créé lors d'un essai précédent (l'annonce avait échoué) : on ne le recrée pas.
      if (createdProjectId) return createdProjectId
      {
        const created = await mutations.createProject.mutateAsync({
          title: project.title,
          productionType: project.productionType,
          genre: project.genre || null,
          companyName: project.companyName || null,
          directorName: project.directorName || null,
          shootingLocation: project.shootingLocation || null,
          shootingStart: project.shootingStart || null,
          shootingEnd: project.shootingEnd || null,
          synopsis: project.synopsis || null,
          directorBrief: project.directorBrief || null,
          posterUrl: project.posterUrl,
          status: 'casting',
        })
        track('project_created', { project_id: created.id })
        setProjectId(created.id)
        setCreatedProjectId(created.id)
        if (projectBrief) {
          await briefs.save.mutateAsync({
            projectId: created.id,
            roleId: null,
            url: projectBrief.url,
            mediaAssetId: projectBrief.mediaAssetId,
            durationS: projectBrief.durationS,
            visibility: projectBrief.visibility,
          })
          track('brief_recorded', { target: 'project', project_id: created.id })
        }
        return created.id
      }
    } catch (submitError) {
      setError(errorMessage(submitError, 'Could not save the project'))
      return null
    }
  }

  async function submitCasting(projectId: string) {
    try {
      const created = await mutations.createCasting.mutateAsync({
        projectId,
        title: casting.title,
        description: casting.description || null,
        location: casting.location || null,
        deadlineAt: casting.deadlineAt ? new Date(casting.deadlineAt).toISOString() : null,
        compensation: casting.compensation || null,
        visibility: casting.visibility,
      })
      track('casting_created', { casting_id: created.id })
      setCastingId(created.id)
      setStep(3)
    } catch (submitError) {
      setError(errorMessage(submitError, 'Could not create the casting call'))
    }
  }

  async function addRole() {
    setError(null)
    if (!castingId) return
    if (!roleDraft.name.trim()) {
      setError('A role needs a name')
      return
    }
    if (
      roleDraft.playingAgeMin != null &&
      roleDraft.playingAgeMax != null &&
      roleDraft.playingAgeMin > roleDraft.playingAgeMax
    ) {
      setError('The upper playing age must be greater than the lower one')
      return
    }
    try {
      const created = await mutations.createRole.mutateAsync({
        castingId,
        input: { ...roleDraft, sortOrder: roles.length },
      })
      if (roleBrief && projectId) {
        await briefs.save.mutateAsync({
          projectId,
          roleId: created.id,
          url: roleBrief.url,
          mediaAssetId: roleBrief.mediaAssetId,
          durationS: roleBrief.durationS,
          visibility: roleBrief.visibility,
        })
        track('brief_recorded', { target: 'role', role_id: created.id })
      }
      setRoles((current) => [...current, roleDraft])
      setRoleDraft({ name: '', roleType: 'supporting' })
      setRoleBrief(null)
      setRoleBriefKey((key) => key + 1)
      toast('Role added')
    } catch (submitError) {
      setError(errorMessage(submitError, 'Could not add the role'))
    }
  }

  async function publish() {
    setError(null)
    if (!castingId) return
    if (roles.length === 0) {
      setError('Add at least one role before publishing')
      return
    }
    try {
      await mutations.setCastingStatus.mutateAsync({ id: castingId, status: 'published' })
      track('casting_published', { casting_id: castingId })
      toast('Casting published — talents can apply now')
      navigate(`/studio/casting/${castingId}`)
    } catch (submitError) {
      setError(errorMessage(submitError, 'Could not publish the casting call'))
    }
  }

  const busy =
    mutations.createProject.isPending ||
    mutations.createCasting.isPending ||
    mutations.createRole.isPending ||
    mutations.setCastingStatus.isPending

  return (
    <div className="mx-auto flex w-full max-w-[860px] flex-col gap-6">
      <div>
        <button
          onClick={() => navigate('/studio/casting-calls')}
          className="-ml-2 inline-flex h-9 items-center gap-1.5 rounded-btn px-2 text-sm font-medium text-muted transition-colors hover:bg-ink/5 hover:text-ink"
        >
          <ArrowLeft className="h-4 w-4" />
          Casting calls
        </button>
        <h1 className="mt-3 font-display text-[1.8rem] font-extrabold tracking-[-0.025em] text-ink sm:text-[2.2rem]">
          New casting
        </h1>
        <p className="mt-1 text-[15px] text-muted">
          Two steps: the project and its casting call, then the roles. Published roles are visible
          to talents immediately.
        </p>
      </div>

      <div className="flex items-center gap-2">
        {[1, 3].map((index) => (
          <span
            key={index}
            className={cn(
              'h-[3px] flex-1 rounded-full transition-colors',
              index <= step ? 'bg-ink' : 'bg-line',
            )}
          />
        ))}
      </div>

      {error && <FormError>{error}</FormError>}

      {/* ── Step 1 — project ── */}
      {step === 1 && (
        <Card className="flex flex-col gap-5">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-display text-[19px] font-bold text-ink">The project</h2>
            <SegmentedControl
              options={[
                { value: 'existing', label: 'Existing project' },
                { value: 'new', label: 'New project' },
              ]}
              value={mode}
              onChange={(value) => value && setMode(value as typeof mode)}
            />
          </div>

          {mode === 'existing' ? (
            projects.isLoading ? (
              <Card className="h-20" />
            ) : (projects.data?.length ?? 0) === 0 ? (
              <EmptyState
                compact
                title="No project yet"
                description="Create the project this casting belongs to."
                action={
                  <Button size="sm" onClick={() => setMode('new')}>
                    New project
                  </Button>
                }
              />
            ) : (
              <ul className="flex flex-col gap-2">
                {(projects.data ?? []).map((item) => (
                  <li key={item.id}>
                    <button
                      type="button"
                      onClick={() => setProjectId(item.id)}
                      className={cn(
                        'flex w-full items-center gap-3 rounded-field border p-3 text-left transition-colors',
                        projectId === item.id
                          ? 'border-ink bg-paper'
                          : 'border-line hover:border-ink/30',
                      )}
                    >
                      <span className="h-12 w-10 shrink-0 overflow-hidden rounded-btn bg-line">
                        {item.poster_url && (
                          <PosterImage src={item.poster_url} />
                        )}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-[15px] font-bold text-ink">
                          {item.title}
                        </span>
                        <span className="block truncate text-[13px] text-muted">
                          {[item.production_type, item.company_name].filter(Boolean).join(' · ')}
                        </span>
                      </span>
                      <Tag tone="neutral">{item.status}</Tag>
                      {projectId === item.id && <Check className="h-4 w-4 text-ink" />}
                    </button>
                  </li>
                ))}
              </ul>
            )
          ) : null}

          {mode === 'existing' && selectedProject && (
            <BriefStudio
              target="project"
              orgId={organization.id}
              profileId={profile?.id}
              video={
                existingProjectBrief
                  ? { url: existingProjectBrief.url, visibility: existingProjectBrief.visibility }
                  : null
              }
              onVideo={(input) =>
                saveExistingBrief(null, input, existingProjectBrief?.visibility ?? 'applicants')
              }
              onVisibility={(visibility) =>
                existingProjectBrief &&
                briefs.visibility.mutate({ id: existingProjectBrief.id, visibility })
              }
              onRemove={
                existingProjectBrief ? () => briefs.remove.mutate(existingProjectBrief.id) : undefined
              }
              onApply={applyProjectBrief}
            />
          )}

          {mode === 'existing' && selectedProject && (
            <FormField label="Poster" plainLabel optional>
              <PosterField
                profileId={profile?.id}
                value={selectedProject.poster_url}
                saving={mutations.setProjectPoster.isPending}
                onChange={async (url) => {
                  await mutations.setProjectPoster.mutateAsync({ id: selectedProject.id, posterUrl: url })
                  toast(url ? 'Poster saved' : 'Poster removed')
                }}
              />
            </FormField>
          )}

          {mode === 'new' && (
            <div className="flex flex-col gap-4">
              <BriefStudio
                target="project"
                orgId={organization.id}
                profileId={profile?.id}
                video={projectBrief}
                onVideo={(input) => setProjectBrief({ ...input, visibility: 'applicants' })}
                onVisibility={(visibility) =>
                  setProjectBrief((current) => (current ? { ...current, visibility } : current))
                }
                onRemove={() => setProjectBrief(null)}
                onApply={applyProjectBrief}
              />

              <FormField label="Poster" plainLabel optional>
                <PosterField
                  profileId={profile?.id}
                  value={project.posterUrl}
                  onChange={(url) => setProject((current) => ({ ...current, posterUrl: url }))}
                />
              </FormField>

              <TextField
                label="Project title"
                plainLabel
                fieldSize="lg"
                value={project.title}
                onChange={(event) =>
                  setProject((current) => ({ ...current, title: event.target.value }))
                }
              />

              <div className="grid gap-4 sm:grid-cols-2">
                <FormField label="Production type" htmlFor="production-type" plainLabel>
                  <SelectInput
                    id="production-type"
                    fieldSize="lg"
                    value={project.productionType}
                    onChange={(event) =>
                      setProject((current) => ({ ...current, productionType: event.target.value }))
                    }
                  >
                    {PRODUCTION_TYPES.map((type) => (
                      <option key={type} value={type}>
                        {type}
                      </option>
                    ))}
                  </SelectInput>
                </FormField>
                <TextField
                  label="Genre"
                  plainLabel
                  optional
                  fieldSize="lg"
                  placeholder="Psychological thriller"
                  value={project.genre}
                  onChange={(event) =>
                    setProject((current) => ({ ...current, genre: event.target.value }))
                  }
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <TextField
                  label="Production company"
                  plainLabel
                  optional
                  fieldSize="lg"
                  value={project.companyName}
                  onChange={(event) =>
                    setProject((current) => ({ ...current, companyName: event.target.value }))
                  }
                />
                <TextField
                  label="Director"
                  plainLabel
                  optional
                  fieldSize="lg"
                  value={project.directorName}
                  onChange={(event) =>
                    setProject((current) => ({ ...current, directorName: event.target.value }))
                  }
                />
              </div>

              <div className="grid gap-4 sm:grid-cols-3">
                <TextField
                  label="Shooting location"
                  plainLabel
                  optional
                  fieldSize="lg"
                  placeholder="Los Angeles"
                  value={project.shootingLocation}
                  onChange={(event) =>
                    setProject((current) => ({ ...current, shootingLocation: event.target.value }))
                  }
                />
                <TextField
                  label="Shoot starts"
                  plainLabel
                  optional
                  fieldSize="lg"
                  type="date"
                  value={project.shootingStart}
                  onChange={(event) =>
                    setProject((current) => ({ ...current, shootingStart: event.target.value }))
                  }
                />
                <TextField
                  label="Shoot ends"
                  plainLabel
                  optional
                  fieldSize="lg"
                  type="date"
                  value={project.shootingEnd}
                  onChange={(event) =>
                    setProject((current) => ({ ...current, shootingEnd: event.target.value }))
                  }
                />
              </div>

              <FormField label="Synopsis" htmlFor="synopsis" plainLabel optional>
                <TextArea
                  id="synopsis"
                  rows={3}
                  value={project.synopsis}
                  onChange={(event) =>
                    setProject((current) => ({ ...current, synopsis: event.target.value }))
                  }
                />
              </FormField>

              <FormField
                label="Tone & intention"
                htmlFor="brief"
                plainLabel
                optional
                hint="The world, the tone, what the director wants talents to feel. Talents read it as the director’s note."
              >
                <TextArea
                  id="brief"
                  rows={3}
                  placeholder="What you are looking for, in the director’s words."
                  value={project.directorBrief}
                  onChange={(event) =>
                    setProject((current) => ({ ...current, directorBrief: event.target.value }))
                  }
                />
              </FormField>
            </div>
          )}

          {/* L'annonce, dans la même étape que le projet : le Project Brief Video
              remplit les deux, et la production voit tout ce qu'il a compris
              juste sous la vidéo — pas de champ versé dans une étape cachée. */}
          <div className="flex flex-col gap-5 border-t border-line pt-5">
            <div>
              <h2 className="font-display text-[19px] font-bold text-ink">The casting call</h2>
              <p className="mt-1 text-[14px] text-muted">
                Where and until when talents can apply. Your Project Brief Video fills these too.
              </p>
            </div>
            <TextField
              label="Casting title"
              plainLabel
              fieldSize="lg"
              value={casting.title}
              onChange={(event) =>
                setCasting((current) => ({ ...current, title: event.target.value }))
              }
            />

            <div className="grid gap-4 sm:grid-cols-2">
              <TextField
                label="Auditions location"
                plainLabel
                optional
                fieldSize="lg"
                placeholder="Los Angeles"
                value={casting.location}
                onChange={(event) =>
                  setCasting((current) => ({ ...current, location: event.target.value }))
                }
              />
              <TextField
                label="Application deadline"
                plainLabel
                optional
                fieldSize="lg"
                type="date"
                value={casting.deadlineAt}
                onChange={(event) =>
                  setCasting((current) => ({ ...current, deadlineAt: event.target.value }))
                }
              />
            </div>

            <TextField
              label="Compensation"
              plainLabel
              optional
              fieldSize="lg"
              placeholder="SAG scale + 10%"
              value={casting.compensation}
              onChange={(event) =>
                setCasting((current) => ({ ...current, compensation: event.target.value }))
              }
            />

            {/* Qui peut voir cette annonce. Posé ici plutôt qu'en base : les trois
                visibilités existent depuis la Phase 3, elles n'étaient nulle part
                à l'écran. */}
            <FormField label="Who can see it" plainLabel>
              <div className="grid gap-2 sm:grid-cols-3">
                {VISIBILITIES.map(({ value, label, hint }) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setCasting((current) => ({ ...current, visibility: value }))}
                    className={cn(
                      'rounded-field border p-3 text-left transition-colors',
                      casting.visibility === value
                        ? 'border-ink/30 bg-paper'
                        : 'border-line hover:border-ink/20',
                    )}
                  >
                    <span className="block text-[13.5px] font-bold text-ink">{label}</span>
                    <span className="mt-0.5 block text-[12px] leading-snug text-muted">{hint}</span>
                  </button>
                ))}
              </div>
            </FormField>

            <FormField label="Submission instructions" htmlFor="casting-description" plainLabel optional>
              <TextArea
                id="casting-description"
                rows={3}
                placeholder="What talents should know before applying."
                value={casting.description}
                onChange={(event) =>
                  setCasting((current) => ({ ...current, description: event.target.value }))
                }
              />
            </FormField>
          </div>

          <div className="flex justify-end border-t border-line pt-5">
            <button
              type="button"
              onClick={submitAll}
              disabled={busy}
              className="inline-flex h-13 items-center gap-2.5 rounded-field bg-ink px-7 py-3.5 text-[15px] font-bold text-white transition-colors hover:bg-ink/90 disabled:opacity-60"
            >
              {busy && <Spinner className="h-[18px] w-[18px]" />}
              Create and add roles
              {!busy && <ArrowRight className="h-[18px] w-[18px]" />}
            </button>
          </div>
        </Card>
      )}

      {/* ── Step 3 — roles ── */}
      {step === 3 && castingId && (
        <div className="flex flex-col gap-4">
          <Card className="flex flex-col gap-4">
            <div>
              <h2 className="font-display text-[19px] font-bold text-ink">Roles</h2>
              <p className="mt-1 text-[14px] text-muted">
                The criteria you set here are what talents read — and what the search matches on.
              </p>
            </div>

            {roles.length > 0 && (
              <ul className="flex flex-col divide-y divide-line">
                {roles.map((role, index) => (
                  <li key={`${role.name}-${index}`} className="flex items-center gap-3 py-3">
                    <Check className="h-4 w-4 shrink-0 text-signal-good" />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[15px] font-bold text-ink">
                        {role.name}
                      </span>
                      <span className="block truncate text-[13px] text-muted">
                        {[
                          role.roleType,
                          role.playingAgeMin && role.playingAgeMax
                            ? `${role.playingAgeMin}–${role.playingAgeMax}`
                            : null,
                          role.genderPref,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                    </span>
                  </li>
                ))}
              </ul>
            )}

            <BriefStudio
              key={roleBriefKey}
              target="role"
              compact
              orgId={organization.id}
              profileId={profile?.id}
              video={roleBrief}
              onVideo={(input) => setRoleBrief({ ...input, visibility: 'applicants' })}
              onVisibility={(visibility) =>
                setRoleBrief((current) => (current ? { ...current, visibility } : current))
              }
              onRemove={() => setRoleBrief(null)}
              onApply={(accepted) => {
                const draft = toRoleDraft(
                  accepted,
                  (languagesCatalog.data ?? []).map((language) => language.code),
                )
                setRoleDraft((current) => ({ ...current, ...draft }))
                toast('Role brief applied — review the criteria')
              }}
            />

            <RoleForm
              draft={roleDraft}
              onChange={setRoleDraft}
              onAdd={addRole}
              busy={mutations.createRole.isPending || briefs.save.isPending}
            />
          </Card>

          <div className="flex flex-wrap items-center justify-between gap-3">
            <Link
              to={`/studio/casting/${castingId}`}
              className="text-[14px] font-semibold text-muted hover:text-ink"
            >
              Save as draft and finish later
            </Link>
            <button
              type="button"
              onClick={publish}
              disabled={busy || roles.length === 0}
              className="inline-flex h-13 items-center gap-2.5 rounded-field bg-ink px-7 py-3.5 text-[15px] font-bold text-white transition-colors hover:bg-ink/90 disabled:opacity-60"
            >
              {busy && <Spinner className="h-[18px] w-[18px]" />}
              Publish casting
              {!busy && <ArrowRight className="h-[18px] w-[18px]" />}
            </button>
          </div>
        </div>
      )}
    </div>
  )
}

/** The role editor, shared by the creation flow and the casting detail. */
export function RoleForm({
  draft,
  onChange,
  onAdd,
  onCancel,
  busy,
  submitLabel = 'Add this role',
}: {
  draft: RoleInput
  onChange: (draft: RoleInput) => void
  onAdd: () => void
  onCancel?: () => void
  busy?: boolean
  submitLabel?: string
}) {
  const languages = useLanguagesCatalog()
  const skills = useSkillsCatalog()
  const { profile } = useAuth()

  const set = <K extends keyof RoleInput>(key: K, value: RoleInput[K]) =>
    onChange({ ...draft, [key]: value })

  return (
    <div className="flex flex-col gap-4 rounded-field bg-paper p-4">
      <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_auto]">
        <TextField
          label="Role name"
          plainLabel
          fieldSize="lg"
          placeholder="Inspectrice Chloé Marchand"
          value={draft.name}
          onChange={(event) => set('name', event.target.value)}
        />
        <FormField label="Role type" plainLabel>
          <SegmentedControl
            variant="pills"
            options={[
              ...ROLE_TYPE_OPTIONS,
              // Contestant stays readable on the roles that already have it.
              ...(draft.roleType === 'contestant' ? [{ value: 'contestant' as const, label: 'Contestant' }] : []),
            ]}
            value={draft.roleType ?? 'supporting'}
            onChange={(value) => value && set('roleType', value as RoleInput['roleType'])}
          />
        </FormField>
      </div>

      <TextField
        id="role-group"
        label="Role group"
        plainLabel
        optional
        maxLength={40}
        placeholder="The Parc family, The hospital…"
        hint="Groups appear as extra tabs on The Wall, next to Lead, Supporting and Day Player."
        value={draft.roleGroup ?? ''}
        onChange={(event) => set('roleGroup', event.target.value)}
      />

      <FormField label="Description" htmlFor="role-description" plainLabel hint="Needed to publish the role.">
        <TextArea
          id="role-description"
          rows={2}
          placeholder="Who this character is, in two lines."
          value={draft.description ?? ''}
          onChange={(event) => set('description', event.target.value)}
        />
      </FormField>

      <div className="grid gap-4 sm:grid-cols-4">
        <FormField label="Age from" htmlFor="role-age-from" plainLabel optional>
          <Input
            id="role-age-from"
            fieldSize="lg"
            type="number"
            min={0}
            max={120}
            value={draft.playingAgeMin ?? ''}
            onChange={(event) =>
              set('playingAgeMin', event.target.value ? Number(event.target.value) : null)
            }
          />
        </FormField>
        <FormField label="Age to" htmlFor="role-age-to" plainLabel optional>
          <Input
            id="role-age-to"
            fieldSize="lg"
            type="number"
            min={0}
            max={120}
            value={draft.playingAgeMax ?? ''}
            onChange={(event) =>
              set('playingAgeMax', event.target.value ? Number(event.target.value) : null)
            }
          />
        </FormField>
        <FormField label="Gender" htmlFor="role-gender" plainLabel optional>
          <SelectInput
            id="role-gender"
            fieldSize="lg"
            value={draft.genderPref ?? ''}
            onChange={(event) => set('genderPref', event.target.value || null)}
          >
            <option value="">Any</option>
            <option value="Female">Female</option>
            <option value="Male">Male</option>
            <option value="Non-binary">Non-binary</option>
          </SelectInput>
        </FormField>
        <TextField
          label="Location"
          plainLabel
          optional
          fieldSize="lg"
          value={draft.location ?? ''}
          onChange={(event) => set('location', event.target.value)}
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Languages" htmlFor="role-languages" plainLabel optional>
          <MultiSelect
            inputId="role-languages"
            fieldSize="lg"
            options={(languages.data ?? []).map((language) => ({
              value: language.code,
              label: language.name,
              icon: languageFlag(language.code),
            }))}
            values={draft.languages ?? []}
            onChange={(values) => set('languages', values)}
            placeholder="Search a language…"
          />
        </FormField>
        <FormField label="Skills" htmlFor="role-skills" plainLabel optional>
          <MultiSelect
            inputId="role-skills"
            fieldSize="lg"
            options={(skills.data ?? []).map((skill) => ({
              value: skill.name,
              label: skill.name,
            }))}
            values={draft.skills ?? []}
            onChange={(values) => set('skills', values)}
            allowCreate
            placeholder="Search or add a skill…"
          />
        </FormField>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          id="role-talent-type"
          label="Talent type"
          plainLabel
          optional
          fieldSize="lg"
          placeholder="Actor, presenter, voice, dancer…"
          value={draft.talentType ?? ''}
          onChange={(event) => set('talentType', event.target.value)}
        />
        <FormField label="Max self-tape length" htmlFor="role-max-length" plainLabel optional>
          <SelectInput
            id="role-max-length"
            fieldSize="lg"
            value={draft.selftapeMaxSeconds ?? ''}
            onChange={(event) => set('selftapeMaxSeconds', event.target.value ? Number(event.target.value) : null)}
          >
            <option value="">No limit</option>
            <option value="30">30 seconds</option>
            <option value="60">1 minute</option>
            <option value="120">2 minutes</option>
            <option value="180">3 minutes</option>
            <option value="300">5 minutes</option>
          </SelectInput>
        </FormField>
      </div>

      <FormField
        label="Audition instructions"
        htmlFor="role-selftape"
        plainLabel
        hint="What to send: scene, framing, takes. Needed to publish the role."
      >
        <TextArea
          id="role-selftape"
          rows={2}
          placeholder="Scene 12, in French. Chest shot, natural light, one take."
          value={draft.selftapeInstructions ?? ''}
          onChange={(event) => set('selftapeInstructions', event.target.value)}
        />
      </FormField>

      <FormField label="Audition sides" plainLabel optional>
        <SidesField
          profileId={profile?.id}
          value={draft.sidesUrl ?? null}
          onChange={(url) => set('sidesUrl', url)}
          disabled={busy}
        />
      </FormField>

      {/* Tous les rôles n'en demandent pas — une silhouette, un figurant. Quand
          il en faut une, la candidature attend le fichier pour partir. */}
      <Checkbox
        id="role-tape-required"
        checked={Boolean(draft.selfTapeRequired)}
        onChange={(checked) => set('selfTapeRequired', checked)}
        label="A self-tape is required for this role"
      />

      <div className="flex items-center justify-end gap-2">
        {onCancel && (
          <Button variant="ghost" size="sm" onClick={onCancel} disabled={busy}>
            Cancel
          </Button>
        )}
        <Button
          size="sm"
          onClick={onAdd}
          disabled={busy}
          icon={busy ? <Spinner /> : <Plus className="h-4 w-4" />}
        >
          {submitLabel}
        </Button>
      </div>
    </div>
  )
}
