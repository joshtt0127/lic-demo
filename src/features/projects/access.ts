import { useQuery } from '@tanstack/react-query'
import { countComments, countTeamViews, getProjectAccess, listProjectTeam, listTeamRatings } from '@/data/repositories/projectTeam'
import { useAuth } from '@/features/auth/AuthProvider'

/** The signed-in person's access on a project (role, Project Admin, team mode, matrix). */
export function useProjectAccess(projectId: string | undefined) {
  const { profile } = useAuth()
  const profileId = profile?.id
  return useQuery({
    queryKey: ['project-access', projectId, profileId],
    queryFn: () => getProjectAccess(projectId as string, profileId as string),
    enabled: Boolean(projectId && profileId),
    staleTime: 30_000,
  })
}

/** The project team, in the order people joined. */
export function useProjectTeam(projectId: string | undefined) {
  return useQuery({
    queryKey: ['project-team', projectId],
    queryFn: () => listProjectTeam(projectId as string),
    enabled: Boolean(projectId),
    staleTime: 30_000,
  })
}

const idsKey = (ids: string[]) => [...ids].sort().join(',')

export function useTeamViews(applicationIds: string[]) {
  return useQuery({
    queryKey: ['team-views', idsKey(applicationIds)],
    queryFn: () => countTeamViews(applicationIds),
    enabled: applicationIds.length > 0,
  })
}

export function useTeamRatings(applicationIds: string[]) {
  return useQuery({
    queryKey: ['team-ratings', idsKey(applicationIds)],
    queryFn: () => listTeamRatings(applicationIds),
    enabled: applicationIds.length > 0,
  })
}

export function useCommentCounts(applicationIds: string[]) {
  return useQuery({
    queryKey: ['comment-counts', idsKey(applicationIds)],
    queryFn: () => countComments(applicationIds),
    enabled: applicationIds.length > 0,
  })
}
