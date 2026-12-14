import { expect, test } from '@playwright/test'
import { createClient } from '@supabase/supabase-js'
import { DEMO_PASSWORD, localEnv, signInAs } from './env'
import { createProject } from './newProject'

/**
 * The whole lifecycle of a casting, on the real database:
 *
 *   draft → published → a talent applies → shortlisted → callback → cast,
 *   role booked, submissions closed
 *
 * and, at every step, what the talent is allowed to see. The last part is the
 * one that used to be wrong: closing submissions removed the talent's read
 * access to the role, the casting and the project, so their own audition lost
 * its name (fixed in 20260918090000).
 */
test('a casting goes from draft to cast, and the talent sees the truth at each step', async ({
  browser,
}) => {
  const stamp = Date.now()
  const env = localEnv()
  const admin = createClient(env.VITE_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false },
  })

  const projectTitle = `Harbour Lights ${stamp}`
  const roleName = `Elin ${stamp}`

  // ── Production account with an organization ──
  const productionEmail = `e2e.life.prod.${stamp}@letitcast.dev`
  const { data: producer } = await admin.auth.admin.createUser({
    email: productionEmail,
    password: DEMO_PASSWORD,
    email_confirm: true,
    user_metadata: { first_name: 'Lena', last_name: 'Cycle' },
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
    .insert({ name: `Cycle Films ${stamp}`, slug: `cycle-films-${stamp}`, created_by: producerId, verification_status: 'verified' })
    .select('id')
    .single()
  await admin
    .from('organization_members')
    .insert({ org_id: org!.id, profile_id: producerId, role: 'owner', status: 'active' })

  // ── Two talents: one applies, one only watches the feed ──
  const applicants = await Promise.all(
    [
      { kind: 'applicant', first: 'Nour', last: 'Bright' },
      { kind: 'bystander', first: 'Iris', last: 'Watch' },
    ].map(async ({ kind, first, last }) => {
      const email = `e2e.life.${kind}.${stamp}@letitcast.dev`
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
          // De quoi être jugé : la base refuse une candidature sans ça.
          avatar_url: 'https://placehold.co/400',
          city: 'Paris',
          // Comme après un onboarding réel : le MVP est réservé aux majeurs.
          adult_confirmed_at: new Date().toISOString(),
          first_name: first,
          last_name: last,
          onboarding_step: null,
          onboarding_completed_at: new Date().toISOString(),
        })
        .eq('id', id)
      await admin
        .from('talent_profiles')
        .upsert({ profile_id: id, playing_age_min: 25, playing_age_max: 40, headline: 'Actress' }, { onConflict: 'profile_id' })
      return { id, email, name: `${first} ${last}` }
    }),
  )
  const [applicant, bystander] = applicants

  const productionContext = await browser.newContext()
  const production = await productionContext.newPage()
  await signInAs(production, productionEmail, 'studio')

  // ── 1. Create a casting and a role through the UI: it starts as a draft ──
  // New project, three steps; stopped at Review & publish (PF3).
  await createProject(production, { title: projectTitle, location: 'Brest', role: roleName, publish: false })

  const castingId = (await admin
    .from('casting_calls')
    .select('id, status')
    .eq('created_by', producerId)
    .single()).data!
  expect(castingId.status).toBe('draft')

  // A draft is invisible to talents.
  const talentContext = await browser.newContext()
  const talent = await talentContext.newPage()
  await signInAs(talent, applicant.email, 'talent')
  await talent.goto('/talent/casting-calls')
  await expect(talent.getByText(projectTitle)).toHaveCount(0)

  // ── 2. Publish: the role shows up and can be applied to ──
  await production.getByRole('button', { name: 'Publish', exact: true }).click()
  await production.getByRole('button', { name: 'Go to project' }).click()
  await production.waitForURL('**/studio/casting/**', { timeout: 30_000 })

  // On attend la publication **en base** avant de la chercher à l'écran : sinon
  // l'échec dit « la production ne voit pas son casting publié » alors que la
  // question est « la publication est-elle passée ? ».
  await expect
    .poll(async () => {
      const { data } = await admin
        .from('casting_calls')
        .select('status')
        .eq('id', castingId.id)
        .maybeSingle()
      return data?.status ?? null
    }, { timeout: 20_000, message: 'the casting must be published' })
    .toBe('published')

  await expect(production.getByText('Live', { exact: true }).first()).toBeVisible({ timeout: 20_000 })

  await talent.goto('/talent')
  await expect(talent.getByText(projectTitle).first()).toBeVisible({ timeout: 20_000 })
  const post = talent.locator('li', { hasText: projectTitle }).first()
  await post.getByRole('button', { name: 'Apply' }).click()
  await talent.getByPlaceholder(/anything they should know/i).fill('Local to Brest.')
  await talent.getByRole('button', { name: /Submit application/ }).click()
  await expect(post.getByText('Application sent').first()).toBeVisible({ timeout: 20_000 })

  // ── 3. Shortlist → callback → cast, on the Board of The Casting Room ──
  await production.goto(`/studio/casting/${castingId.id}/review`)
  await production.getByRole('radio', { name: 'Board' }).click()
  const moveTo = async (target: string) => {
    await production.getByRole('button', { name: `Move ${applicant.name} to…` }).click()
    await production.getByRole('menuitem', { name: target }).click()
  }
  await moveTo('Shortlisted')
  await expect
    .poll(async () => (await admin.from('applications').select('status').eq('talent_id', applicant.id).single()).data?.status, { timeout: 20_000 })
    .toBe('shortlisted')
  // The card moves column (and remounts) once the board refetches: wait for it.
  await expect(
    production.getByRole('listitem', { name: /^Shortlisted, / }).getByText(applicant.name),
  ).toBeVisible({ timeout: 20_000 })
  await moveTo('Callback')
  await production.getByRole('button', { name: /New self-tape/ }).click()
  await production.getByLabel(/What you want to see|Instructions/).first().fill('The harbour scene again.')
  await production.getByRole('button', { name: 'Send the callback' }).click()
  await expect
    .poll(async () => (await admin.from('applications').select('status').eq('talent_id', applicant.id).single()).data?.status, { timeout: 20_000 })
    .toBe('callback')
  await production.reload()
  await expect(
    production.getByRole('listitem', { name: /^Callback, / }).getByText(applicant.name),
  ).toBeVisible({ timeout: 20_000 })
  await moveTo('Cast')
  await production.getByRole('button', { name: 'Confirm: cast' }).click()

  await expect
    .poll(async () => {
      const { data } = await admin
        .from('applications')
        .select('status')
        .eq('talent_id', applicant.id)
        .single()
      return data?.status
    }, { timeout: 20_000 })
    .toBe('cast')

  // The talent sees each decision, and the notification the trigger wrote.
  await talent.goto('/talent/auditions')
  await expect(talent.getByText('Cast').first()).toBeVisible({ timeout: 20_000 })
  await talent.goto('/talent/notifications')
  await expect(talent.getByText(/Audition update/).first()).toBeVisible({ timeout: 20_000 })

  // ── 4. The production books the role and closes submissions ──
  await production.getByRole('link', { name: 'Roles', exact: true }).click()
  // Le tableau des rôles a une version carte sur téléphone : on vise le
  // contrôle réellement affiché, pas les deux.
  await production
    .getByLabel(`Status of ${roleName}`, { exact: true })
    .locator('visible=true')
    .selectOption('booked')
  await expect
    .poll(async () => {
      const { data } = await admin.from('roles').select('status').eq('name', roleName).single()
      return data?.status
    }, { timeout: 20_000 })
    .toBe('booked')

  // The last role is cast: nobody else can apply (the casting closes, below).
  const bystanderContext = await browser.newContext()
  const watcher = await bystanderContext.newPage()
  await signInAs(watcher, bystander.email, 'talent')

  // Every role is cast: the project is Completed and stops taking submissions (CHG‑10).
  await production.reload()
  await expect(production.getByText('Completed', { exact: true }).first()).toBeVisible({ timeout: 20_000 })
  await expect
    .poll(async () => {
      const { data } = await admin
        .from('casting_calls')
        .select('status')
        .eq('id', castingId.id)
        .single()
      return data?.status
    }, { timeout: 20_000 })
    .toBe('closed')

  // ── 5. Closed: gone from the feed, still fully readable by the applicant ──
  await watcher.goto('/talent')
  await expect(watcher.getByText(projectTitle)).toHaveCount(0)

  await talent.goto('/talent/auditions')
  await expect(talent.getByText(roleName).first()).toBeVisible({ timeout: 20_000 })
  await expect(talent.getByText(projectTitle).first()).toBeVisible()
  await expect(talent.getByText('Closed casting').first()).toBeVisible()

  // ── Cleanup ──
  const { data: project } = await admin
    .from('projects')
    .select('id')
    .eq('title', projectTitle)
    .single()
  if (project) await admin.from('projects').delete().eq('id', project.id)
  await admin.from('organizations').delete().eq('id', org!.id)
  for (const id of [applicant.id, bystander.id, producerId]) {
    await admin.auth.admin.deleteUser(id)
  }
})
