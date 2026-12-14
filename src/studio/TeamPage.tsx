import { useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Copy, Mail, RefreshCw, Trash2, UserPlus, Users } from 'lucide-react'
import {
  Avatar,
  Button,
  Card,
  FormError,
  FormField,
  Input,
  SelectInput,
  Spinner,
  Tag,
} from '@/components/ui'
import { Skeleton } from '@/components/Skeleton'
import { EditModal } from '@/components/EditModal'
import { SegmentedControl } from '@/components/form/SegmentedControl'
import { useOrgProjects } from '@/features/studio/queries'
import { listCollaborators, resendInvite } from '@/data/repositories/teamAccess'
import { EmptyState } from '@/components/EmptyState'
import { useToast } from '@/components/Toast'
import { useAuth } from '@/features/auth/AuthProvider'
import {
  useCurrentOrganization,
  useOrgInvites,
  useOrgMembers,
  useTeamMutations,
} from '@/features/organizations/queries'
import { ASSIGNABLE_ORG_ROLES, ORG_ROLE_LABEL, can } from '@/lib/access'
import { useOrganizationMutations } from '@/features/organizations/queries'
import { formatDate, relativeTime } from '@/lib/format'
import { errorMessage } from '@/lib/supabase'
import type { OrgRole } from '@/types/database'

/**
 * The team of the organization: who is in it, what they can do, and the
 * invitations waiting.
 *
 * An invitation is a real row with a token. Nothing here sends email — the
 * browser cannot — so the link is handed back to be shared, which is what the
 * POC can honestly do.
 */

const ROLES: OrgRole[] = ASSIGNABLE_ORG_ROLES

const ROLE_HINT: Record<OrgRole, string> = {
  owner: 'Everything, and the organization itself — one person at a time.',
  admin: 'Everything except handing the organization over.',
  // Converti en `admin` : n'apparaît plus que sur une ligne historique.
  casting_director: 'Everything except handing the organization over.',
  member: 'Review candidates, vote, take notes, message.',
  viewer: 'Read only.',
}

export function TeamPage() {
  const toast = useToast()
  const { profile } = useAuth()
  const { organization, isLoading } = useCurrentOrganization(profile?.id)
  const members = useOrgMembers(organization?.id)
  const invites = useOrgInvites(organization?.id)
  const mutations = useTeamMutations(organization?.id, profile?.id)

  const navigate = useNavigate()
  const org = useOrganizationMutations(profile?.id)
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<OrgRole>('member')
  const [error, setError] = useState<string | null>(null)
  const [lastLink, setLastLink] = useState<string | null>(null)
  const [inviting, setInviting] = useState(false)
  const [projectIds, setProjectIds] = useState<string[]>([])
  const [params, setParams] = useSearchParams()
  const tab = params.get('tab') === 'collaborators' ? 'collaborators' : 'members'
  const projects = useOrgProjects(organization?.id)
  const queryClient = useQueryClient()

  const mayInvite = can(organization?.role, 'org:invite')

  if (isLoading) {
    return <Skeleton className="h-64" />
  }

  if (!organization) {
    return (
      <EmptyState
        icon={<Users className="h-5 w-5" />}
        title="No organization"
        description="Create your organization to invite a team."
      />
    )
  }

  async function invite() {
    setError(null)
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setError('Enter a valid email address')
      return
    }
    try {
      const created = await mutations.invite.mutateAsync({ email, role, projectIds })
      const link = `${window.location.origin}${import.meta.env.BASE_URL}invite/${created.token}`
      setLastLink(link)
      setEmail('')
      setProjectIds([])
      setInviting(false)
      toast(`Invitation sent to ${email.trim()}`)
    } catch (inviteError) {
      setError(errorMessage(inviteError, 'Could not create the invitation'))
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-[1000px] flex-col gap-5">
      <header>
        <h1 className="font-display text-[1.7rem] font-extrabold tracking-[-0.02em] text-ink sm:text-[2.1rem]">
          Team
        </h1>
        <p className="mt-1 text-[15px] text-muted">
          {organization.name} · {members.data?.length ?? 0} member
          {(members.data?.length ?? 0) === 1 ? '' : 's'}
        </p>
      </header>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <SegmentedControl
          value={tab}
          onChange={(next) => next && setParams(next === 'members' ? {} : { tab: next }, { replace: true })}
          options={[
            { value: 'members', label: 'Members' },
            { value: 'collaborators', label: 'Collaborators' },
          ]}
        />
        {mayInvite && tab === 'members' && (
          <Button icon={<UserPlus className="h-4 w-4" />} onClick={() => setInviting(true)}>
            Invite member
          </Button>
        )}
      </div>

      {error && <FormError>{error}</FormError>}

      {tab === 'collaborators' ? (
        <CollaboratorsTab />
      ) : (
      <>
      <Card className="flex flex-col gap-4">
        <span className="tech-label">Members</span>

        {members.isLoading ? (
          <Skeleton className="h-24" />
        ) : (
          <ul className="flex flex-col divide-y divide-line">
            {(members.data ?? []).map((member) => {
              const name =
                [member.profile?.first_name, member.profile?.last_name]
                  .filter(Boolean)
                  .join(' ') || 'Member'
              const isMe = member.profile_id === profile?.id

              return (
                <li key={member.profile_id} className="flex flex-wrap items-center gap-3 py-3">
                  <Avatar src={member.profile?.avatar_url ?? undefined} name={name} size="sm" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[15px] font-bold text-ink">
                      {name}
                      {isMe && <span className="ml-2 text-[12px] font-normal text-muted">you</span>}
                    </span>
                    <span className="block truncate text-[13px] text-muted">
                      {[member.jobTitle, member.profile?.city].filter(Boolean).join(' · ') ||
                        ORG_ROLE_LABEL[member.role]}
                    </span>
                  </span>

                  {can(organization.role, 'org:manage') &&
                  !isMe &&
                  (member.role !== 'owner' || organization.role === 'owner') ? (
                    <SelectInput
                      value={member.role}
                      className="w-[190px]"
                      onChange={(event) =>
                        mutations.setRole.mutate({
                          memberId: member.profile_id,
                          role: event.target.value as OrgRole,
                        })
                      }
                    >
                      {ROLES.map((item) => (
                        <option key={item} value={item}>
                          {ORG_ROLE_LABEL[item]}
                        </option>
                      ))}
                    </SelectInput>
                  ) : (
                    <Tag tone={member.role === 'owner' ? 'gold' : 'neutral'}>
                      {ORG_ROLE_LABEL[member.role]}
                    </Tag>
                  )}

                  {can(organization.role, 'org:transfer') && !isMe && member.role !== 'owner' && (
                    <button
                      onClick={() => {
                        const sure = window.confirm(
                          `Hand this organization over to ${name}? You stay in the team as an admin.`,
                        )
                        if (!sure) return
                        setError(null)
                        org.handOver.mutate(
                          { orgId: organization.id, toProfileId: member.profile_id },
                          { onError: (handOverError) => setError(errorMessage(handOverError, 'Could not hand over')) },
                        )
                      }}
                      className="inline-flex min-h-[34px] items-center whitespace-nowrap rounded-btn px-2 text-[12.5px] font-semibold text-muted transition-colors hover:bg-ink/5 hover:text-ink"
                    >
                      Make owner
                    </button>
                  )}

                  {can(organization.role, 'org:manage') &&
                    !isMe &&
                    member.role !== 'owner' &&
                    (member.role !== 'admin' || organization.role === 'owner') && (
                    <button
                      onClick={() => {
                        if (!window.confirm(`Remove ${name} from ${organization.name}? They lose access at once; their decisions stay.`)) return
                        setError(null)
                        mutations.remove.mutate(member.profile_id, {
                          onError: (removeError) => setError(errorMessage(removeError, 'Could not remove this member')),
                        })
                      }}
                      aria-label={`Remove ${name}`}
                      className="flex h-8 w-8 items-center justify-center rounded-full text-muted transition-colors hover:bg-signal-no/10 hover:text-signal-no"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  )}
                </li>
              )
            })}
          </ul>
        )}

        {/* Partir. Un propriétaire doit d'abord transmettre — la base le refuse
            de toute façon, autant le dire ici plutôt que de le laisser buter. */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
          {organization.role === 'owner' ? (
            <span className="text-[12.5px] text-muted">
              Hand the organization over to someone before you leave it.
            </span>
          ) : (
            <>
              <span className="text-[12.5px] text-muted">
                You keep your account — you only leave this team.
              </span>
              <button
                onClick={() => {
                  const sure = window.confirm(`Leave ${organization.name}?`)
                  if (!sure) return
                  setError(null)
                  org.leave.mutate(organization.id, {
                    onSuccess: () => navigate('/continue', { replace: true }),
                    onError: (leaveError) =>
                      setError(errorMessage(leaveError, 'Could not leave this organization')),
                  })
                }}
                className="inline-flex min-h-[34px] items-center rounded-btn px-2 text-[12.5px] font-semibold text-signal-no transition-colors hover:bg-signal-no/10"
              >
                Leave this organization
              </button>
            </>
          )}
        </div>
      </Card>

      {inviting && (
        <EditModal open title="Invite member" onClose={() => setInviting(false)}>
          <div className="flex flex-col gap-4">
            <FormField label="Email" htmlFor="invite-email" plainLabel>
              <Input
                id="invite-email"
                fieldSize="lg"
                type="email"
                icon={<Mail className="h-[18px] w-[18px]" />}
                placeholder="teammate@company.com"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
              />
            </FormField>
            <FormField label="Level" htmlFor="invite-role" plainLabel>
              <SelectInput
                id="invite-role"
                fieldSize="lg"
                value={role}
                onChange={(event) => setRole(event.target.value as OrgRole)}
              >
                {ROLES.filter((item) => item !== 'owner').map((item) => (
                  <option key={item} value={item}>
                    {ORG_ROLE_LABEL[item]}
                  </option>
                ))}
              </SelectInput>
            </FormField>
            <p className="-mt-2 text-[13px] text-muted">{ROLE_HINT[role]}</p>
            {(projects.data ?? []).length > 0 && (
              <fieldset className="flex flex-col gap-2">
                <legend className="mb-2 text-[15px] font-semibold text-ink">
                  Add them to projects <span className="text-[13px] font-normal text-muted">Optional</span>
                </legend>
                <div className="flex max-h-48 flex-col gap-1 overflow-y-auto">
                  {(projects.data ?? [])
                    .filter((project) => project.status !== 'archived')
                    .map((project) => (
                      <label key={project.id} className="flex items-center gap-2.5 text-[14px] text-ink">
                        <input
                          type="checkbox"
                          className="h-4 w-4 accent-ink"
                          checked={projectIds.includes(project.id)}
                          onChange={(event) =>
                            setProjectIds((current) =>
                              event.target.checked ? [...current, project.id] : current.filter((id) => id !== project.id),
                            )
                          }
                        />
                        {project.title}
                      </label>
                    ))}
                </div>
              </fieldset>
            )}
            {error && <FormError>{error}</FormError>}
            <p className="text-[12.5px] text-muted">They get an email with a link valid for 15 days.</p>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setInviting(false)}>
                Cancel
              </Button>
              <Button
                onClick={invite}
                disabled={mutations.invite.isPending}
                icon={mutations.invite.isPending ? <Spinner /> : <UserPlus className="h-4 w-4" />}
              >
                Send invitation
              </Button>
            </div>
          </div>
        </EditModal>
      )}

      {lastLink && (
        <div className="flex flex-wrap items-center gap-3 rounded-field bg-card p-3 shadow-card">
          <span className="min-w-0 flex-1 truncate font-mono text-[12px] text-muted">{lastLink}</span>
          <Button
            size="sm"
            variant="secondary"
            icon={<Copy className="h-3.5 w-3.5" />}
            onClick={() => {
              void navigator.clipboard.writeText(lastLink)
              toast('Invitation link copied')
            }}
          >
            Copy link
          </Button>
        </div>
      )}

      {(invites.data?.length ?? 0) > 0 && (
        <Card className="flex flex-col gap-3">
          <span className="tech-label">Pending</span>
          <ul className="flex flex-col divide-y divide-line">
            {(invites.data ?? []).map((invite) => (
              <li key={invite.id} className="flex flex-wrap items-center gap-3 py-3">
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[14px] font-semibold text-ink">
                    {invite.email}
                  </span>
                  <span className="block text-[12px] text-muted">
                    {ORG_ROLE_LABEL[invite.role]} · sent {relativeTime(invite.resent_at ?? invite.created_at)} ·{' '}
                    {new Date(invite.expires_at) <= new Date() ? 'Expired' : `Pending until ${formatDate(invite.expires_at)}`}
                  </span>
                </span>
                {can(organization.role, 'org:invite') && (
                  <Button
                    size="sm"
                    variant="secondary"
                    icon={<RefreshCw className="h-3.5 w-3.5" />}
                    onClick={async () => {
                      setError(null)
                      try {
                        await resendInvite(invite.id)
                        await queryClient.invalidateQueries({ queryKey: ['org-invites', organization.id] })
                        toast(`Invitation sent again to ${invite.email}`)
                      } catch (resendError) {
                        setError(errorMessage(resendError, 'Could not resend'))
                      }
                    }}
                  >
                    Resend
                  </Button>
                )}
                <Button
                  size="sm"
                  variant="secondary"
                  icon={<Copy className="h-3.5 w-3.5" />}
                  onClick={() => {
                    void navigator.clipboard.writeText(
                      `${window.location.origin}${import.meta.env.BASE_URL}invite/${invite.token}`,
                    )
                    toast('Invitation link copied')
                  }}
                >
                  Copy link
                </Button>
                {can(organization.role, 'org:manage') && (
                  <button
                    onClick={() => mutations.revoke.mutate(invite.id)}
                    aria-label={`Revoke the invitation for ${invite.email}`}
                    className="flex h-8 w-8 items-center justify-center rounded-full text-muted transition-colors hover:bg-signal-no/10 hover:text-signal-no"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                )}
              </li>
            ))}
          </ul>
        </Card>
      )}
      </>
      )}
    </div>
  )
}

/** Collaborators : les gens avec qui j'ai travaillé, toutes organisations confondues. */
function CollaboratorsTab() {
  const collaborators = useQuery({ queryKey: ['collaborators'], queryFn: listCollaborators })
  if (collaborators.isLoading) return <Skeleton className="h-40" />
  if (collaborators.error) return <FormError>{errorMessage(collaborators.error, 'Could not load your collaborators')}</FormError>
  const people = collaborators.data ?? []
  if (people.length === 0) {
    return (
      <EmptyState
        icon={<Users className="h-5 w-5" />}
        title="No collaborators yet"
        description="Everyone you share a project with appears here, whatever their organization."
      />
    )
  }
  return (
    <Card className="flex flex-col gap-2">
      <span className="tech-label">{people.length} collaborator{people.length === 1 ? '' : 's'}</span>
      <ul className="flex flex-col divide-y divide-line">
        {people.map((person) => (
          <li key={person.profile_id} className="flex flex-wrap items-center gap-3 py-3">
            <Avatar src={person.avatar_url ?? undefined} name={person.name} size="sm" />
            <span className="min-w-0 flex-1">
              <span className="block truncate text-[15px] font-bold text-ink">{person.name}</span>
              <span className="block truncate text-[13px] text-muted">
                {[person.job_title, person.orgs.join(', ')].filter(Boolean).join(' · ')}
              </span>
            </span>
            <span className="text-right text-[12.5px] text-muted">
              {person.projects > 0 ? `${person.projects} shared project${person.projects === 1 ? '' : 's'}` : 'Same organization'}
              {person.last_project && <span className="block">Last: {person.last_project}</span>}
            </span>
          </li>
        ))}
      </ul>
      <p className="text-[12.5px] text-muted">
        Add any of them to a project from its Team tab, with « Invite to team ». They get access at once.
      </p>
    </Card>
  )
}
