import { expect, test } from '@playwright/test'
import { createClient } from '@supabase/supabase-js'
import { DEMO_PASSWORD, localEnv, signInAs } from './env'

/**
 * Le player retrouve ce qu'avait l'ancien (CHG‑16) : toutes les tapes du
 * talent, sa fiche et ses liens, « Add to playlist », le menu des auditions ;
 * la List filtre par playlist et combine Rating et By (CHG‑21).
 */
test('the player shows every tape and the talent card, and auditions go in a playlist', async ({ page }) => {
  const stamp = Date.now()
  const env = localEnv()
  const admin = createClient(env.VITE_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })

  const productionEmail = `e2e.player.prod.${stamp}@letitcast.dev`
  const { data: producer } = await admin.auth.admin.createUser({
    email: productionEmail,
    password: DEMO_PASSWORD,
    email_confirm: true,
    user_metadata: { first_name: 'Pia', last_name: 'Player' },
  })
  const producerId = producer!.user.id
  await admin
    .from('profiles')
    .update({ account_type: 'production', onboarding_step: null, onboarding_completed_at: new Date().toISOString() })
    .eq('id', producerId)
  const { data: org } = await admin
    .from('organizations')
    .insert({ name: `Player Films ${stamp}`, slug: `player-films-${stamp}`, created_by: producerId, verification_status: 'verified' })
    .select('id')
    .single()
  await admin.from('organization_members').insert({ org_id: org!.id, profile_id: producerId, role: 'owner', status: 'active' })
  const { data: project } = await admin
    .from('projects')
    .insert({ org_id: org!.id, created_by: producerId, title: `Night Bus ${stamp}`, status: 'casting' })
    .select('id')
    .single()
  const { data: casting } = await admin
    .from('casting_calls')
    .insert({ project_id: project!.id, created_by: producerId, title: `Night Bus ${stamp}`, status: 'published', published_at: new Date().toISOString() })
    .select('id')
    .single()
  const { data: roles } = await admin
    .from('roles')
    .insert([
      { casting_call_id: casting!.id, name: `Driver ${stamp}`, sort_order: 0, published_at: new Date().toISOString() },
      { casting_call_id: casting!.id, name: `Rider ${stamp}`, sort_order: 1, published_at: new Date().toISOString() },
    ])
    .select('id, name')

  async function talent(first: string, last: string) {
    const { data } = await admin.auth.admin.createUser({
      email: `e2e.player.${first.toLowerCase()}.${stamp}@letitcast.dev`,
      password: DEMO_PASSWORD,
      email_confirm: true,
      user_metadata: { first_name: first, last_name: last },
    })
    const id = data!.user.id
    await admin
      .from('profiles')
      .update({
        account_type: 'talent',
        adult_confirmed_at: new Date().toISOString(),
        first_name: first,
        last_name: last,
        city: 'Lyon',
        onboarding_step: null,
        onboarding_completed_at: new Date().toISOString(),
      })
      .eq('id', id)
    return id
  }
  const nadia = await talent('Nadia', 'Reel')
  const theo = await talent('Theo', 'Plain')
  await admin.from('talent_profiles').upsert(
    { profile_id: nadia, height_cm: 172, agency_name: 'Agence Lumière', imdb_url: 'https://www.imdb.com/name/nm0000001/', reel_url: 'https://vimeo.com/1' },
    { onConflict: 'profile_id' },
  )
  await admin.from('talent_profiles').upsert({ profile_id: theo }, { onConflict: 'profile_id' })

  async function apply(talentId: string, roleId: string, daysAgo: number) {
    const { data: application } = await admin
      .from('applications')
      .insert({ role_id: roleId, talent_id: talentId, status: 'submitted', submitted_at: new Date().toISOString() })
      .select('id')
      .single()
    const path = `${talentId}/${crypto.randomUUID()}.webm`
    await admin.storage.from('selftapes').upload(path, new Blob([new Uint8Array(1024)], { type: 'video/webm' }), { contentType: 'video/webm' })
    const { data: asset } = await admin
      .from('media_assets')
      .insert({ owner_id: talentId, kind: 'selftape', bucket: 'selftapes', path, mime: 'video/webm', bytes: 1024 })
      .select('id')
      .single()
    await admin.from('self_tapes').insert({
      application_id: application!.id,
      media_asset_id: asset!.id,
      submitted_at: new Date(Date.now() - daysAgo * 86_400_000).toISOString(),
    })
    return application!.id
  }
  // Nadia : deux tapes sur ce casting, une par rôle.
  await apply(nadia, roles![0].id, 3)
  await apply(nadia, roles![1].id, 1)
  await apply(theo, roles![0].id, 2)

  try {
    await signInAs(page, productionEmail, 'studio')
    await page.goto(`/studio/casting/${casting!.id}/review?sort=date`)
    await expect(page.getByRole('heading', { name: /The Casting Room/ })).toBeVisible({ timeout: 20_000 })

    await page.getByRole('button', { name: /^Watch Nadia Reel/ }).first().click()
    const player = page.getByRole('dialog', { name: /Watching Nadia Reel/ })
    await expect(player).toBeVisible()

    // Toutes ses tapes, datées.
    const strip = player.getByRole('list', { name: 'All tapes for this casting' })
    await expect(strip.getByRole('button')).toHaveCount(2, { timeout: 20_000 })

    // La fiche : taille, agence, liens.
    const card = player.getByRole('region', { name: 'Talent' })
    await expect(card.getByText('172 cm')).toBeVisible({ timeout: 20_000 })
    await expect(card.getByText('Agence Lumière')).toBeVisible()
    await expect(card.getByRole('link', { name: 'IMDb' })).toHaveAttribute('href', 'https://www.imdb.com/name/nm0000001/')
    await expect(card.getByRole('link', { name: 'Reel', exact: true })).toBeVisible()

    // Une playlist créée depuis le player.
    await player.getByRole('button', { name: /Add to playlist/ }).click()
    await player.getByLabel('New playlist name').fill('Director picks')
    await player.getByRole('button', { name: 'Create playlist' }).click()
    await expect(player.getByRole('menuitemcheckbox', { name: /Director picks/ })).toHaveAttribute('aria-checked', 'true', { timeout: 20_000 })

    // Le menu des auditions ouvre directement n'importe laquelle.
    const jump = player.getByLabel('Go to audition')
    const theoOption = await jump.locator('option', { hasText: 'Theo Plain' }).getAttribute('value')
    await jump.selectOption(theoOption!)
    await expect(page.getByRole('dialog', { name: /Watching Theo Plain/ })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('dialog', { name: /Watching/ })).toBeHidden()

    // La List filtrée sur la playlist.
    await page.getByLabel('Filter by playlist').selectOption({ label: 'Playlist: Director picks (1)' })
    await expect(page.getByText(/match your filters: Playlist: Director picks/)).toBeVisible()
    await expect(page.getByRole('button', { name: /^Watch Theo Plain/ })).toHaveCount(0)
    await expect(page.getByRole('button', { name: /^Watch Nadia Reel/ }).first()).toBeVisible()
    await page.getByRole('button', { name: 'Clear filters' }).click()

    // Rating et By se combinent : personne n'a noté, tout le monde est « Not rated by You ».
    await page.getByLabel('Filter by rating').selectOption({ label: 'Rating: Not rated' })
    await page.getByLabel('Filter by by').selectOption({ label: 'By: You' })
    await expect(page.getByText(/match your filters: Not rated by You/)).toBeVisible()
    await expect(page.getByRole('button', { name: /^Watch Theo Plain/ })).toBeVisible()
  } finally {
    await admin.from('projects').delete().eq('id', project!.id)
    await admin.from('organizations').delete().eq('id', org!.id)
  }
})
