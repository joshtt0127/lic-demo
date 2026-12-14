import { Plus } from 'lucide-react'
import { Button, Checkbox, FormField, Input, SelectInput, Spinner, TextField } from '@/components/ui'
import { TextArea } from '@/components/EditModal'
import { SegmentedControl } from '@/components/form/SegmentedControl'
import { MultiSelect } from '@/components/form/MultiSelect'
import { SidesField } from '@/components/upload/SidesField'
import { useAuth } from '@/features/auth/AuthProvider'
import { useLanguagesCatalog, useSkillsCatalog } from '@/features/talent/queries'
import { languageFlag } from '@/lib/languageFlags'
import type { RoleInput } from '@/data/repositories/castings'
import { ROLE_TYPE_OPTIONS } from '@/features/projects/lifecycle'

/**
 * Le formulaire d'un rôle, partagé par New project et l'onglet Roles, et les
 * types de production. L'ancien parcours « New casting » a disparu (CHG‑12).
 */
export const PRODUCTION_TYPES = [
  'Film',
  'TV series',
  'Short film',
  'Commercial',
  'Music video',
  'Theatre',
  'Reality TV',
  'Documentary',
  'Voice over',
]

export function RoleForm({
  draft,
  onChange,
  onAdd,
  onCancel,
  busy,
  submitLabel = 'Add this role',
}: {
  draft: RoleInput
  onChange: (draft: RoleInput) => void
  onAdd: () => void
  onCancel?: () => void
  busy?: boolean
  submitLabel?: string
}) {
  const languages = useLanguagesCatalog()
  const skills = useSkillsCatalog()
  const { profile } = useAuth()

  const set = <K extends keyof RoleInput>(key: K, value: RoleInput[K]) =>
    onChange({ ...draft, [key]: value })

  return (
    <div className="flex flex-col gap-4 rounded-field bg-paper p-4">
      <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_auto]">
        <TextField
          label="Role name"
          plainLabel
          fieldSize="lg"
          placeholder="Inspectrice Chloé Marchand"
          value={draft.name}
          onChange={(event) => set('name', event.target.value)}
        />
        <FormField label="Role type" plainLabel>
          <SegmentedControl
            variant="pills"
            options={[
              ...ROLE_TYPE_OPTIONS,
              // Contestant stays readable on the roles that already have it.
              ...(draft.roleType === 'contestant' ? [{ value: 'contestant' as const, label: 'Contestant' }] : []),
            ]}
            value={draft.roleType ?? 'supporting'}
            onChange={(value) => value && set('roleType', value as RoleInput['roleType'])}
          />
        </FormField>
      </div>

      <TextField
        id="role-group"
        label="Role group"
        plainLabel
        optional
        maxLength={40}
        placeholder="The Parc family, The hospital…"
        hint="Groups appear as extra tabs on The Wall, next to Lead, Supporting and Day Player."
        value={draft.roleGroup ?? ''}
        onChange={(event) => set('roleGroup', event.target.value)}
      />

      <FormField label="Description" htmlFor="role-description" plainLabel hint="Needed to publish the role.">
        <TextArea
          id="role-description"
          rows={2}
          placeholder="Who this character is, in two lines."
          value={draft.description ?? ''}
          onChange={(event) => set('description', event.target.value)}
        />
      </FormField>

      <div className="grid gap-4 sm:grid-cols-4">
        <FormField label="Age from" htmlFor="role-age-from" plainLabel optional>
          <Input
            id="role-age-from"
            fieldSize="lg"
            type="number"
            min={0}
            max={120}
            value={draft.playingAgeMin ?? ''}
            onChange={(event) =>
              set('playingAgeMin', event.target.value ? Number(event.target.value) : null)
            }
          />
        </FormField>
        <FormField label="Age to" htmlFor="role-age-to" plainLabel optional>
          <Input
            id="role-age-to"
            fieldSize="lg"
            type="number"
            min={0}
            max={120}
            value={draft.playingAgeMax ?? ''}
            onChange={(event) =>
              set('playingAgeMax', event.target.value ? Number(event.target.value) : null)
            }
          />
        </FormField>
        <FormField label="Gender" htmlFor="role-gender" plainLabel optional>
          <SelectInput
            id="role-gender"
            fieldSize="lg"
            value={draft.genderPref ?? ''}
            onChange={(event) => set('genderPref', event.target.value || null)}
          >
            <option value="">Any</option>
            <option value="Female">Female</option>
            <option value="Male">Male</option>
            <option value="Non-binary">Non-binary</option>
          </SelectInput>
        </FormField>
        <TextField
          label="Location"
          plainLabel
          optional
          fieldSize="lg"
          value={draft.location ?? ''}
          onChange={(event) => set('location', event.target.value)}
        />
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <FormField label="Languages" htmlFor="role-languages" plainLabel optional>
          <MultiSelect
            inputId="role-languages"
            fieldSize="lg"
            options={(languages.data ?? []).map((language) => ({
              value: language.code,
              label: language.name,
              icon: languageFlag(language.code),
            }))}
            values={draft.languages ?? []}
            onChange={(values) => set('languages', values)}
            placeholder="Search a language…"
          />
        </FormField>
        <FormField label="Skills" htmlFor="role-skills" plainLabel optional>
          <MultiSelect
            inputId="role-skills"
            fieldSize="lg"
            options={(skills.data ?? []).map((skill) => ({
              value: skill.name,
              label: skill.name,
            }))}
            values={draft.skills ?? []}
            onChange={(values) => set('skills', values)}
            allowCreate
            placeholder="Search or add a skill…"
          />
        </FormField>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          id="role-talent-type"
          label="Talent type"
          plainLabel
          optional
          fieldSize="lg"
          placeholder="Actor, presenter, voice, dancer…"
          value={draft.talentType ?? ''}
          onChange={(event) => set('talentType', event.target.value)}
        />
        <FormField label="Max self-tape length" htmlFor="role-max-length" plainLabel optional>
          <SelectInput
            id="role-max-length"
            fieldSize="lg"
            value={draft.selftapeMaxSeconds ?? ''}
            onChange={(event) => set('selftapeMaxSeconds', event.target.value ? Number(event.target.value) : null)}
          >
            <option value="">No limit</option>
            <option value="30">30 seconds</option>
            <option value="60">1 minute</option>
            <option value="120">2 minutes</option>
            <option value="180">3 minutes</option>
            <option value="300">5 minutes</option>
          </SelectInput>
        </FormField>
      </div>

      <FormField
        label="Audition instructions"
        htmlFor="role-selftape"
        plainLabel
        hint="What to send: scene, framing, takes. Needed to publish the role."
      >
        <TextArea
          id="role-selftape"
          rows={2}
          placeholder="Scene 12, in French. Chest shot, natural light, one take."
          value={draft.selftapeInstructions ?? ''}
          onChange={(event) => set('selftapeInstructions', event.target.value)}
        />
      </FormField>

      <FormField label="Audition sides" plainLabel optional>
        <SidesField
          profileId={profile?.id}
          value={draft.sidesUrl ?? null}
          onChange={(url) => set('sidesUrl', url)}
          disabled={busy}
        />
      </FormField>

      {/* Tous les rôles n'en demandent pas — une silhouette, un figurant. Quand
          il en faut une, la candidature attend le fichier pour partir. */}
      <Checkbox
        id="role-tape-required"
        checked={Boolean(draft.selfTapeRequired)}
        onChange={(checked) => set('selfTapeRequired', checked)}
        label="A self-tape is required for this role"
      />

      <div className="flex items-center justify-end gap-2">
        {onCancel && (
          <Button variant="ghost" size="sm" onClick={onCancel} disabled={busy}>
            Cancel
          </Button>
        )}
        <Button
          size="sm"
          onClick={onAdd}
          disabled={busy}
          icon={busy ? <Spinner /> : <Plus className="h-4 w-4" />}
        >
          {submitLabel}
        </Button>
      </div>
    </div>
  )
}
