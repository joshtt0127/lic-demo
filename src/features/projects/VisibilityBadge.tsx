import { Link2, Lock } from 'lucide-react'
import { Tag } from '@/components/ui'
import { cn } from '@/lib/cn'
import { PROJECT_STATUS_LABEL, PROJECT_STATUS_TONE, type Visibility } from './lifecycle'
import type { ProjectStatus } from '@/types/database'

export function VisibilityIcon({ visibility, className }: { visibility: Visibility; className?: string }) {
  if (visibility === 'invite_only') return <Lock className={cn('h-3.5 w-3.5', className)} aria-hidden />
  if (visibility === 'private_link') return <Link2 className={cn('h-3.5 w-3.5', className)} aria-hidden />
  return null
}

/**
 * Un statut, et la visibilité à côté (CHG‑10) : Open n'affiche rien,
 * Unlisted « 🔗 Unlisted », Closed « 🔒 Closed » (le cadenas évite de lire
 * « terminé »).
 */
export function ProjectStatusBadges({
  status,
  visibility,
}: {
  status: ProjectStatus
  visibility: Visibility | null | undefined
}) {
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <Tag tone={PROJECT_STATUS_TONE[status]}>{PROJECT_STATUS_LABEL[status]}</Tag>
      {visibility && visibility !== 'public' && (
        <Tag>
          <span className="inline-flex items-center gap-1">
            <VisibilityIcon visibility={visibility} />
            {visibility === 'invite_only' ? 'Closed' : 'Unlisted'}
          </span>
        </Tag>
      )}
    </span>
  )
}
