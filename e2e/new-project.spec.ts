import { expect, test } from '@playwright/test'
import { createClient } from '@supabase/supabase-js'
import { DEMO_PASSWORD, localEnv, signInAs } from './env'
import { createProject, dateIn } from './newProject'

/**
 * New project (User Flow Production, PF3 ; CHG‑10, CHG‑12) : trois étapes,
 * Draft invisible des talents jusqu'à Publish, « Publish now » par rôle,
 * Continue setup, Duplicate, End submissions puis Reopen.
 */
test('a project stays Draft until Publish, then lives through Selection and back', async ({ page }) => {
  test.setTimeout(180_000)
  const stamp = Date.now()
  const env = localEnv()
  const admin = createClient(env.VITE_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
  const anon = createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_ANON_KEY, { auth: { persistSession: false } })

  const email = `e2e.setup.${stamp}@letitcast.dev`
  const { data: user } = await admin.auth.admin.createUser({
    email,
    password: DEMO_PASSWORD,
    email_confirm: true,
    user_metadata: { first_name: 'Sasha', last_name: 'Setup' },
  })
  const producerId = user!.user.id
  await admin
    .from('profiles')
    .update({ account_type: 'production', onboarding_step: null, onboarding_completed_at: new Date().toISOString() })
    .eq('id', producerId)
  const { data: org } = await admin
    .from('organizations')
    .insert({ name: `Setup Films ${stamp}`, slug: `setup-films-${stamp}`, created_by: producerId, verification_status: 'verified' })
    .select('id')
    .single()
  await admin.from('organization_members').insert({ org_id: org!.id, profile_id: producerId, role: 'owner', status: 'active' })

  try {
    await signInAs(page, email, 'studio')

    // ── Draft : une erreur sous son champ, puis un Draft dès qu'il a un Title.
    await page.goto('/studio/projects/new')
    await page.getByRole('button', { name: 'Create and add roles' }).click()
    await expect(page.getByText('Give your project a title')).toBeVisible()
    await expect(page.getByLabel('Title', { exact: true })).toBeFocused()

    // Un Title tapé puis abandonné : le Draft est gardé, sans cliquer (CHG‑12).
    const left = `Left Behind ${stamp}`
    await page.getByLabel('Title', { exact: true }).fill(left)
    await expect(page.getByText('Draft saved')).toBeVisible({ timeout: 20_000 })
    await expect(page).toHaveURL(/\/studio\/projects\/[0-9a-f-]+\/setup\?step=1/)
    await page.reload()
    await expect(page.getByLabel('Title', { exact: true })).toHaveValue(left, { timeout: 20_000 })
    const { data: kept } = await admin.from('projects').select('status').eq('title', left).single()
    expect(kept!.status).toBe('draft')

    await page.goto('/studio/projects/new')
    const title = `Harbour Line ${stamp}`
    await createProject(page, { title, role: 'Inès', publish: false })
    // A second role, unchecked at Review & publish: it stays Draft.
    await page.getByRole('button', { name: 'Edit roles' }).click()
    await page.getByRole('button', { name: 'Add role' }).click()
    await page.getByLabel('Role name').fill('The pilot')
    await page.locator('#role-description').fill('A day on the boat.')
    await page.locator('#role-selftape').fill('Two lines, wide shot.')
    await page.getByRole('button', { name: 'Add this role' }).click()
    await expect(page.getByText('Role added')).toBeVisible()

    // Nothing is visible to talents yet.
    const { data: project } = await admin.from('projects').select('id, status, setup_step').eq('title', title).single()
    expect(project!.status).toBe('draft')
    const { data: casting } = await admin.from('casting_calls').select('id').eq('project_id', project!.id).single()
    const { data: own } = await admin.from('roles').select('id').eq('casting_call_id', casting!.id)
    expect(own ?? []).toHaveLength(2)
    const { data: visible } = await anon.from('roles').select('id').in('id', (own ?? []).map((role) => role.id))
    expect(visible ?? []).toHaveLength(0)

    // Continue setup reprend à l'étape laissée.
    await page.goto('/studio/projects')
    const card = page.locator('li', { has: page.getByText(title, { exact: true }) })
    await expect(card.getByText('Draft', { exact: true })).toBeVisible()
    await card.getByRole('link', { name: 'Continue setup' }).click()
    // Left at Review & publish: it reopens there.
    await expect(page.getByRole('heading', { name: '3. Review & publish' })).toBeVisible()

    await page.getByRole('checkbox', { name: 'Publish now' }).nth(1).uncheck()
    const publish = page.getByRole('button', { name: 'Publish', exact: true })
    await expect(publish).toBeEnabled({ timeout: 20_000 })
    await publish.click()
    const live = page.getByRole('dialog', { name: `${title} is Live` })
    await expect(live.getByRole('button', { name: 'Copy link' })).toBeVisible()
    await live.getByRole('button', { name: 'Go to project' }).click()
    await page.waitForURL('**/studio/casting/**/review')
    await expect(page.getByText('Live', { exact: true }).first()).toBeVisible()

    const { data: roles } = await admin.from('roles').select('name, published_at').eq('casting_call_id', casting!.id)
    expect(Object.fromEntries((roles ?? []).map((role) => [role.name, Boolean(role.published_at)]))).toEqual({
      Inès: true,
      'The pilot': false,
    })

    // « Publish role » sur l'onglet Roles.
    await page.getByRole('link', { name: 'Roles', exact: true }).click()
    await page.getByRole('button', { name: 'Publish role' }).first().click()
    await expect(page.getByText('The pilot is live')).toBeVisible()

    // End submissions → Selection ; Reopen avec une nouvelle deadline → Live.
    await page.getByRole('button', { name: 'End submissions' }).click()
    await page.getByRole('dialog', { name: 'End submissions?' }).getByRole('button', { name: 'End submissions' }).click()
    await expect(page.getByText('Selection', { exact: true }).first()).toBeVisible()
    await page.getByRole('button', { name: 'Reopen submissions' }).click()
    await page.getByLabel('New deadline').fill(dateIn(20))
    await page.getByRole('button', { name: 'Reopen', exact: true }).click()
    await expect(page.getByText('Live', { exact: true }).first()).toBeVisible()

    // ── Duplicate : un nouveau Draft, sans titre ni dates, l'origine intacte.
    const before = await admin.from('projects').select('*').eq('id', project!.id).single()
    await page.goto('/studio/projects/new')
    await page.getByRole('button', { name: /Start from an existing project/ }).click()
    await page.locator('li', { hasText: title }).getByRole('button', { name: 'Duplicate' }).click()
    await page.getByLabel('New title').fill(`${title} S2`)
    await page.getByRole('dialog').getByRole('button', { name: 'Duplicate' }).click()
    await expect(page.getByText(`Duplicated from ${title}`)).toBeVisible({ timeout: 20_000 })
    await expect(page.getByLabel('Deadline', { exact: true })).toHaveValue('')

    const { data: copy } = await admin
      .from('projects')
      .select('status, duplicated_from')
      .eq('title', `${title} S2`)
      .single()
    expect(copy).toEqual({ status: 'draft', duplicated_from: project!.id })
    const after = await admin.from('projects').select('*').eq('id', project!.id).single()
    expect(after.data).toEqual(before.data)
  } finally {
    await admin.from('organizations').delete().eq('id', org!.id)
    await admin.auth.admin.deleteUser(producerId)
  }
})

test('a Closed project offers no share link, only Invite talents', async ({ page }) => {
  test.setTimeout(120_000)
  const stamp = Date.now()
  const env = localEnv()
  const admin = createClient(env.VITE_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
  const email = `e2e.closed.${stamp}@letitcast.dev`
  const { data: user } = await admin.auth.admin.createUser({ email, password: DEMO_PASSWORD, email_confirm: true })
  const producerId = user!.user.id
  await admin
    .from('profiles')
    .update({ account_type: 'production', onboarding_step: null, onboarding_completed_at: new Date().toISOString() })
    .eq('id', producerId)
  const { data: org } = await admin
    .from('organizations')
    .insert({ name: `Closed Films ${stamp}`, slug: `closed-films-${stamp}`, created_by: producerId, verification_status: 'verified' })
    .select('id')
    .single()
  await admin.from('organization_members').insert({ org_id: org!.id, profile_id: producerId, role: 'owner', status: 'active' })

  try {
    await signInAs(page, email, 'studio')
    const title = `Night Shift ${stamp}`
    await createProject(page, { title, role: 'The guard', visibility: 'Closed', publish: false })
    await page.getByRole('button', { name: 'Publish', exact: true }).click()
    const live = page.getByRole('dialog', { name: `${title} is Live` })
    await expect(live.getByRole('button', { name: 'Invite talents' })).toBeVisible({ timeout: 20_000 })
    await expect(live.getByRole('button', { name: 'Copy link' })).toHaveCount(0)
    await live.getByRole('button', { name: 'Go to project' }).click()
    await expect(page.getByText('Closed', { exact: true }).first()).toBeVisible()
    await expect(page.getByRole('button', { name: 'Copy link' })).toHaveCount(0)
  } finally {
    await admin.from('organizations').delete().eq('id', org!.id)
    await admin.auth.admin.deleteUser(producerId)
  }
})
