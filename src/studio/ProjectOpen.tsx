import { useEffect, useState } from 'react'
import { Navigate, useParams } from 'react-router-dom'
import { FullPageLoader } from '@/components/ui'
import { castingOfProject } from '@/data/repositories/teamAccess'
import { getProjectSetup } from '@/data/repositories/projectLifecycle'
import { setupUrl } from '@/features/projects/lifecycle'

/** /studio/projects/:id/open : la Casting Room d'un projet, ou son setup s'il est Draft. */
export function ProjectOpen() {
  const { projectId } = useParams()
  const [to, setTo] = useState<string | null>(null)
  useEffect(() => {
    if (!projectId) return
    void Promise.all([getProjectSetup(projectId), castingOfProject(projectId)])
      .then(([setup, castingId]) => {
        if (setup?.project.status === 'draft') setTo(setupUrl(projectId, setup.project.setup_step))
        else setTo(castingId ? `/studio/casting/${castingId}/review` : '/studio/projects')
      })
      .catch(() => setTo('/studio/projects'))
  }, [projectId])
  return to ? <Navigate to={to} replace /> : <FullPageLoader />
}
