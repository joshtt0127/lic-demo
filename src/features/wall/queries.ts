import { useEffect } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import {
  deleteWallScenario,
  getWallProject,
  listSelectionHistory,
  listWallCandidates,
  listWallPlacements,
  listWallRoles,
  listWallScenarios,
  setWallOrder,
  setWallSelection,
  shareWallScenario,
  signSelfTapes,
  subscribeToWall,
  type WallBoard,
  type WallProject,
} from '@/data/repositories/wall'
import type { WallPlacementRow } from '@/types/database'

/**
 * The Wall — données serveur.
 *
 * Le mur est partagé : chaque changement d'une personne de l'équipe arrive
 * chez les autres par le temps réel (journal des sélections), et les
 * compteurs d'auditions se relisent toutes les 30 secondes et au retour sur
 * l'onglet — pas de « recharger la page » pour voir le casting avancer.
 */

export const wallKeys = {
  project: (projectId: string | undefined) => ['wall-project', projectId] as const,
  roles: (projectId: string | undefined) => ['wall-roles', projectId] as const,
  candidates: (roleId: string | undefined) => ['wall-candidates', roleId] as const,
  history: (roleId: string | undefined, board?: string) => ['wall-history', roleId, board] as const,
  placements: (projectId: string | undefined, board: string) => ['wall-placements', projectId, board] as const,
  scenarios: (projectId: string | undefined) => ['wall-scenarios', projectId] as const,
}

/** Clé stable d'un mur : `live`, `mine` ou l'id du scénario. */
export function boardKey(board: WallBoard): string {
  return board.kind === 'scenario' ? board.id : board.kind
}

/** Lit `?board=` : `mine`, l'id d'un scénario, sinon Live. */
export function parseBoard(value: string | null): WallBoard {
  if (value === 'mine') return { kind: 'mine' }
  if (value && /^[0-9a-f-]{36}$/i.test(value)) return { kind: 'scenario', id: value }
  return { kind: 'live' }
}

export function useWallProject(projectId: string | undefined) {
  return useQuery({
    queryKey: wallKeys.project(projectId),
    queryFn: () => getWallProject(projectId as string),
    enabled: Boolean(projectId),
  })
}

export function useWallRoles(projectId: string | undefined) {
  const queryClient = useQueryClient()

  useEffect(() => {
    if (!projectId) return
    return subscribeToWall(projectId, () => {
      void queryClient.invalidateQueries({ queryKey: wallKeys.roles(projectId) })
      void queryClient.invalidateQueries({ queryKey: ['wall-placements', projectId] })
      void queryClient.invalidateQueries({ queryKey: ['wall-history'] })
    })
  }, [projectId, queryClient])

  return useQuery({
    queryKey: wallKeys.roles(projectId),
    queryFn: () => listWallRoles(projectId as string),
    enabled: Boolean(projectId),
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
  })
}

export function useWallCandidates(roleId: string | undefined, enabled = true) {
  return useQuery({
    queryKey: wallKeys.candidates(roleId),
    queryFn: () => listWallCandidates(roleId as string),
    enabled: Boolean(roleId) && enabled,
  })
}

export function useSelectionHistory(roleId: string | undefined, board: WallBoard, enabled = true) {
  return useQuery({
    queryKey: wallKeys.history(roleId, boardKey(board)),
    queryFn: () => listSelectionHistory(roleId as string, board),
    enabled: Boolean(roleId) && enabled,
  })
}

export function useWallPlacements(projectId: string | undefined, board: WallBoard) {
  return useQuery({
    queryKey: wallKeys.placements(projectId, boardKey(board)),
    queryFn: () => listWallPlacements(projectId as string, board),
    enabled: Boolean(projectId) && board.kind !== 'live',
    refetchInterval: 30_000,
    refetchOnWindowFocus: true,
  })
}

export function useWallScenarios(projectId: string | undefined) {
  return useQuery({
    queryKey: wallKeys.scenarios(projectId),
    queryFn: () => listWallScenarios(projectId as string),
    enabled: Boolean(projectId),
  })
}

/** L'URL signée de la vidéo d'une audition, pour l'aperçu sur le mur. */
export function useTapeVideo(selfTapeId: string | null | undefined) {
  return useQuery({
    queryKey: ['wall-tape-video', selfTapeId],
    queryFn: async () => (await signSelfTapes([selfTapeId as string]))[selfTapeId as string] ?? null,
    enabled: Boolean(selfTapeId),
    staleTime: 20 * 60_000,
  })
}

export function useWallMutations(projectId: string | undefined, board: WallBoard = { kind: 'mine' }) {
  const queryClient = useQueryClient()
  const placementsKey = wallKeys.placements(projectId, boardKey(board))

  const select = useMutation({
    mutationFn: ({
      roleId,
      applicationId,
    }: {
      roleId: string
      applicationId: string | null
      /** Ce que la carte affiche avant la confirmation du serveur. */
      actorName?: string | null
      selfTapeId?: string | null
    }) => setWallSelection(roleId, applicationId, board),
    // Le mur change tout de suite ; le serveur confirme (ou on revient en arrière).
    onMutate: async ({ roleId, applicationId, actorName, selfTapeId }) => {
      await queryClient.cancelQueries({ queryKey: placementsKey })
      const previous = queryClient.getQueryData<WallPlacementRow[]>(placementsKey)
      queryClient.setQueryData<WallPlacementRow[]>(placementsKey, (rows) => {
        const rest = (rows ?? []).filter((row) => row.role_id !== roleId)
        if (!applicationId || !projectId) return rest
        return [
          ...rest,
          {
            project_id: projectId,
            role_id: roleId,
            owner_id: board.kind === 'mine' ? 'me' : null,
            scenario_id: board.kind === 'scenario' ? board.id : null,
            application_id: applicationId,
            selected_by: null,
            selected_at: new Date().toISOString(),
            talent_id: '',
            application_status: 'under_review',
            actor_name: actorName ?? '',
            // Jamais l'image de l'ancien comédien sous le nom du nouveau.
            self_tape_id: selfTapeId ?? null,
            duration_s: null,
          },
        ]
      })
      return { previous }
    },
    onError: (_error, _input, context) => {
      if (context) queryClient.setQueryData(placementsKey, context.previous)
    },
    onSettled: (_data, _error, { roleId }) => {
      void queryClient.invalidateQueries({ queryKey: placementsKey })
      void queryClient.invalidateQueries({ queryKey: ['wall-history', roleId] })
    },
  })

  const arrange = useMutation({
    mutationFn: (order: string[] | null) => setWallOrder(projectId as string, order),
    onMutate: async (order) => {
      const key = wallKeys.project(projectId)
      await queryClient.cancelQueries({ queryKey: key })
      const previous = queryClient.getQueryData<WallProject | null>(key)
      queryClient.setQueryData<WallProject | null>(key, (project) =>
        project ? { ...project, wall_order: order && order.length > 0 ? order : null } : project,
      )
      return { previous }
    },
    onError: (_error, _order, context) => {
      if (context) queryClient.setQueryData(wallKeys.project(projectId), context.previous)
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: wallKeys.project(projectId) })
    },
  })

  const share = useMutation({
    mutationFn: (name: string) => shareWallScenario(projectId as string, name),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: wallKeys.scenarios(projectId) }),
  })

  const removeScenario = useMutation({
    mutationFn: (scenarioId: string) => deleteWallScenario(scenarioId),
    onSuccess: () => void queryClient.invalidateQueries({ queryKey: wallKeys.scenarios(projectId) }),
  })

  return { select, arrange, share, removeScenario }
}
