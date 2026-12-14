import { track } from '@/lib/analytics'
import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Check, ListPlus, Plus } from 'lucide-react'
import {
  addToPlaylist,
  createPlaylist,
  listPlaylists,
  listTalentTapes,
  removeFromPlaylist,
  type Playlist,
} from '@/data/repositories/playlists'
import { errorMessage } from '@/lib/supabase'
import { cn } from '@/lib/cn'

export const playlistsKey = (projectId: string | undefined) => ['review-playlists', projectId]

export function usePlaylists(projectId: string | undefined) {
  return useQuery({
    queryKey: playlistsKey(projectId),
    queryFn: () => listPlaylists(projectId as string),
    enabled: Boolean(projectId),
  })
}

export function usePlaylistMutations(projectId: string | undefined) {
  const client = useQueryClient()
  const refresh = () => client.invalidateQueries({ queryKey: playlistsKey(projectId) })
  return {
    create: useMutation({ mutationFn: (name: string) => createPlaylist(projectId as string, name), onSuccess: refresh }),
    toggle: useMutation({
      mutationFn: ({ playlist, applicationId }: { playlist: Playlist; applicationId: string }) =>
        playlist.applicationIds.includes(applicationId)
          ? removeFromPlaylist(playlist.id, applicationId)
          : addToPlaylist(playlist.id, applicationId).then(() => track('added_to_playlist', { count: 1 })),
      onSuccess: refresh,
    }),
    add: useMutation({
      mutationFn: ({ playlistId, applicationId }: { playlistId: string; applicationId: string }) =>
        addToPlaylist(playlistId, applicationId).then(() => track('added_to_playlist', { count: 1 })),
      onSuccess: refresh,
    }),
    /** Action groupée de la List (Rules) : un seul événement pour tout le lot. */
    addMany: useMutation({
      mutationFn: async ({ playlistId, applicationIds }: { playlistId: string; applicationIds: string[] }) => {
        for (const applicationId of applicationIds) await addToPlaylist(playlistId, applicationId)
        track('added_to_playlist', { count: applicationIds.length, bulk: true })
      },
      onSuccess: refresh,
    }),
  }
}

export function useTalentTapes(talentId: string | undefined, castingId: string | undefined) {
  return useQuery({
    queryKey: ['talent-tapes', talentId, castingId],
    queryFn: () => listTalentTapes(talentId as string, castingId as string),
    enabled: Boolean(talentId && castingId),
  })
}

/**
 * « + Add to playlist » : coche les playlists où ranger l'audition, ou en crée
 * une à la volée. Utilisé dans le player et au survol d'une ligne de la List.
 */
export function AddToPlaylist({
  projectId,
  applicationId,
  tone = 'light',
  compact = false,
}: {
  projectId: string
  applicationId: string
  tone?: 'light' | 'dark'
  compact?: boolean
}) {
  const playlists = usePlaylists(projectId)
  const mutations = usePlaylistMutations(projectId)
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)
  const inCount = (playlists.data ?? []).filter((playlist) => playlist.applicationIds.includes(applicationId)).length
  const dark = tone === 'dark'

  async function create() {
    if (!name.trim()) return
    setError(null)
    try {
      const playlist = await mutations.create.mutateAsync(name)
      await mutations.add.mutateAsync({ playlistId: playlist.id, applicationId })
      setName('')
    } catch (createError) {
      setError(errorMessage(createError, 'Could not create the playlist'))
    }
  }

  return (
    <div className="relative" onClick={(event) => event.stopPropagation()}>
      <button
        type="button"
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen((value) => !value)}
        className={cn(
          'inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-[12.5px] font-semibold transition-colors',
          dark ? 'bg-white/10 text-white hover:bg-white/15' : 'border border-line bg-card text-ink hover:bg-paper',
        )}
      >
        <ListPlus className="h-3.5 w-3.5" aria-hidden />
        {compact ? 'Add to playlist' : inCount > 0 ? `In ${inCount} playlist${inCount > 1 ? 's' : ''}` : 'Add to playlist'}
      </button>
      {open && (
        <div
          role="dialog"
          aria-label="Add to playlist"
          className="absolute right-0 z-30 mt-1 w-64 rounded-field border border-line bg-card p-2 text-ink shadow-card-hover"
        >
          <ul className="flex max-h-56 flex-col overflow-y-auto">
            {(playlists.data ?? []).map((playlist) => {
              const inside = playlist.applicationIds.includes(applicationId)
              return (
                <li key={playlist.id}>
                  <button
                    type="button"
                    role="menuitemcheckbox"
                    aria-checked={inside}
                    onClick={() => mutations.toggle.mutate({ playlist, applicationId })}
                    className="flex w-full items-center gap-2 rounded-btn px-2 py-1.5 text-left text-[13.5px] hover:bg-paper"
                  >
                    <span className={cn('flex h-4 w-4 items-center justify-center rounded border', inside ? 'border-ink bg-ink text-white' : 'border-line')}>
                      {inside && <Check className="h-3 w-3" />}
                    </span>
                    <span className="min-w-0 flex-1 truncate">{playlist.name}</span>
                    <span className="font-mono text-[11px] text-muted">{playlist.applicationIds.length}</span>
                  </button>
                </li>
              )
            })}
            {playlists.data?.length === 0 && <li className="px-2 py-1.5 text-[13px] text-muted">No playlist yet.</li>}
          </ul>
          <form
            className="mt-2 flex gap-1.5 border-t border-line pt-2"
            onSubmit={(event) => {
              event.preventDefault()
              void create()
            }}
          >
            <input
              aria-label="New playlist name"
              placeholder="New playlist"
              maxLength={60}
              value={name}
              onChange={(event) => setName(event.target.value)}
              className="h-8 min-w-0 flex-1 rounded-btn border border-line px-2 text-[13px]"
            />
            <button type="submit" aria-label="Create playlist" disabled={!name.trim() || mutations.create.isPending} className="flex h-8 w-8 items-center justify-center rounded-btn bg-ink text-white disabled:opacity-40">
              <Plus className="h-4 w-4" />
            </button>
          </form>
          {error && <p className="mt-1 text-[12px] text-signal-no">{error}</p>}
        </div>
      )}
    </div>
  )
}
