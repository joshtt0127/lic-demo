import { supabase } from '@/lib/supabase'
import { SIGNED_URL_TTL_SECONDS } from '@/lib/storage'
import type {
  CandidateViewRow,
  MediaAssetRow,
  OrganizationRow,
  ProfileRow,
  ProjectRow,
  TapeStillRow,
  WallPlacementRow,
  WallRoleViewRow,
  WallScenarioRow,
  WallSelectionHistoryRow,
} from '@/types/database'

/**
 * The Wall — accès aux données. Trois vues (User Flow Production, S‑19) :
 *
 * - **Live** : `v_wall_roles`, dérivée des statuts. Seuls les Cast y sont ;
 *   le mur ne stocke jamais qui est casté.
 * - **My simulation** : `wall_selections` (une par rôle et par personne),
 *   écrite par `set_wall_selection()`.
 * - **Scenarios** : `wall_scenarios` + `wall_scenario_slots`, nommés et
 *   partagés (`share_wall_scenario()`), écrits par `set_scenario_slot()`.
 *
 * Une simulation ne change jamais un statut. L'ordre des cartes
 * (`projects.wall_order`) est le même pour toute l'équipe.
 */

/** Quel mur on regarde. */
export type WallBoard = { kind: 'live' } | { kind: 'mine' } | { kind: 'scenario'; id: string }

export const STILLS_BUCKET = 'tape-stills'

export type WallProject = Pick<
  ProjectRow,
  | 'id'
  | 'org_id'
  | 'title'
  | 'subtitle'
  | 'synopsis'
  | 'poster_url'
  | 'genre'
  | 'production_type'
  | 'company_name'
  | 'director_name'
  | 'casting_director_name'
  | 'status'
  | 'wall_order'
> & { organization: Pick<OrganizationRow, 'id' | 'name' | 'logo_url'> | null }

export async function getWallProject(projectId: string): Promise<WallProject | null> {
  const { data, error } = await supabase
    .from('projects')
    .select(
      'id, org_id, title, subtitle, synopsis, poster_url, genre, production_type, company_name, director_name, casting_director_name, status, wall_order, organizations ( id, name, logo_url )',
    )
    .eq('id', projectId)
    .maybeSingle()
  if (error) throw error
  if (!data) return null
  const { organizations, ...project } = data as unknown as Omit<WallProject, 'organization'> & {
    organizations: WallProject['organization']
  }
  return { ...project, organization: organizations }
}

export async function listWallRoles(projectId: string): Promise<WallRoleViewRow[]> {
  const { data, error } = await supabase.from('v_wall_roles').select('*').eq('project_id', projectId)
  if (error) throw error
  return data ?? []
}

/** Qui est posé où, sur ma simulation ou sur un scénario. */
export async function listWallPlacements(projectId: string, board: WallBoard): Promise<WallPlacementRow[]> {
  if (board.kind === 'live') return []
  let query = supabase.from('v_wall_placements').select('*').eq('project_id', projectId)
  // La policy de wall_selections ne rend que mon propre mur.
  query = board.kind === 'mine' ? query.not('owner_id', 'is', null) : query.eq('scenario_id', board.id)
  const { data, error } = await query
  if (error) throw error
  return data ?? []
}

/** Poser un comédien sur la carte d'un rôle, ou la vider (`null`), sur ma simulation ou un scénario. */
export async function setWallSelection(
  roleId: string,
  applicationId: string | null,
  board: WallBoard = { kind: 'mine' },
): Promise<void> {
  if (board.kind === 'live') throw new Error('Live shows only Cast talents: change a status in the player')
  const { error } =
    board.kind === 'mine'
      ? await supabase.rpc('set_wall_selection', { p_role: roleId, p_application: applicationId })
      : await supabase.rpc('set_scenario_slot', { p_scenario: board.id, p_role: roleId, p_application: applicationId })
  if (error) throw error
}

export type WallScenario = WallScenarioRow & {
  author: Pick<ProfileRow, 'id' | 'first_name' | 'last_name'> | null
}

export async function listWallScenarios(projectId: string): Promise<WallScenario[]> {
  const { data, error } = await supabase
    .from('wall_scenarios')
    .select('*, profiles!wall_scenarios_created_by_fkey ( id, first_name, last_name )')
    .eq('project_id', projectId)
    .order('created_at', { ascending: false })
  if (error) throw error
  type Joined = WallScenarioRow & { profiles: WallScenario['author'] }
  return ((data ?? []) as unknown as Joined[]).map(({ profiles, ...row }) => ({ ...row, author: profiles }))
}

/** « Share as scenario » : ma simulation, copiée sous un nom que l'équipe voit. */
export async function shareWallScenario(projectId: string, name: string): Promise<string> {
  const { data, error } = await supabase.rpc('share_wall_scenario', { p_project: projectId, p_name: name })
  if (error) throw error
  return data as string
}

export async function deleteWallScenario(scenarioId: string): Promise<void> {
  const { error, count } = await supabase.from('wall_scenarios').delete({ count: 'exact' }).eq('id', scenarioId)
  if (error) throw error
  if (!count) throw new Error('Only whoever shared this scenario, or a Project Admin, can delete it')
}

/** L'ordre choisi par l'équipe ; `null` rend l'ordre d'importance. */
export async function setWallOrder(projectId: string, order: string[] | null): Promise<void> {
  const { error } = await supabase.rpc('set_wall_order', { p_project: projectId, p_order: order })
  if (error) throw error
}

export type WallHistoryEntry = WallSelectionHistoryRow & {
  changer: Pick<ProfileRow, 'id' | 'first_name' | 'last_name' | 'avatar_url'> | null
}

export async function listSelectionHistory(roleId: string, board: WallBoard = { kind: 'mine' }): Promise<WallHistoryEntry[]> {
  if (board.kind === 'live') return listLiveHistory(roleId)
  let query = supabase
    .from('wall_selection_history')
    .select('*, profiles!wall_selection_history_changed_by_fkey ( id, first_name, last_name, avatar_url )')
    .eq('role_id', roleId)
  query = board.kind === 'mine' ? query.not('owner_id', 'is', null) : query.eq('scenario_id', board.id)
  const { data, error } = await query.order('changed_at', { ascending: false }).limit(30)
  if (error) throw error
  type Joined = WallSelectionHistoryRow & { profiles: WallHistoryEntry['changer'] }
  return ((data ?? []) as unknown as Joined[]).map(({ profiles, ...row }) => ({ ...row, changer: profiles }))
}

/**
 * L'historique de Live : les décisions Cast et leurs retours en arrière, lus
 * dans le journal des faits (`events`), au même format que celui d'un mur.
 */
async function listLiveHistory(roleId: string): Promise<WallHistoryEntry[]> {
  const { data, error } = await supabase
    .from('events')
    .select('id, type, entity_id, project_id, occurred_at, metadata, profiles!events_actor_id_fkey ( id, first_name, last_name, avatar_url )')
    .eq('role_id', roleId)
    .in('type', ['CAST', 'DECISION_REVERTED'])
    .order('occurred_at', { ascending: false })
    .limit(30)
  if (error) throw error
  type Row = {
    id: number
    type: string
    entity_id: string
    project_id: string | null
    occurred_at: string
    metadata: Record<string, unknown> | null
    profiles: WallHistoryEntry['changer']
  }
  const rows = ((data ?? []) as unknown as Row[]).filter(
    (row) => row.type === 'CAST' || row.metadata?.decision === 'cast',
  )
  if (rows.length === 0) return []
  const { data: names, error: namesError } = await supabase
    .from('v_candidates')
    .select('application_id, name')
    .in('application_id', [...new Set(rows.map((row) => row.entity_id))])
  if (namesError) throw namesError
  const nameOf = new Map((names ?? []).map((row) => [row.application_id, row.name]))
  return rows.map((row) => {
    const name = nameOf.get(row.entity_id) ?? 'A talent'
    const cast = row.type === 'CAST'
    return {
      id: row.id,
      role_id: roleId,
      project_id: row.project_id ?? '',
      owner_id: null,
      scenario_id: null,
      previous_application_id: cast ? null : row.entity_id,
      new_application_id: cast ? row.entity_id : null,
      previous_name: cast ? null : name,
      new_name: cast ? name : null,
      changed_by: row.profiles?.id ?? null,
      changed_at: row.occurred_at,
      changer: row.profiles,
    }
  })
}

/** Un candidat qu'on peut poser sur la carte : une audition envoyée, avec sa tape. */
export type WallCandidate = CandidateViewRow & { self_tape_id: string; duration_s: number | null }

export async function listWallCandidates(roleId: string): Promise<WallCandidate[]> {
  const { data, error } = await supabase
    .from('v_candidates')
    .select('*')
    .eq('role_id', roleId)
    .not('status', 'in', '(draft,withdrawn)')
    .eq('has_self_tape', true)
  if (error) throw error
  const candidates = data ?? []
  if (candidates.length === 0) return []

  const { data: tapes, error: tapesError } = await supabase
    .from('self_tapes')
    .select('id, application_id, duration_s, submitted_at')
    .in(
      'application_id',
      candidates.map((candidate) => candidate.application_id),
    )
    .order('submitted_at', { ascending: false })
  if (tapesError) throw tapesError
  const latest = new Map<string, { id: string; duration_s: number | null }>()
  for (const tape of tapes ?? []) if (!latest.has(tape.application_id)) latest.set(tape.application_id, tape)

  return candidates.flatMap((candidate) => {
    const tape = latest.get(candidate.application_id)
    return tape ? [{ ...candidate, self_tape_id: tape.id, duration_s: tape.duration_s }] : []
  })
}

// ── Self-tapes : vidéo signée et image tirée de la tape ─────────────────────

/** L'URL signée de la vidéo d'une self-tape (pour la lire ou en tirer une image). */
export async function signSelfTapes(selfTapeIds: string[]): Promise<Record<string, string>> {
  if (selfTapeIds.length === 0) return {}
  const { data, error } = await supabase
    .from('self_tapes')
    .select('id, media_assets ( bucket, path )')
    .in('id', selfTapeIds)
  if (error) throw error
  type Row = { id: string; media_assets: Pick<MediaAssetRow, 'bucket' | 'path'> | null }
  const rows = ((data ?? []) as unknown as Row[]).filter((row) => row.media_assets)
  const byBucket = new Map<string, Row[]>()
  for (const row of rows) {
    const bucket = row.media_assets!.bucket
    byBucket.set(bucket, [...(byBucket.get(bucket) ?? []), row])
  }
  const out: Record<string, string> = {}
  for (const [bucket, group] of byBucket) {
    const { data: signed, error: signError } = await supabase.storage
      .from(bucket)
      .createSignedUrls(
        group.map((row) => row.media_assets!.path),
        SIGNED_URL_TTL_SECONDS,
      )
    if (signError) throw signError
    signed.forEach((item, index) => {
      if (item.signedUrl) out[group[index].id] = item.signedUrl
    })
  }
  return out
}

export type TapeStill = Pick<TapeStillRow, 'self_tape_id' | 'width' | 'height' | 'at_s'> & { url: string }

/** Les images déjà tirées, signées en un appel. */
export async function listTapeStills(selfTapeIds: string[]): Promise<Record<string, TapeStill>> {
  if (selfTapeIds.length === 0) return {}
  const { data, error } = await supabase
    .from('tape_stills')
    .select('self_tape_id, path, width, height, at_s')
    .in('self_tape_id', selfTapeIds)
  if (error) throw error
  const rows = data ?? []
  if (rows.length === 0) return {}
  const { data: signed, error: signError } = await supabase.storage
    .from(STILLS_BUCKET)
    .createSignedUrls(
      rows.map((row) => row.path),
      SIGNED_URL_TTL_SECONDS,
    )
  if (signError) throw signError
  const out: Record<string, TapeStill> = {}
  signed.forEach((item, index) => {
    const row = rows[index]
    if (item.signedUrl) {
      out[row.self_tape_id] = {
        self_tape_id: row.self_tape_id,
        width: row.width,
        height: row.height,
        at_s: row.at_s,
        url: item.signedUrl,
      }
    }
  })
  return out
}

/**
 * Range l'image tirée d'une tape : le fichier d'abord, la ligne ensuite. Deux
 * personnes qui ouvrent le mur en même temps peuvent produire la même image ;
 * la seconde écrase le fichier (identique) et la ligne existe déjà.
 */
export async function saveTapeStill(input: {
  selfTapeId: string
  orgId: string
  blob: Blob
  atSeconds: number
  width: number
  height: number
  profileId: string
}): Promise<void> {
  const path = `${input.orgId}/${input.selfTapeId}.jpg`
  const { error: uploadError } = await supabase.storage
    .from(STILLS_BUCKET)
    .upload(path, input.blob, { contentType: 'image/jpeg', upsert: true })
  if (uploadError) throw uploadError
  const { error } = await supabase.from('tape_stills').upsert({
    self_tape_id: input.selfTapeId,
    org_id: input.orgId,
    path,
    at_s: Math.round(input.atSeconds * 100) / 100,
    width: input.width,
    height: input.height,
    created_by: input.profileId,
  }, { onConflict: 'self_tape_id', ignoreDuplicates: true })
  // Déjà enregistrée par une autre session : c'est la même image, rien à faire.
  if (error) throw error
}

/**
 * Les changements du mur en direct. Le journal reçoit une ligne pour chaque
 * changement (y compris un retrait), filtrable par projet.
 */
export function subscribeToWall(projectId: string, onChange: () => void): () => void {
  const channel = supabase
    .channel(`wall-${projectId}`)
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'wall_selection_history', filter: `project_id=eq.${projectId}` },
      () => onChange(),
    )
    .subscribe()
  return () => {
    void supabase.removeChannel(channel)
  }
}
