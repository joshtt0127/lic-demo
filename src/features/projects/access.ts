import { useQuery } from '@tanstack/react-query'
import { getProjectAccess } from '@/data/repositories/projectTeam'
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
