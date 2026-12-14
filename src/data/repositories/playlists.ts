import { supabase } from '@/lib/supabase'
import { signedUrl } from '@/lib/storage'
import type { ReviewPlaylistRow } from '@/types/database'

/**
 * Playlists d'auditions (CHG‑16) : des sélections nommées, partagées par tous
 * les membres et Guests du projet. Jamais visibles du talent.
 */
export type Playlist = ReviewPlaylistRow & { applicationIds: string[] }

export async function listPlaylists(projectId: string): Promise<Playlist[]> {
  const { data, error } = await supabase
    .from('review_playlists')
    .select('*, review_playlist_items ( application_id )')
    .eq('project_id', projectId)
    .order('created_at', { ascending: true })
  if (error) throw error
  type Join = ReviewPlaylistRow & { review_playlist_items: { application_id: string }[] | null }
  return ((data ?? []) as unknown as Join[]).map(({ review_playlist_items, ...row }) => ({
    ...row,
    applicationIds: (review_playlist_items ?? []).map((item) => item.application_id),
  }))
}

export async function createPlaylist(projectId: string, name: string): Promise<ReviewPlaylistRow> {
  const { data, error } = await supabase
    .from('review_playlists')
    .insert({ project_id: projectId, name: name.trim() })
    .select()
    .single()
  if (error) {
    if (error.code === '23505') throw new Error('A playlist with this name already exists')
    throw error
  }
  return data
}

export async function addToPlaylist(playlistId: string, applicationId: string): Promise<void> {
  const { error } = await supabase
    .from('review_playlist_items')
    .upsert({ playlist_id: playlistId, application_id: applicationId }, { onConflict: 'playlist_id,application_id', ignoreDuplicates: true })
  if (error) throw error
}

export async function removeFromPlaylist(playlistId: string, applicationId: string): Promise<void> {
  const { error } = await supabase
    .from('review_playlist_items')
    .delete()
    .eq('playlist_id', playlistId)
    .eq('application_id', applicationId)
  if (error) throw error
}

export async function deletePlaylist(playlistId: string): Promise<void> {
  const { error } = await supabase.from('review_playlists').delete().eq('id', playlistId)
  if (error) throw error
}

/** Toutes les tapes d'un talent sur ce casting (audition, callbacks, nouvelles prises). */
export type TalentTape = {
  id: string
  applicationId: string
  roleName: string
  submittedAt: string
  durationSeconds: number | null
  bucket: string
  path: string
  /** Audition (la première tape d'une candidature), Callback (une tape après un callback) ou New take. */
  kind: 'audition' | 'callback' | 'take'
}

export async function listTalentTapes(talentId: string, castingId: string): Promise<TalentTape[]> {
  const { data, error } = await supabase
    .from('self_tapes')
    .select('id, application_id, duration_s, submitted_at, media_assets ( bucket, path ), applications!inner ( talent_id, status, roles!inner ( name, casting_call_id ) )')
    .eq('applications.talent_id', talentId)
    .eq('applications.roles.casting_call_id', castingId)
    .order('submitted_at', { ascending: true })
  if (error) throw error
  type Join = {
    id: string
    application_id: string
    duration_s: number | null
    submitted_at: string
    media_assets: { bucket: string; path: string } | null
    applications: { status: string; roles: { name: string } | null } | null
  }
  const seen = new Set<string>()
  return ((data ?? []) as unknown as Join[])
    .filter((row) => row.media_assets)
    .map((row) => {
      const first = !seen.has(row.application_id)
      seen.add(row.application_id)
      const called = ['callback', 'offer', 'cast'].includes(row.applications?.status ?? '')
      return {
      id: row.id,
      applicationId: row.application_id,
      roleName: row.applications?.roles?.name ?? '',
      submittedAt: row.submitted_at,
      durationSeconds: row.duration_s,
      bucket: row.media_assets!.bucket,
      path: row.media_assets!.path,
      kind: (first ? 'audition' : called ? 'callback' : 'take') as TalentTape['kind'],
      }
    })
}

export const tapeUrl = (tape: TalentTape) => signedUrl(tape.bucket, tape.path)
