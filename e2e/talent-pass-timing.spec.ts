import { expect, test } from '@playwright/test'
import { createClient } from '@supabase/supabase-js'
import { DEMO_PASSWORD, localEnv, signInAs } from './env'

/**
 * Rules : un talent écarté pendant la Selection ne l'apprend qu'à la fin du
 * projet. Avant, toute son app le lit comme « In progress » : pas de « did not
 * select you », pas de rubrique Closed, pas de « closed your audition ».
 */
const env = localEnv()
const admin = createClient(env.VITE_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })

test('a pass stays hidden from the talent until the project ends', async ({ page }) => {
  test.setTimeout(150_000)
  const stamp = Date.now()
  const email = `e2e.pass.talent.${stamp}@letitcast.dev`
  const { data: created } = await admin.auth.admin.createUser({ email, password: DEMO_PASSWORD, email_confirm: true, user_metadata: { first_name: 'Paz', last_name: 'Later' } })
  const talentId = created.user!.id
  await admin.from('profiles').update({ account_type: 'talent', first_name: 'Paz', last_name: 'Later', adult_confirmed_at: new Date().toISOString(), onboarding_step: null, onboarding_completed_at: new Date().toISOString() }).eq('id', talentId)
  await admin.from('talent_profiles').upsert({ profile_id: talentId, playing_age_min: 25, playing_age_max: 40 }, { onConflict: 'profile_id' })
  const { data: org } = await admin.from('organizations').insert({ name: `Later Films ${stamp}`, slug: `later-films-${stamp}`, verification_status: 'verified' }).select('id').single()
  const { data: project } = await admin.from('projects').insert({ org_id: org!.id, title: `Quiet Pass ${stamp}` }).select('id').single()
  try {
    const { data: casting } = await admin.from('casting_calls').insert({ project_id: project!.id, title: `Quiet Pass ${stamp}`, status: 'published', published_at: new Date().toISOString() }).select('id').single()
    const { data: role } = await admin.from('roles').insert({ casting_call_id: casting!.id, name: `Lead ${stamp}`, published_at: new Date().toISOString() }).select('id').single()
    const { data: application } = await admin.from('applications').insert({ role_id: role!.id, talent_id: talentId, status: 'submitted', submitted_at: new Date().toISOString() }).select('id').single()
    await admin.from('applications').update({ status: 'not_selected' }).eq('id', application!.id)
    await admin.from('casting_calls').update({ status: 'closed' }).eq('id', casting!.id)
    await admin.from('projects').update({ status: 'selection' }).eq('id', project!.id)

    await signInAs(page, email, 'talent')
    await page.goto('/talent/auditions')
    const card = page.locator('article, li, div').filter({ hasText: `Quiet Pass ${stamp}` }).first()
    await expect(card).toBeVisible({ timeout: 30_000 })
    await expect(page.getByText('In progress').first()).toBeVisible()
    await expect(page.getByText('did not select you')).toHaveCount(0)
    await page.goto('/talent')
    await expect(page.getByText(`Quiet Pass ${stamp}`).first()).toBeVisible({ timeout: 30_000 })
    await expect(page.getByText('closed your audition')).toHaveCount(0)

    // Le projet se termine : maintenant il le lit.
    await admin.from('projects').update({ status: 'archived' }).eq('id', project!.id)
    await page.goto('/talent/auditions')
    await expect(page.getByText(`Quiet Pass ${stamp}`).first()).toBeVisible({ timeout: 30_000 })
    await expect(page.getByText(/did not select you|Casting cancelled|not move forward/i).first()).toBeVisible()
  } finally {
    await admin.from('organizations').delete().eq('id', org!.id)
    await admin.auth.admin.deleteUser(talentId).catch(() => {})
  }
})
