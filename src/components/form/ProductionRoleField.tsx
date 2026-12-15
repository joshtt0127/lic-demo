import { SelectInput, TextField } from '@/components/ui'

/** CHG‑14 : la fonction choisie dans une liste, plus « Other » avec un champ court. */
export const PRODUCTION_ROLES = ['Casting Director', 'Producer', 'Director', 'Casting Associate', 'Assistant'] as const

/** Ce que la base garde : le libellé, ou le texte libre de « Other ». */
export function splitProductionRole(value: string | null | undefined): { choice: string; other: string } {
  const text = value?.trim() ?? ''
  if (!text) return { choice: '', other: '' }
  // « Casting director » tapé à la main est la même fonction que « Casting Director ».
  const known = (PRODUCTION_ROLES as readonly string[]).find((role) => role.toLowerCase() === text.toLowerCase())
  return known ? { choice: known, other: '' } : { choice: 'Other', other: text }
}

export function joinProductionRole(choice: string, other: string): string | null {
  if (choice === 'Other') return other.trim() || null
  return choice || null
}

export function ProductionRoleField({
  choice,
  other,
  onChange,
}: {
  choice: string
  other: string
  onChange: (next: { choice: string; other: string }) => void
}) {
  return (
    <div className="flex flex-col gap-3">
      <label className="flex flex-col gap-2">
        <span className="text-[15px] font-semibold text-ink">
          Role in production <span className="text-[13px] font-normal text-muted">Optional</span>
        </span>
        <SelectInput
          aria-label="Role in production"
          fieldSize="lg"
          value={choice}
          onChange={(event) => onChange({ choice: event.target.value, other })}
        >
          <option value="">Choose your role</option>
          {PRODUCTION_ROLES.map((role) => (
            <option key={role} value={role}>
              {role}
            </option>
          ))}
          <option value="Other">Other</option>
        </SelectInput>
      </label>
      {choice === 'Other' && (
        <TextField
          label="Your role"
          plainLabel
          fieldSize="lg"
          maxLength={40}
          placeholder="Location manager, Showrunner…"
          value={other}
          onChange={(event) => onChange({ choice, other: event.target.value })}
        />
      )}
    </div>
  )
}
