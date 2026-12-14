import { Tag } from '@/components/ui'
import { useT } from '@/lib/i18n'
import { TALENT_STATUS_TONE, talentFacingStatus } from '@/lib/format'
import type { ApplicationStatus, CastingStatus, ProjectStatus } from '@/types/database'

/**
 * Le statut tel que le talent le lit (CHG‑6) : jamais les statuts de
 * délibération de la production, et un « Not selected » seulement quand le
 * projet est terminé (règle « Passed talent »).
 */
export function TalentStatusTag({
  status,
  castingStatus,
  projectStatus,
}: {
  status: ApplicationStatus
  castingStatus?: CastingStatus | null
  projectStatus?: ProjectStatus | null
}) {
  const t = useT()
  const facing = talentFacingStatus(status, castingStatus, projectStatus)
  return <Tag tone={TALENT_STATUS_TONE[facing]}>{t(`talentStatus.${facing}`)}</Tag>
}
