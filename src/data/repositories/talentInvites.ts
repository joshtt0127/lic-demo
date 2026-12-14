import { supabase } from '@/lib/supabase'
import type { MessageTemplateKind, MessageTemplateRow } from '@/types/database'

/**
 * PF6 · Invite talents (S‑23) et Settings > Templates (S‑26). La base
 * (`invite_talents`) vérifie qui peut inviter, livre l'invitation dans la
 * messagerie d'un talent inscrit, et envoie un email aux autres.
 */

export async function inviteTalents(input: {
  projectId: string
  roleId: string
  talentIds: string[]
  emails: string[]
  message: string
}): Promise<{ invited: number; emailed: number }> {
  const { data, error } = await supabase.rpc('invite_talents', {
    p_project: input.projectId,
    p_role: input.roleId,
    p_talents: input.talentIds,
    p_emails: input.emails,
    p_message: input.message,
  })
  if (error) throw error
  return data as unknown as { invited: number; emailed: number }
}

export const TEMPLATE_KINDS: { kind: MessageTemplateKind; label: string; when: string }[] = [
  { kind: 'invite', label: 'Audition invitation', when: 'Prefilled in « Invite talents ». You can edit it before sending.' },
  { kind: 'callback', label: 'Callback', when: 'Sent when a talent moves to Callback.' },
  { kind: 'cast', label: 'Cast', when: 'Sent when a talent is cast.' },
  { kind: 'rejection', label: 'Not selected', when: 'Sent to passed talents when the project is Completed.' },
  { kind: 'project_ended', label: 'Project not moving forward', when: 'Sent to every applicant when a project is archived before it is cast.' },
]

/** Les textes par défaut : le miroir exact de `default_template()` en base. */
export const DEFAULT_TEMPLATES: Record<MessageTemplateKind, string> = {
  invite:
    'Hi {talent}, we would love to see you audition for {role} in {project}. Open the casting to send your self-tape.',
  callback: '{project} · {role}: callback requested',
  cast: '{project} · {role}: you have been cast',
  rejection: '{project} · {role}: the role has been cast. Thank you for your audition.',
  project_ended: '{project}: this project will not move forward. Thank you for your audition.',
}

export function fillTemplate(body: string, values: { project?: string; role?: string; talent?: string }): string {
  return body
    .split('{project}').join(values.project ?? '')
    .split('{role}').join(values.role ?? '')
    .split('{talent}').join(values.talent ?? '')
}

export async function listTemplates(orgId: string): Promise<Partial<Record<MessageTemplateKind, MessageTemplateRow>>> {
  const { data, error } = await supabase.from('message_templates').select('*').eq('org_id', orgId)
  if (error) throw error
  return Object.fromEntries((data ?? []).map((row) => [row.kind, row]))
}

export async function saveTemplate(orgId: string, kind: MessageTemplateKind, body: string, profileId: string): Promise<void> {
  const { error } = await supabase
    .from('message_templates')
    .upsert({ org_id: orgId, kind, body, updated_by: profileId, updated_at: new Date().toISOString() }, { onConflict: 'org_id,kind' })
  if (error) throw error
}

export async function resetTemplate(orgId: string, kind: MessageTemplateKind): Promise<void> {
  const { error } = await supabase.from('message_templates').delete().eq('org_id', orgId).eq('kind', kind)
  if (error) throw error
}

export type TalentHit = { profileId: string; name: string; avatarUrl: string | null }

/** Un talent par son nom, en base (recherche globale, Invite talents) : chaque mot doit être dans le prénom ou le nom. */
export async function searchTalentsByName(term: string, limit = 8): Promise<TalentHit[]> {
  const words = term
    .toLowerCase()
    .replace(/[,()%*\\]/g, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 3)
  if (words.length === 0) return []
  let query = supabase
    .from('profiles')
    .select('id, first_name, last_name, avatar_url')
    .eq('account_type', 'talent')
    .limit(limit)
  for (const word of words) query = query.or(`first_name.ilike.%${word}%,last_name.ilike.%${word}%`)
  const { data, error } = await query
  if (error) throw error
  return (data ?? []).map((row) => ({
    profileId: row.id,
    name: [row.first_name, row.last_name].filter(Boolean).join(' ') || 'Talent',
    avatarUrl: row.avatar_url,
  }))
}
