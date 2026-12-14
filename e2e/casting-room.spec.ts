import { expect, test } from '@playwright/test'
import { createClient } from '@supabase/supabase-js'
import { DEMO_PASSWORD, localEnv, signInAs } from './env'

/**
 * The Casting Room, Board view (Production Spec, PF4 #8–10 and PF5).
 *
 * A status only moves on the Board or in the player: « Move to… » writes it on
 * the application (the same row the talent reads), a callback is sent with
 * what it takes to honour it, a cast is confirmed, and a pass taken back
 * returns to In review, never to New.
 */
test('the Board moves a candidate, and a pass taken back returns to In review', async ({ page, browser }) => {
  const stamp = Date.now()
  const env = localEnv()
  const admin = createClient(env.VITE_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false },
  })

  const productionEmail = `e2e.console.prod.${stamp}@letitcast.dev`
  const { data: producer } = await admin.auth.admin.createUser({
    email: productionEmail,
    password: DEMO_PASSWORD,
    email_confirm: true,
    user_metadata: { first_name: 'Cora', last_name: 'Board' },
  })
  const producerId = producer!.user.id
  await admin
    .from('profiles')
    .update({
      account_type: 'production',
      onboarding_step: null,
      onboarding_completed_at: new Date().toISOString(),
    })
    .eq('id', producerId)

  const { data: org } = await admin
    .from('organizations')
    .insert({ name: `Board Films ${stamp}`, slug: `board-films-${stamp}`, created_by: producerId, verification_status: 'verified' })
    .select('id')
    .single()
  await admin
    .from('organization_members')
    .insert({ org_id: org!.id, profile_id: producerId, role: 'owner', status: 'active' })

  const { data: project } = await admin
    .from('projects')
    .insert({ org_id: org!.id, created_by: producerId, title: `Low Tide ${stamp}` })
    .select('id')
    .single()
  const { data: casting } = await admin
    .from('casting_calls')
    .insert({
      project_id: project!.id,
      created_by: producerId,
      title: `Low Tide ${stamp} — open call`,
      status: 'published',
      published_at: new Date().toISOString(),
    })
    .select('id')
    .single()
  const roleNames = [`Ana ${stamp}`, `Tom ${stamp}`]
  const { data: roles } = await admin
    .from('roles')
    .insert(roleNames.map((name, index) => ({
      casting_call_id: casting!.id,
      name,
      sort_order: index,
    })))
    .select('id, name')

  // Two candidates on the first role.
  const applicants = await Promise.all(
    [
      { first: 'Lina', last: 'Wave' },
      { first: 'Omar', last: 'Shore' },
    ].map(async ({ first, last }) => {
      const email = `e2e.console.${first.toLowerCase()}.${stamp}@letitcast.dev`
      const { data } = await admin.auth.admin.createUser({
        email,
        password: DEMO_PASSWORD,
        email_confirm: true,
        user_metadata: { first_name: first, last_name: last },
      })
      const id = data!.user.id
      await admin
        .from('profiles')
        .update({
          account_type: 'talent',
          // Comme après un onboarding réel : le MVP est réservé aux majeurs.
          adult_confirmed_at: new Date().toISOString(),
          first_name: first,
          last_name: last,
          onboarding_step: null,
          onboarding_completed_at: new Date().toISOString(),
        })
        .eq('id', id)
      await admin.from('talent_profiles').upsert({ profile_id: id }, { onConflict: 'profile_id' })
      const { data: application } = await admin
        .from('applications')
        .insert({
          role_id: roles![0].id,
          talent_id: id,
          status: 'submitted',
          submitted_at: new Date().toISOString(),
        })
        .select('id')
        .single()
      return { id, name: `${first} ${last}`, applicationId: application!.id }
    }),
  )
  const [lina, omar] = applicants

  await signInAs(page, productionEmail, 'studio')

  // The old console address opens The Casting Room.
  await page.goto(`/studio/casting/${casting!.id}/console`)
  await expect(page).toHaveURL(new RegExp(`/studio/casting/${casting!.id}/review`))
  await expect(page.getByRole('heading', { name: /The Casting Room/ })).toBeVisible({ timeout: 20_000 })
  await page.getByRole('radio', { name: 'Board' }).click()

  const column = (label: string) => page.getByRole('listitem', { name: new RegExp(`^${label}, `) })
  await expect(column('New').getByText(lina.name)).toBeVisible({ timeout: 20_000 })
  await expect(column('New').getByText(omar.name)).toBeVisible()

  const statusOf = async (applicationId: string) => {
    const { data } = await admin.from('applications').select('status').eq('id', applicationId).single()
    return data?.status
  }
  const moveTo = async (name: string, target: string) => {
    await page.getByRole('button', { name: `Move ${name} to…` }).click()
    await page.getByRole('menuitem', { name: target }).click()
  }

  // ── New → Shortlisted ──
  await moveTo(lina.name, 'Shortlisted')
  await expect.poll(() => statusOf(lina.applicationId), { timeout: 20_000 }).toBe('shortlisted')
  await expect(column('Shortlisted').getByText(lina.name)).toBeVisible({ timeout: 20_000 })

  // ── Shortlisted → Callback: a request with what it takes ──
  await moveTo(lina.name, 'Callback')
  await page.getByRole('button', { name: /New self-tape/ }).click()
  await page.getByLabel(/What you want to see|Instructions/).first().fill('The kitchen scene, slower.')
  await page.getByRole('button', { name: 'Send the callback' }).click()
  await expect.poll(() => statusOf(lina.applicationId), { timeout: 20_000 }).toBe('callback')

  // ── Callback → Cast, confirmed ──
  await page.reload()
  await moveTo(lina.name, 'Cast')
  await page.getByRole('button', { name: 'Confirm: cast' }).click()
  await expect.poll(() => statusOf(lina.applicationId), { timeout: 20_000 }).toBe('cast')

  // ── Pass, then take it back: In review, never New ──
  await moveTo(omar.name, 'Passed')
  await expect.poll(() => statusOf(omar.applicationId), { timeout: 20_000 }).toBe('not_selected')
  await column('Passed').getByRole('button', { name: 'Open' }).click()
  await column('Passed').getByRole('button', { name: 'Take back' }).click()
  await expect.poll(() => statusOf(omar.applicationId), { timeout: 20_000 }).toBe('under_review')

  // ── The talent sees the decision on their own audition ──
  // Their own browser: the production is signed in on this one.
  const talentContext = await browser.newContext()
  const talentPage = await talentContext.newPage()
  await signInAs(talentPage, `e2e.console.lina.${stamp}@letitcast.dev`, 'talent')
  await talentPage.goto('/talent/auditions')
  await expect(talentPage.getByText('Cast').first()).toBeVisible({ timeout: 20_000 })

  // ── Cleanup ──
  await admin.from('projects').delete().eq('id', project!.id)
  await admin.from('organizations').delete().eq('id', org!.id)
  for (const id of [lina.id, omar.id, producerId]) await admin.auth.admin.deleteUser(id)
})
