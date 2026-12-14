import { useEffect, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Button, Card, FormError, Tag } from '@/components/ui'
import { TextArea } from '@/components/EditModal'
import { Skeleton } from '@/components/Skeleton'
import { useToast } from '@/components/Toast'
import {
  DEFAULT_TEMPLATES,
  TEMPLATE_KINDS,
  listTemplates,
  resetTemplate,
  saveTemplate,
} from '@/data/repositories/talentInvites'
import { errorMessage } from '@/lib/supabase'
import type { MessageTemplateKind } from '@/types/database'

/**
 * Settings > Templates (S‑26) : les messages automatiques envoyés aux talents
 * (invitation, callback, cast, rejet à la fin du projet, projet abandonné).
 * Modifiables par l'Owner, un Admin ou un Project Admin ; la base le vérifie.
 */
export function MessageTemplates({ orgId, profileId }: { orgId: string; profileId: string }) {
  const templates = useQuery({ queryKey: ['message-templates', orgId], queryFn: () => listTemplates(orgId) })
  if (templates.isLoading) return <Skeleton className="h-64" />
  if (templates.error) return <FormError>{errorMessage(templates.error, 'Could not load the templates')}</FormError>
  return (
    <div className="flex flex-col gap-4">
      <p className="text-[14px] text-muted">
        Placeholders: <code className="font-mono text-[13px]">{'{talent}'}</code>,{' '}
        <code className="font-mono text-[13px]">{'{project}'}</code>, <code className="font-mono text-[13px]">{'{role}'}</code>.
      </p>
      {TEMPLATE_KINDS.map(({ kind, label, when }) => (
        <TemplateCard
          key={kind}
          orgId={orgId}
          profileId={profileId}
          kind={kind}
          label={label}
          when={when}
          saved={templates.data?.[kind]?.body ?? null}
        />
      ))}
    </div>
  )
}

function TemplateCard({
  orgId,
  profileId,
  kind,
  label,
  when,
  saved,
}: {
  orgId: string
  profileId: string
  kind: MessageTemplateKind
  label: string
  when: string
  saved: string | null
}) {
  const toast = useToast()
  const queryClient = useQueryClient()
  const current = saved ?? DEFAULT_TEMPLATES[kind]
  const [body, setBody] = useState(current)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  useEffect(() => setBody(current), [current])

  async function run(action: () => Promise<void>, done: string) {
    setBusy(true)
    setError(null)
    try {
      await action()
      await queryClient.invalidateQueries({ queryKey: ['message-templates', orgId] })
      toast(done)
    } catch (runError) {
      setError(errorMessage(runError, 'Could not save the template'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-[16px] font-bold text-ink">{label}</h3>
        <Tag tone={saved ? 'link' : 'neutral'}>{saved ? 'Custom' : 'Default'}</Tag>
      </div>
      <p className="-mt-2 text-[13px] text-muted">{when}</p>
      <TextArea aria-label={`${label} template`} rows={3} value={body} onChange={(event) => setBody(event.target.value)} />
      {error && <FormError>{error}</FormError>}
      <div className="flex justify-end gap-2">
        {saved && (
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => run(() => resetTemplate(orgId, kind), `${label}: back to default`)}>
            Reset to default
          </Button>
        )}
        <Button
          size="sm"
          disabled={busy || !body.trim() || body === current}
          onClick={() => run(() => saveTemplate(orgId, kind, body.trim(), profileId), `${label} template saved`)}
        >
          Save
        </Button>
      </div>
    </Card>
  )
}
