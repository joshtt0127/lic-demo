import { expect, test } from '@playwright/test'
import { createClient } from '@supabase/supabase-js'
import { DEMO_PASSWORD, localEnv, signInAs } from './env'

/**
 * Détails de recette sans autre test : la ligne du casting header (type,
 * dates, lieu, CHG‑9), l'état vide d'Intelligence Feed qui renvoie vers
 * Discovery (CHG‑21), le Board qui montre toutes les auditions, et la
 * recherche plein écran sur téléphone, rôles compris (CHG‑11).
 */

const env = localEnv()
const admin = createClient(env.VITE_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })

async function makeAccount(email: string, type: 'talent' | 'production', first: string, last: string) {
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password: DEMO_PASSWORD,
    email_confirm: true,
    user_metadata: { first_name: first, last_name: last },
  })
  if (error) throw error
  await admin
    .from('profiles')
    .update({
      account_type: type,
      first_name: first,
      last_name: last,
      adult_confirmed_at: new Date().toISOString(),
      onboarding_step: null,
      onboarding_completed_at: new Date().toISOString(),
    })
    .eq('id', data.user.id)
  if (type === 'talent') {
    await admin.from('talent_profiles').upsert({ profile_id: data.user.id, playing_age_min: 25, playing_age_max: 40 }, { onConflict: 'profile_id' })
  }
  return data.user.id
}

test('the header line, the way to Discovery, the full Board, and search on a phone', async ({ page }) => {
  test.setTimeout(180_000)
  const stamp = Date.now()
  const ownerEmail = `e2e.rd.owner.${stamp}@letitcast.dev`
  const ownerId = await makeAccount(ownerEmail, 'production', 'Rita', 'Detail')
  const talentId = await makeAccount(`e2e.rd.t.${stamp}@letitcast.dev`, 'talent', 'Noa', `Fresh${stamp}`)

  const { data: org } = await admin
    .from('organizations')
    .insert({ name: `Detail Films ${stamp}`, slug: `detail-films-${stamp}`, created_by: ownerId, verification_status: 'verified' })
    .select('id')
    .single()
  await admin.from('organization_members').insert({ org_id: org!.id, profile_id: ownerId, role: 'owner', status: 'active' })
  const title = `Salt Road ${stamp}`
  const { data: project } = await admin
    .from('projects')
    .insert({
      org_id: org!.id,
      created_by: ownerId,
      title,
      production_type: 'Feature film',
      shooting_start: '2027-03-01',
      shooting_end: '2027-03-20',
    })
    .select('id')
    .single()

  try {
    const { data: casting } = await admin
      .from('casting_calls')
      .insert({
        project_id: project!.id,
        created_by: ownerId,
        title,
        status: 'published',
        published_at: new Date().toISOString(),
        deadline_at: '2027-02-10T23:59:00Z',
        location: 'Marseille',
      })
      .select('id')
      .single()
    const roleName = `Harbour Keeper ${stamp}`
    const { data: role } = await admin
      .from('roles')
      .insert({ casting_call_id: casting!.id, name: roleName, published_at: new Date().toISOString() })
      .select('id')
      .single()
    const { error } = await admin
      .from('applications')
      .insert({ role_id: role!.id, talent_id: talentId, status: 'submitted', submitted_at: new Date().toISOString() })
    expect(error).toBeNull()

    await signInAs(page, ownerEmail, 'studio')
    await page.goto(`/studio/casting/${casting!.id}/review`)
    await expect(page.getByRole('heading', { name: /The Casting Room/ })).toBeVisible({ timeout: 45_000 })

    // CHG‑9 : la même ligne, ici et sur l'Overview.
    const line = /Feature film · Deadline .*2027 · Shooting .*2027 – .*2027 · Marseille/
    await expect(page.getByText(line).first()).toBeVisible()
    await expect(page.getByText(/1 submission · 1 new/)).toBeVisible()

    // CHG‑21 : personne de connu, donc l'état vide mène à Discovery.
    await expect(page.getByText('No known talent yet')).toBeVisible({ timeout: 20_000 })
    await page.getByRole('button', { name: 'Open Discovery' }).click()
    await expect(page).toHaveURL(/sort=discovery/)
    await expect(page.getByText(`Noa Fresh${stamp}`).first()).toBeVisible({ timeout: 20_000 })

    // Le Board range par statut et montre tout, quel que soit le classement.
    await page.getByRole('radio', { name: 'Intelligence Feed' }).click()
    await page.getByRole('radio', { name: 'Board' }).click()
    await expect(page.getByRole('listitem', { name: /^New, / }).getByText(`Noa Fresh${stamp}`)).toBeVisible({ timeout: 20_000 })
    await page.getByRole('radio', { name: 'List' }).click()

    await page.getByRole('link', { name: 'Overview', exact: true }).click()
    await expect(page.getByText(line).first()).toBeVisible({ timeout: 20_000 })

    // CHG‑11 : sur téléphone, une icône ouvre la recherche en plein écran ; un rôle se trouve.
    await page.setViewportSize({ width: 390, height: 844 })
    await page.goto('/studio')
    await expect(page.getByRole('combobox', { name: 'Search talent' })).toBeHidden()
    await page.getByRole('button', { name: 'Search', exact: true }).click()
    const field = page.getByRole('combobox', { name: 'Search talent' })
    await expect(field).toBeVisible()
    await field.fill(`Harbour Keeper ${stamp}`)
    await page.getByRole('option', { name: new RegExp(roleName) }).click()
    await expect(page).toHaveURL(new RegExp(`/studio/casting/${casting!.id}/review\\?role=${role!.id}`))
    await expect(page.getByRole('button', { name: 'Close search' })).toHaveCount(0)
  } finally {
    await admin.from('projects').delete().eq('id', project!.id)
    await admin.from('organizations').delete().eq('id', org!.id)
    for (const id of [ownerId, talentId]) await admin.auth.admin.deleteUser(id).catch(() => {})
  }
})
