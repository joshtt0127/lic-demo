import { expect, test } from '@playwright/test'
import { createClient } from '@supabase/supabase-js'
import { DEMO_PASSWORD, localEnv, signInAs } from './env'

/**
 * PF2 · Invite the team and manage access.
 *
 * Même organisation : ajouté tout de suite et notifié. Ailleurs : un Guest,
 * « Pending » et « Resend », qui arrive sur ce seul projet. Un compte Talent ne
 * devient pas Guest. « Leave project » prévient le Project Admin ; retirer
 * quelqu'un lui coupe l'accès sans effacer ce qu'il a fait.
 */

const env = localEnv()
const admin = createClient(env.VITE_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
})

async function makeAccount(email: string, firstName: string, type: 'production' | 'talent' = 'production'): Promise<string> {
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password: DEMO_PASSWORD,
    email_confirm: true,
    user_metadata: { first_name: firstName, last_name: 'Team' },
  })
  if (error) throw error
  await admin
    .from('profiles')
    .update({
      account_type: type,
      first_name: firstName,
      last_name: 'Team',
      onboarding_step: null,
      onboarding_completed_at: new Date().toISOString(),
    })
    .eq('id', data.user.id)
  return data.user.id
}

test('a Project Admin brings in a teammate and a Guest, and either can leave', async ({ page, browser }) => {
  test.setTimeout(180_000)
  const stamp = Date.now()
  const ownerEmail = `e2e.pf2.owner.${stamp}@letitcast.dev`
  const memberEmail = `e2e.pf2.member.${stamp}@letitcast.dev`
  const guestEmail = `e2e.pf2.guest.${stamp}@letitcast.dev`
  const talentEmail = `e2e.pf2.talent.${stamp}@letitcast.dev`

  const ownerId = await makeAccount(ownerEmail, 'Olga')
  const memberId = await makeAccount(memberEmail, 'Milo')
  const guestId = await makeAccount(guestEmail, 'Greta')
  const talentId = await makeAccount(talentEmail, 'Tess', 'talent')

  const { data: org } = await admin
    .from('organizations')
    .insert({ name: `Team Films ${stamp}`, slug: `team-films-${stamp}`, created_by: ownerId, verification_status: 'verified' })
    .select('id')
    .single()
  await admin.from('organization_members').insert([
    { org_id: org!.id, profile_id: ownerId, role: 'owner', status: 'active' },
    { org_id: org!.id, profile_id: memberId, role: 'member', status: 'active' },
  ])
  const { data: project } = await admin
    .from('projects')
    .insert({ org_id: org!.id, title: `Team Project ${stamp}`, created_by: ownerId, status: 'draft' })
    .select('id')
    .single()
  const { data: casting } = await admin
    .from('casting_calls')
    .insert({ project_id: project!.id, title: `Team Project ${stamp}`, created_by: ownerId })
    .select('id')
    .single()

  try {
    await signInAs(page, ownerEmail, 'studio')
    await page.goto(`/studio/casting/${casting!.id}?tab=team`)
    await expect(page.getByRole('heading', { name: 'Project team' })).toBeVisible({ timeout: 30_000 })

    // ── Même organisation : ajouté tout de suite, notifié ──
    await page.getByRole('button', { name: 'Invite to team' }).click()
    await page.getByLabel('Email or name').fill(memberEmail)
    await page.getByLabel('Role on this project').selectOption('reviewer')
    await page.getByRole('button', { name: 'Send invitation' }).click()
    await expect(page.getByText('Added to the project as Reviewer')).toBeVisible({ timeout: 20_000 })
    await expect(page.getByRole('listitem').filter({ hasText: 'Milo Team' })).toBeVisible()
    const { data: added } = await admin
      .from('project_members')
      .select('project_role')
      .eq('project_id', project!.id)
      .eq('profile_id', memberId)
      .single()
    expect(added?.project_role).toBe('reviewer')
    const { data: told } = await admin
      .from('notifications')
      .select('title')
      .eq('recipient_id', memberId)
      .eq('entity_id', project!.id)
    expect(told?.[0]?.title).toContain("You've been added to")

    // ── Ailleurs : un Guest, Pending, Resend ──
    await page.getByRole('button', { name: 'Invite to team' }).click()
    await page.getByLabel('Email or name').fill(guestEmail)
    await page.getByRole('button', { name: 'Send invitation' }).click()
    await expect(page.getByText(`Invitation sent to ${guestEmail}`)).toBeVisible({ timeout: 20_000 })
    await expect(page.getByText(guestEmail, { exact: true })).toBeVisible()
    await expect(page.getByText(/Viewer · Pending, valid until/)).toBeVisible()
    await page.getByRole('button', { name: 'Resend' }).click()
    await expect(page.getByText('Invitation sent again')).toBeVisible({ timeout: 10_000 })

    const { data: invite } = await admin
      .from('project_invites')
      .select('token')
      .eq('project_id', project!.id)
      .eq('email', guestEmail)
      .single()
    const { data: emails } = await admin
      .from('email_outbox')
      .select('subject')
      .eq('to_email', guestEmail)
    expect(emails ?? [], 'one email at the invite, one at Resend').toHaveLength(2)
    expect(emails?.[0]?.subject).toContain('Join Team Project')

    // ── Un compte Talent ne devient pas Guest ; rien ne le révèle à l'invitant ──
    await page.getByRole('button', { name: 'Invite to team' }).click()
    await page.getByLabel('Email or name').fill(talentEmail)
    await page.getByRole('button', { name: 'Send invitation' }).click()
    await expect(page.getByText(talentEmail, { exact: true })).toBeVisible({ timeout: 20_000 })
    const { data: talentInvite } = await admin
      .from('project_invites')
      .select('token')
      .eq('project_id', project!.id)
      .eq('email', talentEmail)
      .single()
    const talentContext = await browser.newContext()
    const talentPage = await talentContext.newPage()
    await signInAs(talentPage, talentEmail, 'talent')
    await talentPage.goto(`/invite/${talentInvite!.token}`)
    await expect(talentPage.getByText('Guest access requires a Production account')).toBeVisible({ timeout: 20_000 })
    await talentContext.close()

    // ── Le Guest ouvre son lien et arrive sur ce projet ──
    const guestContext = await browser.newContext()
    const guestPage = await guestContext.newPage()
    await signInAs(guestPage, guestEmail, 'studio')
    await guestPage.goto(`/invite/${invite!.token}`)
    await guestPage.waitForURL(`**/studio/casting/${casting!.id}/review`, { timeout: 30_000 })
    const { data: guestRow } = await admin
      .from('project_members')
      .select('project_role')
      .eq('project_id', project!.id)
      .eq('profile_id', guestId)
      .single()
    expect(guestRow?.project_role, 'Viewer by default').toBe('viewer')

    // …puis le quitte : le Project Admin est prévenu.
    guestPage.on('dialog', (dialog) => void dialog.accept())
    await guestPage.goto(`/studio/casting/${casting!.id}?tab=team`)
    await guestPage.getByRole('button', { name: 'Leave project' }).click()
    await guestPage.waitForURL('**/studio/projects', { timeout: 20_000 })
    const { data: left } = await admin
      .from('notifications')
      .select('title')
      .eq('recipient_id', ownerId)
      .ilike('title', '%left%')
    expect(left?.length, 'the Project Admin hears it').toBeGreaterThan(0)
    await guestContext.close()

    // ── Retirer un membre du projet : accès coupé ──
    page.on('dialog', (dialog) => void dialog.accept())
    await page.reload()
    await page.getByRole('button', { name: 'Remove Milo Team' }).click()
    await expect(page.getByRole('listitem').filter({ hasText: 'Milo Team' })).toHaveCount(0, { timeout: 20_000 })
    const { data: gone } = await admin
      .from('project_members')
      .select('profile_id')
      .eq('project_id', project!.id)
      .eq('profile_id', memberId)
    expect(gone ?? []).toHaveLength(0)
  } finally {
    await admin.from('organizations').delete().eq('id', org!.id)
    for (const id of [ownerId, memberId, guestId, talentId]) {
      await admin.auth.admin.deleteUser(id).catch(() => {})
    }
  }
})
