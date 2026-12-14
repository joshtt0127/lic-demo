import { useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import { Calendar, Clock, FolderOpen, LayoutGrid, MapPin, Pencil, Pin, Plus, Upload } from 'lucide-react'
import {
  Button,
  Card,
  FormError,
  FormField,
  SelectInput,
  Spinner,
  TextField,
} from '@/components/ui'
import { EditModal, Field, TextArea } from '@/components/EditModal'
import { Skeleton } from '@/components/Skeleton'
import { EmptyState } from '@/components/EmptyState'
import { FileDropzone, UploadProgress } from '@/components/upload/FileDropzone'
import { useToast } from '@/components/Toast'
import { useAuth } from '@/features/auth/AuthProvider'
import { useCurrentOrganization } from '@/features/organizations/queries'
import { useMyProjects, useOrgProjects, useStudioMutations } from '@/features/studio/queries'
import { SORT_LABEL, readPrefs, roomUrl, sortProjects, writePrefs, type SortKey } from '@/features/studio/commandCenter'
import { cn } from '@/lib/cn'
import { useMediaMutations } from '@/features/talent/queries'
import { formatDate } from '@/lib/format'
import { errorMessage } from '@/lib/supabase'
import type { ProjectRow, ProjectStatus } from '@/types/database'
import type { ProjectInput } from '@/data/repositories/castings'
import { PosterImage } from '@/components/PosterImage'
import { ProjectStatusBadges } from '@/features/projects/VisibilityBadge'
import { PROJECT_STATUS_LABEL, setupUrl, type Visibility } from '@/features/projects/lifecycle'

/** The organization's projects — real rows, with their castings and artwork. */


const PRODUCTION_TYPES = [
  'Film',
  'TV series',
  'Short film',
  'Commercial',
  'Music video',
  'Theatre',
  'Reality TV',
  'Documentary',
]

export function ProjectsPage() {
  const { profile } = useAuth()
  const { organization } = useCurrentOrganization(profile?.id)
  const mine = useMyProjects(profile?.id)
  const ownRows = useOrgProjects(organization?.id)
  const mutations = useStudioMutations(organization?.id, profile?.id)
  const [params] = useSearchParams()
  const [prefs, setPrefs] = useState(() => {
    const saved = readPrefs(profile?.id)
    const asked = params.get('sort') as SortKey | null
    return asked && asked in SORT_LABEL ? { ...saved, sort: asked } : saved
  })
  const [orgFilter, setOrgFilter] = useState('')
  const [showArchived, setShowArchived] = useState(false)
  const update = (next: Partial<typeof prefs>) => {
    const merged = { ...prefs, ...next }
    setPrefs(merged)
    writePrefs(profile?.id, merged)
  }

  const [editing, setEditing] = useState<ProjectRow | null>(null)
  const navigate = useNavigate()
  const newProject = () => navigate('/studio/projects/new')

  const all = mine.data ?? []
  const orgs = [...new Set(all.map((item) => item.orgName).filter(Boolean))] as string[]
  const list = sortProjects(
    all
      .filter((item) => !orgFilter || item.orgName === orgFilter)
      .filter((item) => showArchived || item.status !== 'archived'),
    prefs.sort,
    new Set(prefs.pinned),
  )
  const archived = all.filter((item) => item.status === 'archived').length

  return (
    <div className="mx-auto flex w-full max-w-[1180px] flex-col gap-5">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-[1.7rem] font-extrabold tracking-[-0.02em] text-ink sm:text-[2.1rem]">
            My Projects
          </h1>
          <p className="mt-1 text-[15px] text-muted">
            {mine.isLoading
              ? 'Loading…'
              : `${list.length} project${list.length === 1 ? '' : 's'}${orgs.length > 1 ? ` across ${orgs.length} organizations` : ''}`}
          </p>
        </div>
        <Button icon={<Plus className="h-4 w-4" />} onClick={newProject}>
          New project
        </Button>
      </header>

      {mine.error && <FormError>{errorMessage(mine.error, 'Could not load your projects')}</FormError>}

      {all.length > 0 && (
        <div className="flex flex-wrap items-center gap-2">
          <label className="flex items-center gap-2 text-[13px] text-muted">
            Sort by
            <SelectInput aria-label="Sort by" value={prefs.sort} onChange={(event) => update({ sort: event.target.value as SortKey })} className="w-44">
              {(Object.keys(SORT_LABEL) as SortKey[]).map((key) => (
                <option key={key} value={key}>
                  {SORT_LABEL[key]}
                </option>
              ))}
            </SelectInput>
          </label>
          {orgs.length > 1 && (
            <SelectInput aria-label="Organization" value={orgFilter} onChange={(event) => setOrgFilter(event.target.value)} className="w-52">
              <option value="">All organizations</option>
              {orgs.map((name) => (
                <option key={name} value={name}>
                  {name}
                </option>
              ))}
            </SelectInput>
          )}
          {archived > 0 && (
            <label className="ml-auto flex items-center gap-2 text-[13px] text-muted">
              <input type="checkbox" className="h-4 w-4 accent-ink" checked={showArchived} onChange={(event) => setShowArchived(event.target.checked)} />
              Show archived ({archived})
            </label>
          )}
        </div>
      )}

      {mine.isLoading ? (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-4 sm:grid-cols-2">
          <Skeleton className="h-40" />
          <Skeleton className="h-40" />
        </div>
      ) : list.length === 0 ? (
        <EmptyState
          icon={<FolderOpen className="h-5 w-5" />}
          title="No project yet"
          description="A project holds your casting, roles and candidates."
          action={<Button onClick={newProject}>New project</Button>}
        />
      ) : (
        <ul className="grid grid-cols-[minmax(0,1fr)] gap-4 sm:grid-cols-2">
          {list.map((item) => {
            const project = item.casting.project
            const row = (ownRows.data ?? []).find((candidate) => candidate.id === item.projectId)
            const isDraft = item.status === 'draft'
            const pinned = prefs.pinned.includes(item.projectId)
            // CHG‑3 : un clic sur un projet ouvre The Casting Room ; un Draft, son setup.
            const openUrl = isDraft ? setupUrl(item.projectId, project?.setup_step ?? 1) : roomUrl(item)
            return (
              <li key={item.projectId}>
                <Card flush className="flex h-full flex-col overflow-hidden">
                  <div className="flex gap-4 p-4">
                    <span className="h-28 w-[78px] shrink-0 overflow-hidden rounded-btn bg-line">
                      {project?.poster_url && <PosterImage src={project.poster_url} />}
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-start justify-between gap-2">
                        <span className="min-w-0">
                          <Link to={openUrl} className="block truncate font-display text-[17px] font-bold text-ink hover:underline">
                            {project?.title ?? item.casting.title}
                          </Link>
                          <span className="block truncate text-[13px] text-muted">
                            {[project?.production_type, item.orgName].filter(Boolean).join(' · ')}
                          </span>
                        </span>
                        <span className="flex shrink-0 items-center">
                          <button
                            type="button"
                            onClick={() =>
                              update({ pinned: pinned ? prefs.pinned.filter((id) => id !== item.projectId) : [...prefs.pinned, item.projectId] })
                            }
                            aria-pressed={pinned}
                            aria-label={pinned ? `Unpin ${project?.title ?? ''}` : `Pin ${project?.title ?? ''}`}
                            className={cn('flex h-8 w-8 items-center justify-center rounded-full hover:bg-ink/5', pinned ? 'text-ink' : 'text-muted/60')}
                          >
                            <Pin className={cn('h-4 w-4', pinned && 'fill-current')} />
                          </button>
                          {!isDraft && row && (
                            <button
                              onClick={() => setEditing(row)}
                              aria-label={`Edit ${project?.title ?? ''}`}
                              className="flex h-8 w-8 items-center justify-center rounded-full text-muted hover:bg-ink/5 hover:text-ink"
                            >
                              <Pencil className="h-4 w-4" />
                            </button>
                          )}
                        </span>
                      </div>

                      <div className="mt-2 flex flex-wrap items-center gap-2">
                        <ProjectStatusBadges status={item.status as ProjectStatus} visibility={item.casting.visibility as Visibility | undefined} />
                        {item.toReview > 0 && (
                          <Link to={roomUrl(item)} className="rounded-full bg-signal-no/10 px-2.5 py-0.5 text-[12px] font-semibold text-signal-no hover:underline">
                            {item.toReview} tape{item.toReview === 1 ? '' : 's'} to review
                          </Link>
                        )}
                      </div>

                      {!isDraft && (
                        <dl className="mt-2 flex gap-4 text-[12px]" aria-label="Counters">
                          {[
                            ['Submissions', item.submissions],
                            ['New', item.newCount],
                            ['Shortlisted', item.shortlisted],
                          ].map(([label, value]) => (
                            <div key={label as string} className="flex items-baseline gap-1">
                              <dt className="text-muted">{label}</dt>
                              <dd className="font-mono font-semibold text-ink">{value}</dd>
                            </div>
                          ))}
                        </dl>
                      )}

                      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[12px] text-muted">
                        {project?.shooting_location && (
                          <span className="inline-flex items-center gap-1">
                            <MapPin className="h-3 w-3" />
                            {project.shooting_location}
                          </span>
                        )}
                        {project?.shooting_start && (
                          <span className="inline-flex items-center gap-1">
                            <Calendar className="h-3 w-3" />
                            Shooting {formatDate(project.shooting_start)}
                          </span>
                        )}
                        {item.casting.deadline_at && (
                          <span className="inline-flex items-center gap-1">
                            <Clock className="h-3 w-3" />
                            Deadline {formatDate(item.casting.deadline_at)}
                          </span>
                        )}
                      </div>

                      {isDraft ? (
                        <Link
                          to={openUrl}
                          className="mt-3 inline-flex h-8 items-center gap-1.5 rounded-full bg-ink px-3.5 text-[12.5px] font-semibold text-white transition-colors hover:bg-ink/90"
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden />
                          Continue setup
                        </Link>
                      ) : (
                        <Link
                          to={`/studio/projects/${item.projectId}/wall`}
                          className="mt-3 inline-flex h-8 items-center gap-1.5 rounded-full bg-ink px-3.5 text-[12.5px] font-semibold text-white transition-colors hover:bg-ink/90"
                        >
                          <LayoutGrid className="h-3.5 w-3.5" aria-hidden />
                          The Wall
                        </Link>
                      )}
                    </div>
                  </div>
                </Card>
              </li>
            )
          })}
        </ul>
      )}

      {editing && (
        <ProjectModal
          project={editing}
          pending={mutations.createProject.isPending || mutations.updateProject.isPending}
          onClose={() => setEditing(null)}
          onSave={async (input) => {
            await mutations.updateProject.mutateAsync({ id: editing.id, input })
            setEditing(null)
          }}
        />
      )}
    </div>
  )
}

function ProjectModal({
  project,
  pending,
  onClose,
  onSave,
}: {
  project: ProjectRow | null
  pending: boolean
  onClose: () => void
  onSave: (input: ProjectInput) => Promise<void>
}) {
  const toast = useToast()
  const { profile } = useAuth()
  const media = useMediaMutations(profile?.id)

  const [form, setForm] = useState({
    title: project?.title ?? '',
    productionType: project?.production_type ?? 'Film',
    genre: project?.genre ?? '',
    companyName: project?.company_name ?? '',
    directorName: project?.director_name ?? '',
    shootingLocation: project?.shooting_location ?? '',
    shootingStart: project?.shooting_start ?? '',
    shootingEnd: project?.shooting_end ?? '',
    synopsis: project?.synopsis ?? '',
    directorBrief: project?.director_brief ?? '',
    status: project?.status ?? ('casting' as ProjectStatus),
    posterUrl: project?.poster_url ?? null as string | null,
  })
  const [percent, setPercent] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)

  async function uploadPoster(file: File) {
    setError(null)
    setPercent(0)
    try {
      const asset = await media.upload.mutateAsync({ kind: 'poster', file, onProgress: setPercent })
      setForm((current) => ({ ...current, posterUrl: asset.url }))
      toast('Artwork uploaded')
    } catch (uploadError) {
      setError(errorMessage(uploadError, 'Could not upload the artwork'))
    } finally {
      setPercent(null)
    }
  }

  return (
    <EditModal
      open
      title={project ? 'Edit project' : 'New project'}
      onClose={onClose}
      saveLabel={pending ? 'Saving…' : 'Save project'}
      onSave={async () => {
        if (!form.title.trim()) {
          setError('Your project needs a title')
          return
        }
        setError(null)
        try {
          await onSave({
            title: form.title,
            productionType: form.productionType || null,
            genre: form.genre || null,
            companyName: form.companyName || null,
            directorName: form.directorName || null,
            shootingLocation: form.shootingLocation || null,
            shootingStart: form.shootingStart || null,
            shootingEnd: form.shootingEnd || null,
            synopsis: form.synopsis || null,
            directorBrief: form.directorBrief || null,
            status: form.status,
            posterUrl: form.posterUrl,
          })
        } catch (saveError) {
          setError(errorMessage(saveError, 'Could not save the project'))
        }
      }}
    >
      {error && <FormError>{error}</FormError>}

      <FormField label="Artwork" plainLabel>
        <div className="flex items-center gap-4">
          <span className="h-24 w-[68px] shrink-0 overflow-hidden rounded-btn bg-line">
            {form.posterUrl && (
              <PosterImage src={form.posterUrl} />
            )}
          </span>
          <FileDropzone kind="poster" onFile={uploadPoster} onError={setError} bare className="flex-1">
            <span className="flex w-full flex-col items-center gap-1 rounded-field bg-[#F1F0EB] px-4 py-4 transition-colors hover:bg-[#EAE8E2]">
              <span className="inline-flex items-center gap-2 text-[14px] font-bold text-ink">
                {percent !== null ? <Spinner /> : <Upload className="h-4 w-4" />}
                {form.posterUrl ? 'Replace artwork' : 'Upload artwork'}
              </span>
              <span className="text-[12px] text-muted">JPG, PNG · up to 20 MB</span>
            </span>
          </FileDropzone>
        </div>
        {percent !== null && <UploadProgress percent={percent} />}
      </FormField>

      <TextField
        label="Title"
        plainLabel
        value={form.title}
        onChange={(event) => setForm((current) => ({ ...current, title: event.target.value }))}
      />

      <div className="grid grid-cols-2 gap-3">
        <FormField label="Type" plainLabel>
          <SelectInput
            value={form.productionType}
            onChange={(event) =>
              setForm((current) => ({ ...current, productionType: event.target.value }))
            }
          >
            {PRODUCTION_TYPES.map((type) => (
              <option key={type} value={type}>
                {type}
              </option>
            ))}
          </SelectInput>
        </FormField>
        <FormField label="Status" plainLabel>
          <SelectInput
            value={form.status}
            onChange={(event) =>
              setForm((current) => ({ ...current, status: event.target.value as ProjectStatus }))
            }
          >
            {/* Le statut suit le cycle de vie (Publish, End submissions…) ; seul Archived est manuel. */}
            {[...new Set<ProjectStatus>([project?.status ?? 'casting', 'archived'])].map((status) => (
              <option key={status} value={status}>
                {PROJECT_STATUS_LABEL[status]}
              </option>
            ))}
          </SelectInput>
        </FormField>
      </div>

      <div className="grid grid-cols-2 gap-3">
        <TextField
          label="Genre"
          plainLabel
          optional
          value={form.genre}
          onChange={(event) => setForm((current) => ({ ...current, genre: event.target.value }))}
        />
        <TextField
          label="Company"
          plainLabel
          optional
          value={form.companyName}
          onChange={(event) =>
            setForm((current) => ({ ...current, companyName: event.target.value }))
          }
        />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <TextField
          label="Director"
          plainLabel
          optional
          value={form.directorName}
          onChange={(event) =>
            setForm((current) => ({ ...current, directorName: event.target.value }))
          }
        />
        <TextField
          label="Shooting location"
          plainLabel
          optional
          value={form.shootingLocation}
          onChange={(event) =>
            setForm((current) => ({ ...current, shootingLocation: event.target.value }))
          }
        />
      </div>

      <div className="grid grid-cols-2 gap-3">
        <TextField
          label="Shoot starts"
          plainLabel
          optional
          type="date"
          value={form.shootingStart ?? ''}
          onChange={(event) =>
            setForm((current) => ({ ...current, shootingStart: event.target.value }))
          }
        />
        <TextField
          label="Shoot ends"
          plainLabel
          optional
          type="date"
          value={form.shootingEnd ?? ''}
          onChange={(event) =>
            setForm((current) => ({ ...current, shootingEnd: event.target.value }))
          }
        />
      </div>

      <Field label="Synopsis">
        <TextArea
          rows={3}
          value={form.synopsis}
          onChange={(event) => setForm((current) => ({ ...current, synopsis: event.target.value }))}
        />
      </Field>

      <Field label="Tone & intention">
        <TextArea
          rows={3}
          value={form.directorBrief}
          onChange={(event) =>
            setForm((current) => ({ ...current, directorBrief: event.target.value }))
          }
        />
      </Field>
    </EditModal>
  )
}
