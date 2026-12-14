import { useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { LogOut, Mail, RefreshCw, UserPlus, X } from 'lucide-react'
import { Avatar, Button, Card, FormError, SelectInput, Spinner, Tag, TextField } from '@/components/ui'
import { EditModal } from '@/components/EditModal'
import { EmptyState } from '@/components/EmptyState'
import { Skeleton } from '@/components/Skeleton'
import { useToast } from '@/components/Toast'
import { useAuth } from '@/features/auth/AuthProvider'
import { useOrgMembers } from '@/features/organizations/queries'
import { useProjectAccess, useProjectTeam } from './access'
import {
  addCollaborator,
  inviteToProject,
  leaveProject,
  listCollaborators,
  listProjectInvites,
  removeProjectMember,
  resendInvite,
  revokeProjectInvite,
  setProjectRole,
} from '@/data/repositories/teamAccess'
import { PROJECT_ROLE_LABEL, TEAM_MODE_LABEL } from '@/lib/access'
import { formatDate } from '@/lib/format'
import { errorMessage } from '@/lib/supabase'
import type { ProjectRoleDb, TeamModeDb } from '@/types/database'

const ROLES: ProjectRoleDb[] = ['decider', 'reviewer', 'viewer']

/**
 * Le tab Team d'un projet (S‑17) : qui est sur le projet, avec quel rôle,
 * les invitations « Pending » (Resend), « Invite to team » (S‑22), retirer un
 * Guest, « Leave project ».
 */
export function ProjectTeamTab({ projectId, orgId, teamMode }: { projectId: string; orgId: string | undefined; teamMode?: TeamModeDb }) {
  const toast = useToast()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { profile } = useAuth()
  const access = useProjectAccess(projectId).data
  const team = useProjectTeam(projectId)
  const orgMembers = useOrgMembers(orgId)
  const invites = useQuery({ queryKey: ['project-invites', projectId], queryFn: () => listProjectInvites(projectId) })
  const [inviting, setInviting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const orgRole = useMemo(() => {
    const map = new Map<string, string>()
    for (const member of orgMembers.data ?? []) if (member.status === 'active') map.set(member.profile_id, member.role)
    return map
  }, [orgMembers.data])
  const myOrgRole = profile ? orgRole.get(profile.id) : undefined
  const mayManage = Boolean(access?.isAdmin) || myOrgRole === 'owner' || myOrgRole === 'admin'

  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ['project-team', projectId] }),
      queryClient.invalidateQueries({ queryKey: ['project-invites', projectId] }),
      queryClient.invalidateQueries({ queryKey: ['project-access', projectId] }),
    ])

  async function run(action: () => Promise<unknown>, success: string) {
    setError(null)
    try {
      await action()
      await refresh()
      toast(success)
    } catch (runError) {
      setError(errorMessage(runError, 'That did not work'))
    }
  }

  const mayRemove = (profileId: string) => {
    if (!mayManage || profileId === profile?.id) return false
    const target = orgRole.get(profileId)
    if (target === 'owner') return false
    if (target === 'admin' && myOrgRole !== 'owner') return false
    return true
  }

  return (
    <Card className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-[19px] font-bold text-ink">Project team</h2>
          {teamMode && <p className="text-[13px] text-muted">{TEAM_MODE_LABEL[teamMode]} mode</p>}
        </div>
        {mayManage && (
          <Button size="sm" icon={<UserPlus className="h-3.5 w-3.5" />} onClick={() => setInviting(true)}>
            Invite to team
          </Button>
        )}
      </div>

      {error && <FormError>{error}</FormError>}

      {team.isLoading ? (
        <Skeleton className="h-24" />
      ) : (team.data ?? []).length === 0 ? (
        <EmptyState compact title="Nobody on this project yet" />
      ) : (
        <ul className="flex flex-col divide-y divide-line">
          {(team.data ?? []).map((member) => {
            const guest = !orgRole.has(member.profileId)
            const me = member.profileId === profile?.id
            return (
              <li key={member.profileId} className="flex flex-wrap items-center gap-3 py-2.5">
                <Avatar src={member.avatarUrl ?? undefined} name={member.name} size="sm" />
                <span className="min-w-0 flex-1">
                  <span className="flex flex-wrap items-center gap-1.5 text-[14px] font-semibold text-ink">
                    {member.name}
                    {me && <span className="text-[12px] font-normal text-muted">(you)</span>}
                    {member.isAdmin && <Tag>Project Admin</Tag>}
                    {guest && <Tag tone="cream">Guest</Tag>}
                  </span>
                  {member.jobTitle && <span className="block text-[12.5px] text-muted">{member.jobTitle}</span>}
                </span>
                {mayManage && !me ? (
                  <SelectInput
                    aria-label={`Role of ${member.name}`}
                    value={member.role}
                    onChange={(event) =>
                      run(() => setProjectRole(projectId, member.profileId, event.target.value as ProjectRoleDb), 'Role changed')
                    }
                    className="w-36"
                  >
                    {ROLES.map((role) => (
                      <option key={role} value={role}>
                        {PROJECT_ROLE_LABEL[role]}
                      </option>
                    ))}
                  </SelectInput>
                ) : (
                  <span className="text-[13px] text-muted">{PROJECT_ROLE_LABEL[member.role]}</span>
                )}
                {mayRemove(member.profileId) && (
                  <button
                    type="button"
                    aria-label={`Remove ${member.name}`}
                    onClick={() => {
                      if (window.confirm(`Remove ${member.name} from this project? Their ratings and decisions stay.`)) {
                        void run(() => removeProjectMember(projectId, member.profileId), `${member.name} removed`)
                      }
                    }}
                    className="flex h-8 w-8 items-center justify-center rounded-full text-muted hover:bg-signal-no/10 hover:text-signal-no"
                  >
                    <X className="h-4 w-4" />
                  </button>
                )}
              </li>
            )
          })}
        </ul>
      )}

      {(invites.data ?? []).length > 0 && (
        <section className="flex flex-col gap-1">
          <h3 className="tech-label">Pending</h3>
          <ul className="flex flex-col divide-y divide-line">
            {(invites.data ?? []).map((invite) => {
              const expired = new Date(invite.expires_at) <= new Date()
              return (
                <li key={invite.id} className="flex flex-wrap items-center gap-3 py-2.5">
                  <span className="flex h-8 w-8 items-center justify-center rounded-full bg-paper text-muted">
                    <Mail className="h-4 w-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[14px] font-semibold text-ink">{invite.email}</span>
                    <span className="block text-[12px] text-muted">
                      {PROJECT_ROLE_LABEL[invite.project_role]} · {expired ? 'Expired' : `Pending, valid until ${formatDate(invite.expires_at)}`}
                    </span>
                  </span>
                  {mayManage && (
                    <>
                      <Button size="sm" variant="secondary" icon={<RefreshCw className="h-3.5 w-3.5" />} onClick={() => run(() => resendInvite(invite.id), 'Invitation sent again')}>
                        Resend
                      </Button>
                      <button
                        type="button"
                        aria-label={`Cancel the invitation to ${invite.email}`}
                        onClick={() => run(() => revokeProjectInvite(invite.id), 'Invitation cancelled')}
                        className="flex h-8 w-8 items-center justify-center rounded-full text-muted hover:bg-ink/5 hover:text-ink"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </>
                  )}
                </li>
              )
            })}
          </ul>
        </section>
      )}

      {access && (
        <div className="border-t border-line pt-3">
          <Button
            size="sm"
            variant="ghost"
            icon={<LogOut className="h-3.5 w-3.5" />}
            onClick={async () => {
              if (!window.confirm('Leave this project? You lose access at once.')) return
              try {
                await leaveProject(projectId)
                toast('You left the project')
                navigate('/studio/projects')
              } catch (leaveError) {
                setError(errorMessage(leaveError, 'You could not leave the project'))
              }
            }}
          >
            Leave project
          </Button>
        </div>
      )}

      {inviting && (
        <InviteToTeamDialog
          projectId={projectId}
          already={new Set((team.data ?? []).map((member) => member.profileId))}
          onClose={() => setInviting(false)}
          onDone={async (message) => {
            setInviting(false)
            await refresh()
            toast(message)
          }}
        />
      )}
    </Card>
  )
}

/** S‑22 : un email (avec le carnet Collaborators en suggestion) et un rôle, Viewer par défaut. */
function InviteToTeamDialog({
  projectId,
  already,
  onClose,
  onDone,
}: {
  projectId: string
  already: Set<string>
  onClose: () => void
  onDone: (message: string) => void
}) {
  const collaborators = useQuery({ queryKey: ['collaborators'], queryFn: listCollaborators })
  const [email, setEmail] = useState('')
  const [role, setRole] = useState<ProjectRoleDb>('viewer')
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  const query = email.trim().toLowerCase()
  const suggestions = (collaborators.data ?? [])
    .filter((person) => !already.has(person.profile_id))
    .filter((person) => !query || person.name.toLowerCase().includes(query) || person.email.toLowerCase().includes(query))
    .slice(0, 5)

  async function send() {
    setBusy(true)
    setError(null)
    try {
      const result = await inviteToProject(projectId, email, role)
      onDone(result.kind === 'added' ? `Added to the project as ${PROJECT_ROLE_LABEL[role]}` : `Invitation sent to ${email.trim()}`)
    } catch (sendError) {
      setError(errorMessage(sendError, 'The invitation could not be sent'))
    } finally {
      setBusy(false)
    }
  }

  async function pick(profileId: string, name: string) {
    setBusy(true)
    setError(null)
    try {
      await addCollaborator(projectId, profileId, role)
      onDone(`${name} added as ${PROJECT_ROLE_LABEL[role]}`)
    } catch (pickError) {
      setError(errorMessage(pickError, 'Could not add this person'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <EditModal open title="Invite to team" onClose={onClose}>
      <div className="flex flex-col gap-4">
        <TextField
          id="invite-email"
          label="Email or name"
          plainLabel
          type="text"
          autoComplete="off"
          placeholder="name@company.com"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
        <label className="flex flex-col gap-2">
          <span className="text-[15px] font-semibold text-ink">Role on this project</span>
          <SelectInput aria-label="Role on this project" value={role} onChange={(event) => setRole(event.target.value as ProjectRoleDb)}>
            {ROLES.map((option) => (
              <option key={option} value={option}>
                {PROJECT_ROLE_LABEL[option]}
              </option>
            ))}
          </SelectInput>
        </label>

        {suggestions.length > 0 && (
          <section aria-label="Collaborators" className="flex flex-col gap-1">
            <span className="tech-label">From your collaborators</span>
            <ul className="flex flex-col divide-y divide-line rounded-field border border-line">
              {suggestions.map((person) => (
                <li key={person.profile_id} className="flex items-center gap-3 px-3 py-2">
                  <Avatar src={person.avatar_url ?? undefined} name={person.name} size="sm" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[14px] font-semibold text-ink">{person.name}</span>
                    <span className="block truncate text-[12px] text-muted">
                      {[person.job_title, person.orgs.join(', ')].filter(Boolean).join(' · ')}
                    </span>
                  </span>
                  <Button size="sm" variant="secondary" disabled={busy} onClick={() => pick(person.profile_id, person.name)}>
                    Add
                  </Button>
                </li>
              ))}
            </ul>
          </section>
        )}

        <p className="text-[12.5px] text-muted">
          Someone in your organization is added at once. Anyone else becomes a Guest of this project only, and gets a
          link valid for 15 days.
        </p>
        {error && <FormError>{error}</FormError>}
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={send} disabled={busy || !email.includes('@')} icon={busy ? <Spinner /> : undefined}>
            Send invitation
          </Button>
        </div>
      </div>
    </EditModal>
  )
}
