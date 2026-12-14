import { useState } from 'react'
import { useQueryClient } from '@tanstack/react-query'
import { FormError, SelectInput } from '@/components/ui'
import { useToast } from '@/components/Toast'
import { savePermissions, saveProjectSettings } from '@/data/repositories/projectLifecycle'
import { TEAM_MODE_LABEL, canEditProject, defaultPermissions, effectivePermissions, type Decision, type PermissionsMatrix } from '@/lib/access'
import { errorMessage } from '@/lib/supabase'
import type { TeamModeDb } from '@/types/database'
import { useProjectAccess } from './access'
import { useProjectSetup } from './ProjectHeader'

const DECISIONS: { key: Decision; label: string }[] = [
  { key: 'shortlisted', label: 'Shortlist' },
  { key: 'passed', label: 'Pass' },
  { key: 'callback', label: 'Callback' },
  { key: 'cast', label: 'Cast' },
]

/**
 * Le tab Team (CHG‑8) : le Team mode choisi à la création, modifiable ici, et
 * la matrice qui dit qui peut prendre chaque décision. Un Decider ou un
 * Project Admin la change ; les autres la lisent.
 */
export function TeamModePanel({ projectId }: { projectId: string }) {
  const toast = useToast()
  const queryClient = useQueryClient()
  const setup = useProjectSetup(projectId)
  const access = useProjectAccess(projectId).data
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const project = setup.data?.project
  if (!project) return null
  const mode = project.team_mode
  const matrix = effectivePermissions(mode, project.permissions)
  const mayEdit = canEditProject(access)

  const refresh = () =>
    Promise.all([
      queryClient.invalidateQueries({ queryKey: ['project-setup', projectId] }),
      queryClient.invalidateQueries({ queryKey: ['project-access', projectId] }),
    ])

  async function run(action: () => Promise<void>, success: string) {
    setError(null)
    setBusy(true)
    try {
      await action()
      await refresh()
      toast(success)
    } catch (runError) {
      setError(errorMessage(runError, 'That did not work'))
    } finally {
      setBusy(false)
    }
  }

  const toggle = (who: 'decider' | 'reviewer', decision: Decision) => {
    const next: PermissionsMatrix = { decider: { ...matrix.decider }, reviewer: { ...matrix.reviewer } }
    next[who][decision] = !next[who][decision]
    void run(() => savePermissions(projectId, next), 'Permissions updated')
  }

  return (
    <section className="flex flex-col gap-3 rounded-card border border-line bg-paper/60 p-4" aria-label="Team mode and decisions">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-[14px] font-bold text-ink">Team mode</p>
          <p className="text-[12.5px] text-muted">Solo hides team ratings and assignment. Large team gives each Reviewer a queue.</p>
        </div>
        {mayEdit ? (
          <SelectInput
            aria-label="Team mode"
            value={mode}
            disabled={busy}
            onChange={(event) => {
              const next = event.target.value as TeamModeDb
              // Changer de mode remet la matrice par défaut de ce mode.
              void run(async () => {
                await saveProjectSettings(projectId, { teamMode: next })
                await savePermissions(projectId, defaultPermissions(next))
              }, `${TEAM_MODE_LABEL[next]} mode`)
            }}
            className="w-44"
          >
            {(Object.keys(TEAM_MODE_LABEL) as TeamModeDb[]).map((value) => (
              <option key={value} value={value}>
                {TEAM_MODE_LABEL[value]}
              </option>
            ))}
          </SelectInput>
        ) : (
          <span className="text-[13.5px] font-semibold text-ink">{TEAM_MODE_LABEL[mode]}</span>
        )}
      </div>

      {mode !== 'solo' && (
        <div className="overflow-x-auto">
          <table className="w-full min-w-[420px] text-left text-[13px]">
            <caption className="pb-2 text-left text-[12.5px] text-muted">Who can take each decision</caption>
            <thead>
              <tr className="text-[11.5px] font-semibold uppercase tracking-label text-muted">
                <th className="py-1.5 pr-3 font-semibold">Decision</th>
                <th className="px-3 py-1.5 font-semibold">Decider</th>
                <th className="px-3 py-1.5 font-semibold">Reviewer</th>
              </tr>
            </thead>
            <tbody>
              {DECISIONS.map((decision) => (
                <tr key={decision.key} className="border-t border-line/70">
                  <td className="py-2 pr-3 font-semibold text-ink">{decision.label}</td>
                  {(['decider', 'reviewer'] as const).map((who) => (
                    <td key={who} className="px-3 py-2">
                      <input
                        type="checkbox"
                        className="h-4 w-4 accent-ink"
                        aria-label={`${who === 'decider' ? 'Decider' : 'Reviewer'} can ${decision.label.toLowerCase()}`}
                        checked={matrix[who][decision.key]}
                        disabled={!mayEdit || busy}
                        onChange={() => toggle(who, decision.key)}
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
          <p className="pt-1 text-[12px] text-muted">Viewers watch and comment. They never rate or decide.</p>
        </div>
      )}
      {error && <FormError>{error}</FormError>}
    </section>
  )
}
