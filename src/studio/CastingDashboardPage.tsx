import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom'
import { Area, AreaChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import {
  ArrowUpRight,
  CalendarDays,
  Check,
  FileText,
  Users,
  LifeBuoy,
  PlayCircle,
  Pencil,
  Plus,
  Search,
  Sparkles,
  Star,
  Trash2,
} from 'lucide-react'
import { Avatar, Button, Card, FormError, Input, SelectInput, Tag } from '@/components/ui'
import { Skeleton } from '@/components/Skeleton'
import { EmptyState } from '@/components/EmptyState'
import { useToast } from '@/components/Toast'
import { useAuth } from '@/features/auth/AuthProvider'
import { useCurrentOrganization, useOrgMembers } from '@/features/organizations/queries'
import { MessageTalentModal } from '@/features/messaging/MessageTalentModal'
import { ROLE_STATUS_LABEL, ROLE_STATUSES } from '@/features/castings/lifecycle'
import { can } from '@/lib/access'
import {
  castingHealth,
  submissionsOverTime,
  useCandidatesForRoles,
  useCastingActivity,
  useOrgCasting,
  useStudioMutations,
  type ActivityEntry,
} from '@/features/studio/queries'
import { useLanguagesCatalog } from '@/features/talent/queries'
import { ROLE_TYPE_LABEL,
  formatDate,
  formatDateShort,
  relativeTime,
} from '@/lib/format'
import { ORG_ROLE_LABEL } from '@/lib/access'
import { colors } from '@/styles/tokens'
import { errorMessage } from '@/lib/supabase'
import { cn } from '@/lib/cn'
import type {
  ApplicationStatus,
  CandidateViewRow,
  RoleRow,
  RoleStatus,
} from '@/types/database'
import type { RoleInput } from '@/data/repositories/castings'
import { RoleForm } from './RoleForm'
import { ProjectTeamTab } from '@/features/projects/ProjectTeamTab'
import { InviteTalentsModal } from '@/features/talents/InviteTalentsModal'
import { ProjectHeader } from '@/features/projects/ProjectHeader'
import { publishRole } from '@/data/repositories/projectLifecycle'
import { EditCastingModal } from '@/studio/EditCastingModal'
import { CandidateReviewModal } from './CandidateReviewModal'
import { VideoCastingBreakdown } from '@/features/briefs/VideoCastingBreakdown'
import { toCastingDraft, toRoleDraft, type Accepted } from '@/features/briefs/mapping'

/**
 * Casting call dashboard — the production-side cockpit for one casting.
 *
 * Every figure is counted from the organization's own rows. The only piece of
 * state a human sets is a role's status; submissions, shortlists, callbacks and
 * the health read-out are derived, so they cannot drift.
 */

const TABS = ['overview', 'roles', 'team', 'activity'] as const
type Tab = (typeof TABS)[number]


// CHG‑5 : « Shortlisted » compte le seul statut Shortlisted, comme la carte de My Projects.
const SHORTLIST_STATUSES: ApplicationStatus[] = ['shortlisted']

export function CastingDashboardPage() {
  const { castingId } = useParams()
  const navigate = useNavigate()
  const toast = useToast()
  const [params, setParams] = useSearchParams()
  const { profile } = useAuth()
  const { organization } = useCurrentOrganization(profile?.id)

  const casting = useOrgCasting(castingId)
  const roleIds = (casting.data?.roles ?? []).map((role) => role.id)
  const candidates = useCandidatesForRoles(roleIds)
  const activity = useCastingActivity(candidates.data)
  const members = useOrgMembers(organization?.id)
  const languages = useLanguagesCatalog()
  const mutations = useStudioMutations(organization?.id, profile?.id)

  const requestedTab = params.get('tab')
  const tab: Tab = TABS.includes(requestedTab as Tab) ? (requestedTab as Tab) : 'overview'
  const roomUrl = `/studio/casting/${castingId}/review`
  // CHG‑2 : Submissions, Shortlist et Callbacks vivent dans The Casting Room.
  const legacyStatus: Record<string, string> = { submissions: '', shortlist: '?status=shortlisted', callbacks: '?status=callback' }
  useEffect(() => {
    if (requestedTab && requestedTab in legacyStatus) navigate(roomUrl + legacyStatus[requestedTab], { replace: true })
  }, [requestedTab]) // eslint-disable-line react-hooks/exhaustive-deps
  // « Edit project » du casting header ouvre l'édition ici.
  useEffect(() => {
    if (params.get('edit') !== '1') return
    setEditing(true)
    const search = new URLSearchParams(params)
    search.delete('edit')
    setParams(search, { replace: true })
  }, [params]) // eslint-disable-line react-hooks/exhaustive-deps
  const setTab = (next: Tab) => {
    const search = new URLSearchParams(params)
    if (next === 'overview') search.delete('tab')
    else search.set('tab', next)
    setParams(search, { replace: true })
  }

  // What this member is allowed to do — mirrors the RLS policies.
  // Une organisation non vérifiée prépare tout, mais ne met pas en ligne : c'est
  // la seule barrière entre un comédien et un faux casting. On le dit ici plutôt
  // que de laisser la base refuser sans explication.
  const [editing, setEditing] = useState(false)
  // La base dit si la vérification est exigée (réglage `require_verified_org`) :
  // tant que la réponse n'est pas arrivée, on ne bloque pas le bouton.
  const mayManageRoles = can(organization?.role, 'role:manage')
  const [inviteRole, setInviteRole] = useState<string | null>(null)
  const mayMessage = can(organization?.role, 'message:send')

  const [reviewing, setReviewing] = useState<CandidateViewRow | null>(null)
  const [messaging, setMessaging] = useState<CandidateViewRow | null>(null)
  const [addingRole, setAddingRole] = useState(false)
  const [editingRole, setEditingRole] = useState<RoleRow | null>(null)
  const [roleDraft, setRoleDraft] = useState<RoleInput>({ name: '', roleType: 'supporting' })
  const [roleQuery, setRoleQuery] = useState('')
  const [roleScope, setRoleScope] = useState<'all' | 'lead' | 'supporting' | 'small' | 'booked'>('all')
  const [error, setError] = useState<string | null>(null)

  // Un brief de rôle validé — depuis le tableau de bord ou l'éditeur du
  // casting — ouvre le rôle prérempli : la production relit et enregistre.
  const applyRoleBrief = (role: RoleRow, accepted: Accepted) => {
    const draft = toRoleDraft(
      accepted,
      (languages.data ?? []).map((language) => language.code),
    )
    setEditingRole({
      ...role,
      ...(draft.name ? { name: draft.name } : {}),
      ...(draft.description ? { description: draft.description } : {}),
      ...(draft.roleType ? { role_type: draft.roleType } : {}),
      ...(draft.genderPref ? { gender_pref: draft.genderPref } : {}),
      ...(draft.playingAgeMin != null ? { playing_age_min: draft.playingAgeMin } : {}),
      ...(draft.playingAgeMax != null ? { playing_age_max: draft.playingAgeMax } : {}),
      ...(draft.location ? { location: draft.location } : {}),
      ...(draft.languages ? { languages: draft.languages } : {}),
      ...(draft.skills ? { skills: draft.skills } : {}),
      ...(draft.selftapeInstructions ? { selftape_instructions: draft.selftapeInstructions } : {}),
    })
    setTab('roles')
  }

  const rows = candidates.data ?? []

  const stats = useMemo(() => {
    const roles = casting.data?.roles ?? []
    const perRole = new Map<string, CandidateViewRow[]>()
    for (const candidate of rows) {
      perRole.set(candidate.role_id, [...(perRole.get(candidate.role_id) ?? []), candidate])
    }

    const submissions = rows.length
    const today = rows.filter(
      (candidate) =>
        candidate.submitted_at &&
        Date.now() - new Date(candidate.submitted_at).getTime() < 86_400_000,
    ).length
    const shortlist = rows.filter((candidate) => SHORTLIST_STATUSES.includes(candidate.status))
    const callbacks = rows.filter((candidate) => candidate.status === 'callback')
    const booked = rows.filter((candidate) => candidate.status === 'cast')
    // CHG‑4 : « to review » = New + In review, la même définition partout.
    const tapesToReview = rows.filter((candidate) => ['submitted', 'viewed', 'under_review'].includes(candidate.status)).length

    return {
      perRole,
      roles,
      leads: roles.filter((role) => role.role_type === 'lead').length,
      supporting: roles.filter((role) => role.role_type === 'supporting').length,
      dayPlayers: roles.filter((role) => role.role_type === 'small').length,
      submissions,
      today,
      shortlist: shortlist.length,
      readyForCallback: rows.filter((candidate) => candidate.status === 'shortlisted').length,
      callbacks: callbacks.length,
      booked: booked.length,
      tapesToReview,
      rolesWithoutCandidates: roles.filter((role) => (perRole.get(role.id) ?? []).length === 0)
        .length,
    }
  }, [casting.data?.roles, rows])

  if (casting.isLoading || (!casting.data && !casting.error)) {
    return (
      <div className="mx-auto flex w-full max-w-[1280px] flex-col gap-4">
        <Skeleton className="h-32" />
        <Skeleton className="h-24" />
        <Skeleton className="h-72" />
      </div>
    )
  }

  if (!casting.data) {
    return (
      <div className="flex flex-col gap-4">
        <FormError>{errorMessage(casting.error, 'This project is not available')}</FormError>
        <Link to="/studio/projects" className="text-sm font-semibold text-link hover:underline">
          Back to My Projects
        </Link>
      </div>
    )
  }

  const data = casting.data
  const health = castingHealth({
    status: data.status,
    roles: stats.roles.length,
    rolesWithoutCandidates: stats.rolesWithoutCandidates,
    tapesToReview: stats.tapesToReview,
    deadlineAt: data.deadline_at,
  })

  async function run(action: () => Promise<unknown>, message: string, success?: string) {
    setError(null)
    try {
      await action()
      if (success) toast(success)
    } catch (actionError) {
      setError(errorMessage(actionError, message))
    }
  }

  const filteredRoles = stats.roles
    .filter((role) =>
      roleQuery.trim() ? role.name.toLowerCase().includes(roleQuery.trim().toLowerCase()) : true,
    )
    .filter((role) => {
      if (roleScope === 'lead') return role.role_type === 'lead'
      if (roleScope === 'supporting') return role.role_type === 'supporting'
      if (roleScope === 'small') return role.role_type === 'small'
      if (roleScope === 'booked') {
        return (stats.perRole.get(role.id) ?? []).some((candidate) => candidate.status === 'cast')
      }
      return true
    })

  const bookedRoles = stats.roles.filter((role) =>
    (stats.perRole.get(role.id) ?? []).some((candidate) => candidate.status === 'cast'),
  ).length

  return (
    <div className="flex w-full flex-col gap-5">
      <ProjectHeader
        castingId={data.id}
        projectId={data.project_id}
        title={data.project?.title ?? data.title}
        posterUrl={data.project?.poster_url}
        subtitle={[
          data.project?.production_type,
          data.project?.company_name,
          data.deadline_at ? `Deadline ${formatDate(data.deadline_at)}` : null,
          data.location,
        ]
          .filter(Boolean)
          .join(' · ')}
      />

      {error && <FormError>{error}</FormError>}

      {/* ── Overview ── */}
      {tab === 'overview' && (
        <>
          {data.project && (
            <VideoCastingBreakdown
              projectId={data.project.id}
              orgId={organization?.id}
              profileId={profile?.id}
              roles={stats.roles}
              editable={mayManageRoles}
              onApplyProject={(accepted) => {
                const draft = toCastingDraft(accepted)
                void run(
                  () =>
                    mutations.updateCasting.mutateAsync({
                      id: data.id,
                      input: {
                        ...(draft.title ? { title: draft.title } : {}),
                        ...(draft.description ? { description: draft.description } : {}),
                        ...(draft.location ? { location: draft.location } : {}),
                        ...(draft.compensation ? { compensation: draft.compensation } : {}),
                        ...(draft.deadlineAt
                          ? { deadlineAt: new Date(draft.deadlineAt).toISOString() }
                          : {}),
                      },
                    }),
                  'Could not apply the brief',
                  'Casting updated from the brief',
                )
              }}
              onApplyRole={applyRoleBrief}
            />
          )}

          <div className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
            <Kpi
              icon={<Users className="h-4 w-4" />}
              label="Roles"
              value={stats.roles.length}
              detail={`${stats.leads} lead · ${stats.supporting} supporting`}
            />
            <Kpi
              icon={<FileText className="h-4 w-4" />}
              label="Submissions"
              value={stats.submissions}
              detail={stats.today > 0 ? `↑ +${stats.today} today` : 'None today'}
              detailTone={stats.today > 0 ? 'good' : undefined}
            />
            <Kpi
              icon={<Star className="h-4 w-4" />}
              label="Shortlisted"
              value={stats.shortlist}
              detail={stats.shortlist > 0 ? "Ready for callback" : "None yet"}
            />
            <Kpi
              icon={<CalendarDays className="h-4 w-4" />}
              label="Callbacks"
              value={stats.callbacks}
              detail={stats.callbacks > 0 ? 'To schedule' : 'None yet'}
            />
            <Kpi
              icon={<Check className="h-4 w-4" />}
              label="Cast"
              value={stats.booked}
              detail={`of ${stats.roles.length} role${stats.roles.length === 1 ? '' : 's'}`}
            />
            <div
              className={cn(
                'flex flex-col justify-center gap-1 rounded-card border p-4',
                health.tone === 'good' && 'border-signal-good/30 bg-signal-good-bg',
                health.tone === 'maybe' && 'border-signal-maybe/30 bg-signal-maybe/10',
                health.tone === 'no' && 'border-signal-no/30 bg-signal-no/5',
              )}
            >
              <span
                className={cn(
                  'inline-flex items-center gap-1.5 text-[13px] font-bold',
                  health.tone === 'good' && 'text-signal-good',
                  health.tone === 'maybe' && 'text-[#8A6D00]',
                  health.tone === 'no' && 'text-signal-no',
                )}
              >
                <span
                  className={cn(
                    'h-2 w-2 rounded-full',
                    health.tone === 'good' && 'bg-signal-good',
                    health.tone === 'maybe' && 'bg-signal-maybe',
                    health.tone === 'no' && 'bg-signal-no',
                  )}
                />
                {health.title}
              </span>
              <span className="text-[13px] leading-snug text-ink/80">{health.detail}</span>
            </div>
          </div>

          <div className="grid grid-cols-[minmax(0,1fr)] gap-5 xl:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)]">
            <div className="flex min-w-0 flex-col gap-5">
              <Card className="flex flex-col gap-4">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="font-display text-[19px] font-bold text-ink">Roles</h2>
                  <div className="flex items-center gap-2">
                    <Input
                      icon={<Search className="h-4 w-4" />}
                      placeholder="Search roles…"
                      value={roleQuery}
                      onChange={(event) => setRoleQuery(event.target.value)}
                      className="w-[200px]"
                    />
                    <Button
                      size="sm"
                      variant="secondary"
                      icon={<Plus className="h-3.5 w-3.5" />}
                      onClick={() => {
                        setRoleDraft({ name: '', roleType: 'supporting' })
                        setAddingRole(true)
                        setTab('roles')
                      }}
                    >
                      <span className="whitespace-nowrap">Add role</span>
                    </Button>
                  </div>
                </div>

                <RolesTable
                  onPublish={
                    mayManageRoles && data.status !== 'draft'
                      ? (role) =>
                          run(
                            async () => {
                              await publishRole(role.id)
                              await casting.refetch()
                            },
                            'Could not publish the role',
                            `${role.name} is live`,
                          )
                      : undefined
                  }
                  compact
                  roles={filteredRoles.slice(0, 5)}
                  perRole={stats.perRole}
                  onStatus={(role, status) =>
                    run(
                      () => mutations.setRoleStatus.mutateAsync({ id: role.id, status }),
                      'Could not change the role status',
                    )
                  }
                  onOpen={() => navigate(roomUrl)}
                  auditionsHref={(role) => `/studio/casting/${data.id}/review?role=${role.id}`}
                />

                {stats.roles.length > 5 && (
                  <button
                    onClick={() => setTab('roles')}
                    className="self-start text-[13px] font-semibold text-link hover:underline"
                  >
                    Showing 5 of {stats.roles.length} roles — see all
                  </button>
                )}
              </Card>

              <TeamCard members={members.data ?? []} loading={members.isLoading} />
            </div>

            <div className="flex min-w-0 flex-col gap-5">
              <Card className="flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-[17px] font-bold text-ink">
                    Submissions over time
                  </h2>
                  <span className="text-[12px] text-muted">Last 14 days</span>
                </div>
                <div className="h-40 w-full">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={submissionsOverTime(rows)}>
                      <defs>
                        <linearGradient id="submissions" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="0%" stopColor={colors.link} stopOpacity={0.35} />
                          <stop offset="100%" stopColor={colors.link} stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <XAxis
                        dataKey="label"
                        tick={{ fontSize: 10, fill: colors.muted }}
                        interval={2}
                        axisLine={false}
                        tickLine={false}
                      />
                      <YAxis
                        tick={{ fontSize: 10, fill: colors.muted }}
                        width={24}
                        allowDecimals={false}
                        axisLine={false}
                        tickLine={false}
                      />
                      <Tooltip
                        contentStyle={{
                          borderRadius: 12,
                          border: `1px solid ${colors.line}`,
                          fontSize: 12,
                        }}
                        labelFormatter={(_label, payload) =>
                          payload?.[0]?.payload ? formatDate(payload[0].payload.day) : ''
                        }
                      />
                      <Area
                        type="monotone"
                        dataKey="submissions"
                        stroke={colors.link}
                        strokeWidth={2}
                        fill="url(#submissions)"
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
                <p className="text-[12px] text-muted">
                  Counted from the applications this casting received.
                </p>
              </Card>

              <Card className="flex flex-col gap-4">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-[17px] font-bold text-ink">Recent activity</h2>
                  <button
                    onClick={() => setTab('activity')}
                    className="inline-flex min-h-[32px] items-center gap-1.5 rounded-btn px-1.5 text-[13px] font-semibold text-muted hover:bg-paper hover:text-ink"
                  >
                    See all
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </button>
                </div>
                <ActivityList entries={(activity.data ?? []).slice(0, 4)} loading={activity.isLoading} />
              </Card>

              <Card className="flex items-center gap-3">
                <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-cream text-ink">
                  <LifeBuoy className="h-5 w-5" />
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-[14px] font-bold text-ink">Need help?</p>
                  <p className="text-[13px] text-muted">
                    Publishing makes roles visible to talents instantly — closing stops new
                    submissions without hiding what you received.
                  </p>
                </div>
              </Card>
            </div>
          </div>
        </>
      )}

      {/* ── Roles ── */}
      {tab === 'roles' && (
        <Card className="flex flex-col gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  ['all', `All roles (${stats.roles.length})`],
                  ['lead', `Lead (${stats.leads})`],
                  ['supporting', `Supporting (${stats.supporting})`],
                  ['small', `Day Player (${stats.dayPlayers})`],
                  ['booked', `Cast (${bookedRoles})`],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  onClick={() => setRoleScope(value)}
                  className={cn(
                    'rounded-full px-3.5 py-2 text-[13px] font-semibold transition-colors',
                    roleScope === value
                      ? 'bg-ink text-white'
                      : 'bg-paper text-muted hover:text-ink',
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-2">
              <Input
                icon={<Search className="h-4 w-4" />}
                placeholder="Search roles…"
                value={roleQuery}
                onChange={(event) => setRoleQuery(event.target.value)}
                className="w-[200px]"
              />
              <Button
                size="sm"
                icon={<Plus className="h-3.5 w-3.5" />}
                onClick={() => {
                  setRoleDraft({ name: '', roleType: 'supporting' })
                  setAddingRole(true)
                }}
              >
                <span className="whitespace-nowrap">Add role</span>
              </Button>
            </div>
          </div>

          {addingRole && (
            <RoleForm
              draft={roleDraft}
              onChange={setRoleDraft}
              busy={mutations.createRole.isPending}
              onCancel={() => setAddingRole(false)}
              onAdd={() =>
                run(
                  async () => {
                    await mutations.createRole.mutateAsync({
                      castingId: data.id,
                      input: { ...roleDraft, sortOrder: stats.roles.length },
                    })
                    setAddingRole(false)
                  },
                  'Could not add the role',
                  'Role added',
                )
              }
            />
          )}

          {stats.roles.length === 0 && !addingRole ? (
            <EmptyState
              icon={<Users className="h-5 w-5" />}
              title="No role yet"
              description="A project needs at least one role before it can go Live."
              action={<Button size="sm" onClick={() => setAddingRole(true)}>Add a role</Button>}
            />
          ) : (
            <RolesTable
              onInvite={mayManageRoles && data.status === 'published' ? (role) => setInviteRole(role.id) : undefined}
              onPublish={
                mayManageRoles && data.status !== 'draft'
                  ? (role) =>
                      run(
                        async () => {
                          await publishRole(role.id)
                          await casting.refetch()
                        },
                        'Could not publish the role',
                        `${role.name} is live`,
                      )
                  : undefined
              }
              roles={filteredRoles}
              perRole={stats.perRole}
              editable={mayManageRoles}
              canSetStatus={mayManageRoles}
              onStatus={(role, status) =>
                run(
                  () => mutations.setRoleStatus.mutateAsync({ id: role.id, status }),
                  'Could not change the role status',
                )
              }
              onEdit={(role) => setEditingRole(role)}
              onDelete={(role) =>
                run(
                  () => mutations.deleteRole.mutateAsync(role.id),
                  'Could not delete the role',
                  'Role deleted',
                )
              }
              onOpen={() => navigate(roomUrl)}
              auditionsHref={(role) => `/studio/casting/${data.id}/review?role=${role.id}`}
            />
          )}

          {editingRole && (
            <RoleForm
              draft={{
                name: editingRole.name,
                description: editingRole.description,
                roleType: editingRole.role_type,
                roleGroup: editingRole.role_group,
                genderPref: editingRole.gender_pref,
                playingAgeMin: editingRole.playing_age_min,
                playingAgeMax: editingRole.playing_age_max,
                location: editingRole.location,
                languages: editingRole.languages,
                skills: editingRole.skills,
                selftapeInstructions: editingRole.selftape_instructions,
                talentType: editingRole.talent_type,
                selftapeMaxSeconds: editingRole.selftape_max_seconds,
                selfTapeRequired: editingRole.self_tape_required,
                sidesUrl: editingRole.sides_url,
              }}
              onChange={(draft) =>
                setEditingRole({
                  ...editingRole,
                  name: draft.name,
                  description: draft.description ?? null,
                  role_type: draft.roleType ?? editingRole.role_type,
                  role_group: draft.roleGroup ?? null,
                  gender_pref: draft.genderPref ?? null,
                  playing_age_min: draft.playingAgeMin ?? null,
                  playing_age_max: draft.playingAgeMax ?? null,
                  location: draft.location ?? null,
                  languages: draft.languages ?? [],
                  skills: draft.skills ?? [],
                  selftape_instructions: draft.selftapeInstructions ?? null,
                  self_tape_required: Boolean(draft.selfTapeRequired),
                  sides_url: draft.sidesUrl ?? null,
                })
              }
              submitLabel="Save role"
              busy={mutations.updateRole.isPending}
              onCancel={() => setEditingRole(null)}
              onAdd={() =>
                run(
                  async () => {
                    await mutations.updateRole.mutateAsync({
                      id: editingRole.id,
                      input: {
                        name: editingRole.name,
                        description: editingRole.description,
                        roleType: editingRole.role_type,
                        roleGroup: editingRole.role_group,
                        genderPref: editingRole.gender_pref,
                        playingAgeMin: editingRole.playing_age_min,
                        playingAgeMax: editingRole.playing_age_max,
                        location: editingRole.location,
                        languages: editingRole.languages,
                        skills: editingRole.skills,
                        selftapeInstructions: editingRole.selftape_instructions,
                        talentType: editingRole.talent_type,
                        selftapeMaxSeconds: editingRole.selftape_max_seconds,
                        selfTapeRequired: editingRole.self_tape_required,
                        sidesUrl: editingRole.sides_url,
                        // Ce que le formulaire ne montre pas ne doit pas être effacé.
                        accents: editingRole.accents,
                        requirements: editingRole.requirements,
                        compensation: editingRole.compensation,
                        auditionFlow: editingRole.audition_flow,
                      },
                    })
                    setEditingRole(null)
                  },
                  'Could not save the role',
                  'Role updated',
                )
              }
            />
          )}
        </Card>
      )}

      {/* ── Team ── */}
      {inviteRole && (
        <InviteTalentsModal projectId={data.project_id} roleId={inviteRole} onClose={() => setInviteRole(null)} />
      )}
      {tab === 'team' && <ProjectTeamTab projectId={data.project_id} orgId={organization?.id} />}

      {/* ── Activity ── */}
      {tab === 'activity' && (
        <Card className="flex flex-col gap-4">
          <h2 className="font-display text-[19px] font-bold text-ink">Activity</h2>
          <ActivityList entries={activity.data ?? []} loading={activity.isLoading} />
        </Card>
      )}

      {editing && (
        <EditCastingModal
          casting={data}
          project={data.project}
          orgId={organization?.id}
          profileId={profile?.id}
          applicantCount={rows.length}
          roleCount={stats.roles.length}
          mayDelete={can(organization?.role, 'casting:delete')}
          roles={stats.roles}
          mayManageBriefs={mayManageRoles}
          onApplyRole={(role, accepted) => {
            setEditing(false)
            applyRoleBrief(role, accepted)
          }}
          onClose={() => setEditing(false)}
        />
      )}

      {reviewing && (
        <CandidateReviewModal
          candidate={reviewing}
          role={stats.roles.find((item) => item.id === reviewing.role_id) ?? null}
          orgId={organization?.id}
          onClose={() => setReviewing(null)}
          onMessage={
            mayMessage
              ? () => {
                  setMessaging(reviewing)
                  setReviewing(null)
                }
              : undefined
          }
        />
      )}

      {messaging && (
        <MessageTalentModal
          talent={{
            id: messaging.talent_id,
            name: messaging.name,
            avatarUrl: messaging.avatar_url,
          }}
          subject={`${casting.data?.project?.title ?? casting.data?.title ?? 'Casting'} — ${messaging.role_name}`}
          contextType="application"
          contextId={messaging.application_id}
          orgId={organization?.id}
          onClose={() => setMessaging(null)}
        />
      )}
    </div>
  )
}

function Kpi({
  icon,
  label,
  value,
  detail,
  detailTone,
}: {
  icon: React.ReactNode
  label: string
  value: number
  detail: string
  detailTone?: 'good'
}) {
  return (
    <Card className="flex flex-col gap-1">
      <div className="flex items-center justify-between">
        <span className="text-[13px] font-semibold text-muted">{label}</span>
        <span className="flex h-7 w-7 items-center justify-center rounded-full bg-paper text-muted">
          {icon}
        </span>
      </div>
      <span className="font-display text-[2rem] font-extrabold leading-none tracking-[-0.02em] text-ink">
        {value}
      </span>
      <span
        className={cn('text-[12px]', detailTone === 'good' ? 'text-signal-good' : 'text-muted')}
      >
        {detail}
      </span>
    </Card>
  )
}

function RolesTable({
  roles,
  perRole,
  editable,
  canSetStatus = true,
  compact,
  onStatus,
  onEdit,
  onDelete,
  onOpen,
  auditionsHref,
  onPublish,
  onInvite,
}: {
  roles: RoleRow[]
  perRole: Map<string, CandidateViewRow[]>
  editable?: boolean
  canSetStatus?: boolean
  /** Overview keeps the essentials; the Roles tab shows everything. */
  compact?: boolean
  onStatus: (role: RoleRow, status: RoleStatus) => void
  onEdit?: (role: RoleRow) => void
  onDelete?: (role: RoleRow) => void
  onOpen: () => void
  /** Casting → Role → Auditions : la file de ce rôle (Audition Review Queue). */
  auditionsHref?: (role: RoleRow) => string
  /** Un rôle Draft d'un projet publié : invisible des talents jusqu'à « Publish role » (CHG‑12). */
  onPublish?: (role: RoleRow) => void
  /** Tab Roles : « Invite talents », rôle prérempli (CHG‑18). */
  onInvite?: (role: RoleRow) => void
}) {
  const draftBadge = (role: RoleRow) =>
    role.published_at ? (
      onInvite ? (
        <span className="mt-1 flex">
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation()
              onInvite(role)
            }}
            className="text-[12px] font-semibold text-link hover:underline"
          >
            Invite talents
          </button>
        </span>
      ) : null
    ) : (
      <span className="mt-1 flex flex-wrap items-center gap-1.5">
        <Tag>Draft</Tag>
        {onPublish && (
          <button
            type="button"
            onClick={(event) => {
              event.stopPropagation()
              onPublish(role)
            }}
            className="text-[12px] font-semibold text-link hover:underline"
          >
            Publish role
          </button>
        )}
      </span>
    )
  if (roles.length === 0) {
    return <EmptyState compact title="No role matches" />
  }

  const headers = compact
    ? ['Role', 'Type', 'Submissions', 'Shortlist', 'Status']
    : ['Role', 'Type', 'Submissions', 'Shortlist', 'Status', 'Dates', '']

  return (
    <>
      {/* Téléphone : une carte par rôle. Un tableau qui défile de côté se lit
          mal au pouce, et l'information tient très bien en pile. */}
      <ul className="flex flex-col gap-2.5 sm:hidden">
        {roles.map((role) => {
          const own = perRole.get(role.id) ?? []
          const booked = own.find((candidate) => candidate.status === 'cast')
          const shortlist = own.filter((candidate) =>
            SHORTLIST_STATUSES.includes(candidate.status),
          ).length

          return (
            <li key={role.id} className="rounded-field border border-line bg-card p-3">
              <div className="flex items-start gap-3">
                <Avatar
                  src={booked?.avatar_url ?? undefined}
                  name={booked?.name ?? role.name}
                  size="sm"
                />
                <button onClick={onOpen} className="min-w-0 flex-1 text-left">
                  <span className="block truncate text-[15px] font-bold text-ink">{role.name}</span>
                  <span className="block truncate text-[12px] text-muted">
                    {[
                      role.gender_pref,
                      role.playing_age_min !== null && role.playing_age_max !== null
                        ? `${role.playing_age_min}–${role.playing_age_max}`
                        : null,
                      role.shooting_start ? formatDateShort(role.shooting_start) : null,
                    ]
                      .filter(Boolean)
                      .join(' · ') || 'No criteria set'}
                  </span>
                </button>
                <Tag tone={role.role_type === 'lead' ? 'link' : 'cream'}>
                  {ROLE_TYPE_LABEL[role.role_type]}
                </Tag>
              </div>
              {/* Sous le nom, pour que le nom du rôle tienne sur la ligne. */}
              <div className="pl-11">{draftBadge(role)}</div>

              <div className="mt-2.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[12.5px] text-muted">
                {auditionsHref ? (
                  <Link to={auditionsHref(role)} className="inline-flex items-center gap-1 font-semibold text-ink underline-offset-2 hover:underline">
                    <PlayCircle className="h-3.5 w-3.5" />
                    <span className="font-mono font-bold">{own.length}</span> auditions
                  </Link>
                ) : (
                  <span>
                    <span className="font-mono font-bold text-ink">{own.length}</span> submissions
                  </span>
                )}
                <span>
                  <span className="font-mono font-bold text-ink">{shortlist}</span> shortlisted
                </span>
              </div>

              <div className="mt-2.5 flex items-center gap-2">
                <SelectInput
                  aria-label={`Status of ${role.name}`}
                  disabled={!canSetStatus}
                  value={role.status}
                  onChange={(event) => onStatus(role, event.target.value as RoleStatus)}
                  className="h-9 flex-1 text-[13px]"
                >
                  {ROLE_STATUSES.map((status) => (
                    <option key={status} value={status}>
                      {ROLE_STATUS_LABEL[status]}
                    </option>
                  ))}
                </SelectInput>
                {editable && (
                  <>
                    <button
                      onClick={() => onEdit?.(role)}
                      aria-label={`Edit ${role.name}`}
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-muted hover:bg-ink/5 hover:text-ink"
                    >
                      <Pencil className="h-4 w-4" />
                    </button>
                    <button
                      onClick={() => onDelete?.(role)}
                      aria-label={`Delete ${role.name}`}
                      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-muted hover:bg-signal-no/10 hover:text-signal-no"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </>
                )}
              </div>
            </li>
          )
        })}
      </ul>

      <div className="-mx-2 hidden overflow-x-auto px-2 sm:block">
      <table className={cn('w-full border-collapse', compact ? 'min-w-[560px]' : 'min-w-[720px]')}>
        <thead>
          <tr className="border-b border-line text-left">
            {headers.map((head) => (
              <th
                key={head}
                className="px-2 pb-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-muted"
              >
                {head}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {roles.map((role) => {
            const own = perRole.get(role.id) ?? []
            const booked = own.find((candidate) => candidate.status === 'cast')
            const shortlist = own.filter((candidate) =>
              SHORTLIST_STATUSES.includes(candidate.status),
            ).length

            return (
              <tr key={role.id} className="border-b border-line/70 last:border-0">
                <td className="px-2 py-3">
                  <button onClick={onOpen} className="flex items-center gap-3 text-left">
                    <Avatar
                      src={booked?.avatar_url ?? undefined}
                      name={booked?.name ?? role.name}
                      size="sm"
                    />
                    <span>
                      <span className="block text-[15px] font-bold text-ink">{role.name}</span>
                      <span className="block text-[12px] text-muted">
                        {[
                          role.gender_pref,
                          role.playing_age_min !== null && role.playing_age_max !== null
                            ? `${role.playing_age_min}–${role.playing_age_max}`
                            : null,
                        ]
                          .filter(Boolean)
                          .join(' · ') || 'No criteria set'}
                      </span>
                    </span>
                  </button>
                  <span className="pl-11">{draftBadge(role)}</span>
                </td>
                <td className="px-2 py-3">
                  <Tag tone={role.role_type === 'lead' ? 'link' : 'cream'}>
                    {ROLE_TYPE_LABEL[role.role_type]}
                  </Tag>
                </td>
                <td className="px-2 py-3 text-[15px] font-semibold text-ink">
                  {auditionsHref ? (
                    <Link
                      to={auditionsHref(role)}
                      title={`Review the auditions for ${role.name}`}
                      className="inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 -ml-2 hover:bg-ink/5"
                    >
                      {own.length}
                      <span className="inline-flex items-center gap-1 text-[12px] font-semibold text-muted">
                        <PlayCircle className="h-3.5 w-3.5" /> Auditions
                      </span>
                    </Link>
                  ) : (
                    own.length
                  )}
                </td>
                <td className="px-2 py-3 text-[15px] font-semibold text-ink">{shortlist}</td>
                <td className="px-2 py-3">
                  <SelectInput
                    aria-label={`Status of ${role.name}`}
                    disabled={!canSetStatus}
                    title={canSetStatus ? undefined : 'Your role cannot change a role status'}
                    value={role.status}
                    onChange={(event) => onStatus(role, event.target.value as RoleStatus)}
                    className="w-[150px]"
                  >
                    {ROLE_STATUSES.map((status) => (
                      <option key={status} value={status}>
                        {ROLE_STATUS_LABEL[status]}
                      </option>
                    ))}
                  </SelectInput>
                </td>
                {!compact && (
                  <td className="px-2 py-3 text-[13px] text-muted">
                    {role.shooting_start ? formatDateShort(role.shooting_start) : '—'}
                  </td>
                )}
                {!compact && (
                <td className="px-2 py-3">
                  {editable && (
                    <span className="flex items-center gap-1">
                      <button
                        onClick={() => onEdit?.(role)}
                        aria-label={`Edit ${role.name}`}
                        className="flex h-8 w-8 items-center justify-center rounded-full text-muted hover:bg-ink/5 hover:text-ink"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        onClick={() => onDelete?.(role)}
                        aria-label={`Delete ${role.name}`}
                        className="flex h-8 w-8 items-center justify-center rounded-full text-muted hover:bg-signal-no/10 hover:text-signal-no"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </span>
                  )}
                </td>
                )}
              </tr>
            )
          })}
        </tbody>
      </table>
      </div>
    </>
  )
}

function TeamCard({
  members,
  loading,
  full,
}: {
  members: Awaited<ReturnType<typeof useOrgMembers>>['data'] extends (infer T)[] | undefined
    ? T[]
    : never
  loading: boolean
  full?: boolean
}) {
  return (
    <Card className="flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <h2 className="font-display text-[19px] font-bold text-ink">Your team</h2>
        <Link
          to="/studio/team"
          className="inline-flex min-h-[32px] items-center gap-1.5 rounded-btn px-1.5 text-[13px] font-semibold text-muted hover:bg-paper hover:text-ink"
        >
          <Plus className="h-3.5 w-3.5" />
          Invite
        </Link>
      </div>

      {loading ? (
        <Skeleton className="h-16" />
      ) : members.length === 0 ? (
        <EmptyState compact title="Just you for now" description="Invite the rest of your team." />
      ) : (
        <ul className={cn('flex flex-wrap gap-4', full && 'flex-col')}>
          {members.map((member) => {
            const name =
              [member.profile?.first_name, member.profile?.last_name].filter(Boolean).join(' ') ||
              'Member'
            return (
              <li key={member.profile_id} className="flex min-w-0 items-center gap-2.5">
                <Avatar src={member.profile?.avatar_url ?? undefined} name={name} size="sm" />
                <span className="min-w-0">
                  <span className="block truncate text-[14px] font-semibold text-ink">{name}</span>
                  <span className="block truncate text-[12px] text-muted">
                    {member.jobTitle ?? ORG_ROLE_LABEL[member.role]}
                  </span>
                </span>
              </li>
            )
          })}
        </ul>
      )}
    </Card>
  )
}

function ActivityList({ entries, loading }: { entries: ActivityEntry[]; loading: boolean }) {
  if (loading) return <Skeleton className="h-24" />
  if (entries.length === 0) {
    return (
      <EmptyState
        compact
        icon={<Sparkles className="h-4 w-4" />}
        title="No activity yet"
        description="Votes, notes and decisions show up here as your team works."
      />
    )
  }

  return (
    <ul className="flex flex-col gap-3">
      {entries.map((entry) => (
        <li key={entry.id} className="flex items-start gap-3">
          <Avatar src={entry.actorAvatar ?? undefined} name={entry.actorName} size="sm" />
          <span className="min-w-0 flex-1">
            <span className="block text-[14px] text-ink">
              <span className="font-bold">{entry.actorName}</span> {entry.verb}{' '}
              <span className="font-semibold">{entry.target}</span>
            </span>
            <span className="mt-1 flex flex-wrap items-center gap-2">
              {entry.tag && <Tag tone={entry.tone}>{entry.tag}</Tag>}
              <span className="text-[12px] text-muted">{relativeTime(entry.at)}</span>
            </span>
          </span>
        </li>
      ))}
    </ul>
  )
}
