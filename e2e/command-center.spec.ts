import { expect, test } from '@playwright/test'
import { createClient } from '@supabase/supabase-js'
import { DEMO_PASSWORD, localEnv, signInAs } from './env'

/**
 * Le Command Center (CHG‑1, CHG‑4, CHG‑8) : « Review tapes » mène à My
 * Projects triés par tapes quand deux projets en ont, à la Casting Room quand
 * il n'y en a qu'un ; un désaccord de l'équipe s'ouvre dans le player ; les
 * aperçus des prochaines versions sont là, inertes.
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

test('Review tapes goes where the work is, and a split vote opens in the player', async ({ page }) => {
  test.setTimeout(180_000)
  const stamp = Date.now()
  const ownerEmail = `e2e.cc.owner.${stamp}@letitcast.dev`
  const ownerId = await makeAccount(ownerEmail, 'production', 'Cleo', 'Center')
  const reviewerId = await makeAccount(`e2e.cc.rev.${stamp}@letitcast.dev`, 'production', 'Remy', 'Review')
  const splitId = await makeAccount(`e2e.cc.t1.${stamp}@letitcast.dev`, 'talent', 'Dana', `Split${stamp}`)
  const otherId = await makeAccount(`e2e.cc.t2.${stamp}@letitcast.dev`, 'talent', 'Eli', `Calm${stamp}`)

  const { data: org } = await admin
    .from('organizations')
    .insert({ name: `Center Films ${stamp}`, slug: `center-films-${stamp}`, created_by: ownerId, verification_status: 'verified' })
    .select('id')
    .single()
  await admin.from('organization_members').insert([
    { org_id: org!.id, profile_id: ownerId, role: 'owner', status: 'active' },
    { org_id: org!.id, profile_id: reviewerId, role: 'member', status: 'active' },
  ])

  async function liveProject(title: string, talents: string[]) {
    const { data: project } = await admin.from('projects').insert({ org_id: org!.id, created_by: ownerId, title, team_mode: 'team' }).select('id').single()
    const { data: casting } = await admin
      .from('casting_calls')
      .insert({ project_id: project!.id, created_by: ownerId, title, status: 'published', published_at: new Date().toISOString() })
      .select('id')
      .single()
    const { data: role } = await admin
      .from('roles')
      .insert({ casting_call_id: casting!.id, name: `Lead ${stamp}`, published_at: new Date().toISOString() })
      .select('id')
      .single()
    const { data: applications, error } = await admin
      .from('applications')
      .insert(talents.map((talentId) => ({ role_id: role!.id, talent_id: talentId, status: 'submitted', submitted_at: new Date().toISOString() })))
      .select('id, talent_id')
    expect(error).toBeNull()
    return { projectId: project!.id, castingId: casting!.id, applications: applications! }
  }

  const busy = await liveProject(`Busy Week ${stamp}`, [splitId, otherId])
  const quiet = await liveProject(`Quiet Week ${stamp}`, [otherId])
  await admin.from('project_members').upsert({ project_id: busy.projectId, profile_id: reviewerId, project_role: 'reviewer' }, { onConflict: 'project_id,profile_id' })

  // Yes de l'une, No de l'autre : un désaccord.
  const split = busy.applications.find((row) => row.talent_id === splitId)!
  expect((await admin.from('candidate_reviews').insert({ application_id: split.id, reviewer_id: ownerId, vote: 'good' })).error).toBeNull()
  expect((await admin.from('candidate_reviews').insert({ application_id: split.id, reviewer_id: reviewerId, vote: 'no' })).error).toBeNull()

  try {
    await signInAs(page, ownerEmail, 'studio')
    await page.goto('/studio')

    // CHG‑1 : deux projets avec des tapes → My Projects, le plus chargé en haut.
    const review = page.getByRole('link', { name: 'Review tapes' })
    await expect(review).toHaveAttribute('href', '/studio/projects?sort=tapes', { timeout: 30_000 })
    await review.click()
    await expect(page).toHaveURL(/\/studio\/projects\?sort=tapes/)
    await expect(page.getByLabel('Sort by')).toHaveValue('tapes')

    // Les aperçus sont là, et inertes.
    await page.goto('/studio')
    await expect(page.getByRole('region', { name: 'Team Feedback (preview)' })).toBeVisible({ timeout: 30_000 })
    await expect(page.getByRole('region', { name: 'Smart Notifications (preview)' })).toBeVisible()

    // CHG‑8 : le désaccord remonte, et s'ouvre dans le player sur l'audition.
    await page.getByRole('link', { name: new RegExp(`Team disagrees on .*Split${stamp}`) }).click()
    await expect(page.getByRole('dialog', { name: new RegExp(`Watching .*Split${stamp}`) })).toBeVisible({ timeout: 30_000 })

    // En base : le feed le met en tête de Priority Review, avec sa raison.
    const { data: feed } = await admin.rpc('intelligence_feed', { p_casting: busy.castingId })
    const row = (feed as { application_id: string; band: string; queue_rank: number; reasons: { code: string }[] }[]).find(
      (entry) => entry.application_id === split.id,
    )!
    expect(row.band).toBe('priority')
    expect(row.queue_rank).toBe(1)
    expect(row.reasons.map((reason) => reason.code)).toContain('rating_conflict')

    // Un seul projet avec des tapes → sa Casting Room.
    await admin.from('projects').delete().eq('id', quiet.projectId)
    await page.goto('/studio')
    await expect(page.getByRole('link', { name: 'Review tapes' })).toHaveAttribute('href', `/studio/casting/${busy.castingId}/review`, { timeout: 30_000 })
  } finally {
    await admin.from('projects').delete().in('id', [busy.projectId, quiet.projectId])
    await admin.from('organizations').delete().eq('id', org!.id)
    for (const id of [ownerId, reviewerId, splitId, otherId]) await admin.auth.admin.deleteUser(id).catch(() => {})
  }
})
