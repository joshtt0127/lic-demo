import { useEffect, useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Mail, X } from 'lucide-react'
import { Avatar, Button, FormError, SelectInput, Spinner } from '@/components/ui'
import { EditModal, TextArea } from '@/components/EditModal'
import { useToast } from '@/components/Toast'
import { useAuth } from '@/features/auth/AuthProvider'
import { useCurrentOrganization } from '@/features/organizations/queries'
import { useOrgProjects } from '@/features/studio/queries'
import { DEFAULT_TEMPLATES, fillTemplate, inviteTalents, listTemplates, searchTalentsByName } from '@/data/repositories/talentInvites'
import { getProjectSetup } from '@/data/repositories/projectLifecycle'
import { track } from '@/lib/analytics'
import { errorMessage } from '@/lib/supabase'

type Picked = { kind: 'talent'; id: string; name: string; avatarUrl: string | null } | { kind: 'email'; email: string }

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/**
 * Invite talents (S‑23, CHG‑18) : une seule fenêtre, quatre entrées. Projet
 * prérempli depuis le casting header ou le tab Roles (rôle aussi), talent
 * prérempli depuis son profil ; depuis le Command Center, on choisit le projet.
 *
 * Inscrit : l'invitation arrive dans sa messagerie, dans le fil du rôle. Pas
 * inscrit : un email avec un lien vers l'inscription Talent.
 */
export function InviteTalentsModal({
  projectId: fixedProject,
  roleId: fixedRole,
  talent,
  onClose,
}: {
  projectId?: string
  roleId?: string
  talent?: { id: string; name: string; avatarUrl?: string | null }
  onClose: () => void
}) {
  const toast = useToast()
  const { profile } = useAuth()
  const { organization } = useCurrentOrganization(profile?.id)
  const projects = useOrgProjects(fixedProject ? undefined : organization?.id)
  const live = (projects.data ?? []).filter((project) => project.status === 'casting')

  const [projectId, setProjectId] = useState(fixedProject ?? '')
  useEffect(() => {
    if (!projectId && live.length === 1) setProjectId(live[0].id)
  }, [projectId, live])
  const setup = useQuery({
    queryKey: ['project-setup', projectId],
    queryFn: () => getProjectSetup(projectId),
    enabled: Boolean(projectId),
  })
  const roles = (setup.data?.roles ?? []).filter((role) => role.published_at)
  const [roleId, setRoleId] = useState(fixedRole ?? '')
  useEffect(() => {
    if (!roleId && roles.length > 0) setRoleId(roles[0].id)
  }, [roleId, roles])

  const [picked, setPicked] = useState<Picked[]>(
    talent ? [{ kind: 'talent', id: talent.id, name: talent.name, avatarUrl: talent.avatarUrl ?? null }] : [],
  )
  const [query, setQuery] = useState('')
  const results = useQuery({
    queryKey: ['invite-talent-search', query.trim()],
    queryFn: () => searchTalentsByName(query.trim()),
    enabled: query.trim().length >= 2 && !query.includes('@'),
  })

  const templates = useQuery({
    queryKey: ['message-templates', setup.data?.project.org_id],
    queryFn: () => listTemplates(setup.data?.project.org_id as string),
    enabled: Boolean(setup.data?.project.org_id),
  })
  const role = roles.find((item) => item.id === roleId)
  const defaultMessage = useMemo(() => {
    const body = templates.data?.invite?.body ?? DEFAULT_TEMPLATES.invite
    const onlyTalent = picked.length === 1 && picked[0].kind === 'talent' ? picked[0].name.split(' ')[0] : 'there'
    return fillTemplate(body, { project: setup.data?.project.title, role: role?.name, talent: onlyTalent })
  }, [templates.data, picked, setup.data, role])
  const [message, setMessage] = useState<string | null>(null)
  const text = message ?? defaultMessage

  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)

  function addEmail() {
    const email = query.trim().toLowerCase()
    if (!EMAIL.test(email)) return
    if (!picked.some((item) => item.kind === 'email' && item.email === email)) {
      setPicked((current) => [...current, { kind: 'email', email }])
    }
    setQuery('')
  }

  async function send() {
    setError(null)
    if (!projectId || !roleId) return setError('Choose a project and a role')
    if (picked.length === 0) return setError('Add at least one talent, by name or by email')
    setBusy(true)
    try {
      const result = await inviteTalents({
        projectId,
        roleId,
        talentIds: picked.flatMap((item) => (item.kind === 'talent' ? [item.id] : [])),
        emails: picked.flatMap((item) => (item.kind === 'email' ? [item.email] : [])),
        message: text,
      })
      track('audition_invite_sent', { invited: result.invited, emailed: result.emailed })
      const parts = [
        result.invited > 0 && `${result.invited} in their Let It Cast inbox`,
        result.emailed > 0 && `${result.emailed} by email`,
      ].filter(Boolean)
      toast(`Invitation sent: ${parts.join(', ')}`)
      onClose()
    } catch (sendError) {
      setError(errorMessage(sendError, 'The invitations could not be sent'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <EditModal open title="Invite talents" onClose={onClose}>
      <div className="flex flex-col gap-4">
        {!fixedProject && (
          <label className="flex flex-col gap-2">
            <span className="text-[15px] font-semibold text-ink">Project</span>
            <SelectInput aria-label="Project" value={projectId} onChange={(event) => { setProjectId(event.target.value); setRoleId('') }}>
              <option value="">{live.length === 0 ? 'No Live project yet' : 'Choose a Live project'}</option>
              {live.map((project) => (
                <option key={project.id} value={project.id}>
                  {project.title}
                </option>
              ))}
            </SelectInput>
          </label>
        )}

        <div className="flex flex-col gap-2">
          <label htmlFor="invite-talent-search" className="text-[15px] font-semibold text-ink">
            Who
          </label>
          {picked.length > 0 && (
            <ul className="flex flex-wrap gap-1.5" aria-label="Invited">
              {picked.map((item) => {
                const key = item.kind === 'talent' ? item.id : item.email
                const label = item.kind === 'talent' ? item.name : item.email
                return (
                  <li key={key} className="flex items-center gap-1.5 rounded-full bg-paper py-1 pl-1.5 pr-1 text-[13px] text-ink">
                    {item.kind === 'talent' ? (
                      <Avatar src={item.avatarUrl ?? undefined} name={item.name} size="xs" />
                    ) : (
                      <Mail className="h-3.5 w-3.5 text-muted" />
                    )}
                    {label}
                    <button
                      type="button"
                      aria-label={`Remove ${label}`}
                      onClick={() => setPicked((current) => current.filter((other) => other !== item))}
                      className="flex h-5 w-5 items-center justify-center rounded-full text-muted hover:bg-ink/10 hover:text-ink"
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </li>
                )
              })}
            </ul>
          )}
          <input
            id="invite-talent-search"
            value={query}
            autoComplete="off"
            placeholder="Talent name, or an email if they are not on Let It Cast"
            onChange={(event) => setQuery(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                addEmail()
              }
            }}
            className="h-11 rounded-field border border-line bg-card px-3.5 text-[15px] text-ink outline-none placeholder:text-muted focus:border-ink/30"
          />
          {EMAIL.test(query.trim()) && (
            <button type="button" onClick={addEmail} className="self-start text-[13px] font-semibold text-link hover:underline">
              Invite {query.trim()} by email
            </button>
          )}
          {(results.data ?? []).length > 0 && query.trim().length >= 2 && (
            <ul className="flex max-h-52 flex-col divide-y divide-line overflow-y-auto rounded-field border border-line" aria-label="Talents found">
              {(results.data ?? []).slice(0, 8).map((found) => (
                <li key={found.profileId}>
                  <button
                    type="button"
                    onClick={() => {
                      if (!picked.some((item) => item.kind === 'talent' && item.id === found.profileId)) {
                        setPicked((current) => [...current, { kind: 'talent', id: found.profileId, name: found.name, avatarUrl: found.avatarUrl }])
                      }
                      setQuery('')
                    }}
                    className="flex w-full items-center gap-3 px-3 py-2 text-left hover:bg-paper"
                  >
                    <Avatar src={found.avatarUrl ?? undefined} name={found.name} size="sm" />
                    <span className="text-[14px] font-semibold text-ink">{found.name}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <label className="flex flex-col gap-2">
          <span className="text-[15px] font-semibold text-ink">Role</span>
          <SelectInput aria-label="Role" value={roleId} onChange={(event) => setRoleId(event.target.value)} disabled={!projectId}>
            {roles.length === 0 && <option value="">No published role</option>}
            {roles.map((item) => (
              <option key={item.id} value={item.id}>
                {item.name}
              </option>
            ))}
          </SelectInput>
        </label>

        <div className="flex flex-col gap-2">
          <label htmlFor="invite-talent-message" className="text-[15px] font-semibold text-ink">
            Message
          </label>
          <TextArea id="invite-talent-message" rows={4} value={text} onChange={(event) => setMessage(event.target.value)} />
          <p className="text-[12.5px] text-muted">From your organization&apos;s template. Edit it here for this invitation.</p>
        </div>

        {error && <FormError>{error}</FormError>}
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button onClick={send} disabled={busy || picked.length === 0 || !roleId} icon={busy ? <Spinner /> : undefined}>
            Send invitation{picked.length > 1 ? 's' : ''}
          </Button>
        </div>
      </div>
    </EditModal>
  )
}
