import { expect, test } from '@playwright/test'
import { createClient } from '@supabase/supabase-js'
import { DEMO_PASSWORD, localEnv, signInAs } from './env'

/**
 * PF6 · Invite talents (CHG‑18) et Settings > Templates (S‑26), plus la
 * recherche globale qui remplace le Talent Recruiter (CHG‑11).
 */

const env = localEnv()
const admin = createClient(env.VITE_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
})

async function makeAccount(email: string, firstName: string, type: 'production' | 'talent' | null): Promise<string> {
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password: DEMO_PASSWORD,
    email_confirm: true,
    user_metadata: { first_name: firstName, last_name: 'Invite' },
  })
  if (error) throw error
  if (type) {
    await admin
      .from('profiles')
      .update({ account_type: type, first_name: firstName, last_name: 'Invite', onboarding_step: null, onboarding_completed_at: new Date().toISOString() })
      .eq('id', data.user.id)
    if (type === 'talent') await admin.from('talent_profiles').upsert({ profile_id: data.user.id }, { onConflict: 'profile_id' })
  }
  return data.user.id
}

test('a Decider invites talents to a role, by name and by email, with the team template', async ({ page }) => {
  test.setTimeout(180_000)
  const stamp = Date.now()
  const ownerEmail = `e2e.pf6.owner.${stamp}@letitcast.dev`
  const talentEmail = `e2e.pf6.talent.${stamp}@letitcast.dev`
  const newcomerEmail = `e2e.pf6.newcomer.${stamp}@letitcast.dev`
  const ownerId = await makeAccount(ownerEmail, 'Ines', 'production')
  const talentId = await makeAccount(talentEmail, `Zelda${stamp}`, 'talent')
  let newcomerId: string | null = null

  const { data: org } = await admin
    .from('organizations')
    .insert({ name: `Talent Films ${stamp}`, slug: `talent-films-${stamp}`, created_by: ownerId, verification_status: 'verified' })
    .select('id')
    .single()
  await admin.from('organization_members').insert({ org_id: org!.id, profile_id: ownerId, role: 'owner', status: 'active' })
  const { data: project } = await admin
    .from('projects')
    .insert({ org_id: org!.id, title: `Closed Door ${stamp}`, created_by: ownerId, status: 'draft' })
    .select('id')
    .single()
  const { data: casting } = await admin
    .from('casting_calls')
    .insert({ project_id: project!.id, title: `Closed Door ${stamp}`, created_by: ownerId, visibility: 'invite_only' })
    .select('id')
    .single()
  const { data: role } = await admin
    .from('roles')
    .insert({ casting_call_id: casting!.id, name: 'The Neighbour', published_at: new Date().toISOString() })
    .select('id')
    .single()
  await admin.from('casting_calls').update({ status: 'published', published_at: new Date().toISOString() }).eq('id', casting!.id)

  try {
    await signInAs(page, ownerEmail, 'studio')

    // ── Settings > Templates : l'équipe écrit son message d'invitation ──
    await page.goto('/studio/settings?tab=templates')
    const invite = page.getByLabel('Audition invitation template')
    await invite.fill('Dear {talent}, {project} needs a {role}. Send us a tape!')
    await page.getByRole('button', { name: 'Save' }).first().click()
    await expect(page.getByText('Audition invitation template saved')).toBeVisible({ timeout: 15_000 })

    // ── Recherche globale → profil du talent → « Invite to a role » ──
    await page.goto('/studio/talent')
    await page.waitForURL(/\/studio$/, { timeout: 15_000 })
    await page.getByLabel('Search talent').fill(`Zelda${stamp}`)
    await page.getByRole('option', { name: new RegExp(`Zelda${stamp}`) }).click()
    await page.waitForURL(`**/studio/talent/${talentId}`, { timeout: 20_000 })
    await page.getByRole('button', { name: 'Invite to a role' }).click()
    await page.getByLabel('Project').selectOption(project!.id)
    await expect(page.getByLabel('Message')).toHaveValue(`Dear Zelda${stamp}, Closed Door ${stamp} needs a The Neighbour. Send us a tape!`, { timeout: 15_000 })

    // Plus un talent qui n'est pas inscrit : par email.
    await page.getByLabel('Who').fill(newcomerEmail)
    await page.getByRole('button', { name: `Invite ${newcomerEmail} by email` }).click()
    await page.getByRole('button', { name: 'Send invitations' }).click()
    await expect(page.getByText('Invitation sent: 1 in their Let It Cast inbox, 1 by email')).toBeVisible({ timeout: 20_000 })

    // Inscrit : le droit de voir le casting Closed, et le message dans sa messagerie.
    const { data: access } = await admin
      .from('casting_invites')
      .select('role_id')
      .eq('casting_call_id', casting!.id)
      .eq('talent_id', talentId)
      .single()
    expect(access?.role_id).toBe(role!.id)
    const { data: inbox } = await admin
      .from('conversation_members')
      .select('conversation_id, conversations!inner(context_type, context_id, messages(body))')
      .eq('profile_id', talentId)
    const thread = (inbox ?? []) as unknown as { conversations: { context_type: string; context_id: string; messages: { body: string }[] } }[]
    expect(thread[0]?.conversations.context_id, 'the thread is tied to the role').toBe(role!.id)
    expect(thread[0]?.conversations.messages[0]?.body).toContain('needs a The Neighbour')

    // Pas inscrit : un email avec un lien vers l'inscription Talent…
    const { data: mail } = await admin.from('email_outbox').select('html').eq('to_email', newcomerEmail)
    expect(mail?.[0]?.html).toContain('/auth/sign-up?invite=')
    // …et l'invitation l'attend : elle lui revient quand il devient Talent.
    newcomerId = await makeAccount(newcomerEmail, 'Nora', null)
    await admin.from('profiles').update({ account_type: 'talent' }).eq('id', newcomerId)
    const { data: claimed } = await admin
      .from('casting_invites')
      .select('talent_id')
      .eq('casting_call_id', casting!.id)
      .eq('talent_id', newcomerId)
    expect(claimed ?? [], 'the email invitation follows the new account').toHaveLength(1)

    const { count } = await admin
      .from('events')
      .select('id', { count: 'exact', head: true })
      .eq('type', 'AUDITION_INVITE_SENT')
      .eq('project_id', project!.id)
    expect(count).toBe(2)

    // ── Depuis le casting header aussi ──
    await page.goto(`/studio/casting/${casting!.id}/review`)
    await page.getByRole('button', { name: 'Invite talents', exact: true }).click()
    await expect(page.getByLabel('Who')).toBeVisible()
    await expect(page.getByLabel('Role')).toHaveValue(role!.id)
  } finally {
    await admin.from('organizations').delete().eq('id', org!.id)
    for (const id of [ownerId, talentId, newcomerId]) {
      if (id) await admin.auth.admin.deleteUser(id).catch(() => {})
    }
  }
})
