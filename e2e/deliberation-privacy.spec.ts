import { expect, test } from '@playwright/test'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { DEMO_PASSWORD, localEnv } from './env'

/**
 * La délibération reste dans l'équipe (Rules ; CHG‑16, CHG‑19) : le talent
 * dont on parle ne lit ni les notes et commentaires, ni les votes, ni les
 * labels, ni les playlists, ni l'attribution, ni les traces d'attention. La
 * production, elle, lit tout. Vérifié en base, avec la session du talent.
 */

const env = localEnv()
const admin = createClient(env.VITE_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })

async function signedIn(email: string): Promise<SupabaseClient> {
  const client = createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_ANON_KEY, { auth: { persistSession: false } })
  const { error } = await client.auth.signInWithPassword({ email, password: DEMO_PASSWORD })
  if (error) throw error
  return client
}

async function makeAccount(email: string, type: 'talent' | 'production', name: string) {
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password: DEMO_PASSWORD,
    email_confirm: true,
    user_metadata: { first_name: name, last_name: 'Private' },
  })
  if (error) throw error
  await admin
    .from('profiles')
    .update({
      account_type: type,
      first_name: name,
      last_name: 'Private',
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

test('a talent reads nothing of the team deliberation about them', async () => {
  test.setTimeout(120_000)
  const stamp = Date.now()
  const ownerEmail = `e2e.priv.owner.${stamp}@letitcast.dev`
  const talentEmail = `e2e.priv.talent.${stamp}@letitcast.dev`
  const ownerId = await makeAccount(ownerEmail, 'production', 'Olga')
  const talentId = await makeAccount(talentEmail, 'talent', 'Timo')

  const { data: org } = await admin
    .from('organizations')
    .insert({ name: `Quiet Films ${stamp}`, slug: `quiet-films-${stamp}`, created_by: ownerId, verification_status: 'verified' })
    .select('id')
    .single()
  await admin.from('organization_members').insert({ org_id: org!.id, profile_id: ownerId, role: 'owner', status: 'active' })
  const { data: project } = await admin
    .from('projects')
    .insert({ org_id: org!.id, created_by: ownerId, title: `Closed Doors ${stamp}` })
    .select('id')
    .single()

  try {
    const { data: casting } = await admin
      .from('casting_calls')
      .insert({ project_id: project!.id, created_by: ownerId, title: `Closed Doors ${stamp}`, status: 'published', published_at: new Date().toISOString() })
      .select('id')
      .single()
    const { data: role } = await admin.from('roles').insert({ casting_call_id: casting!.id, name: `Lead ${stamp}` }).select('id').single()
    const { data: application, error: applicationError } = await admin
      .from('applications')
      .insert({ role_id: role!.id, talent_id: talentId, status: 'submitted', submitted_at: new Date().toISOString() })
      .select('id')
      .single()
    expect(applicationError).toBeNull()
    const applicationId = application!.id

    // La délibération, écrite par la production.
    expect((await admin.from('candidate_reviews').insert({ application_id: applicationId, reviewer_id: ownerId, vote: 'no', comment: 'Not for this role' })).error).toBeNull()
    expect((await admin.from('candidate_notes').insert({ application_id: applicationId, author_id: ownerId, body: 'Too young for the part', visibility: 'team' })).error).toBeNull()
    const { data: label } = await admin.from('review_labels').insert({ org_id: org!.id, name: `Accent to check ${stamp}`, tone: 'neutral', created_by: ownerId }).select('id').single()
    expect((await admin.from('application_labels').insert({ application_id: applicationId, label_id: label!.id, added_by: ownerId })).error).toBeNull()
    const { data: playlist } = await admin.from('review_playlists').insert({ project_id: project!.id, name: 'Maybe later', created_by: ownerId }).select('id').single()
    expect((await admin.from('review_playlist_items').insert({ playlist_id: playlist!.id, application_id: applicationId, added_by: ownerId })).error).toBeNull()
    expect((await admin.from('application_assignments').insert({ application_id: applicationId, assignee_id: ownerId, assigned_by: ownerId })).error).toBeNull()

    const owner = await signedIn(ownerEmail)
    const talent = await signedIn(talentEmail)
    await owner.rpc('record_review_engagement', { p_application: applicationId, p_kind: 'AUDITION_VIEWED', p_progress: 1 }).then(() => undefined, () => undefined)

    // Le talent voit sa candidature…
    const mine = await talent.from('applications').select('id').eq('id', applicationId)
    expect(mine.data).toHaveLength(1)

    // …et rien de ce que l'équipe en dit.
    const hidden: [string, string][] = [
      ['candidate_reviews', 'application_id'],
      ['candidate_notes', 'application_id'],
      ['application_labels', 'application_id'],
      ['review_playlist_items', 'application_id'],
      ['application_assignments', 'application_id'],
    ]
    for (const [table, column] of hidden) {
      const { data, error } = await talent.from(table).select('*').eq(column, applicationId)
      expect(error?.code === undefined || error?.code === '42501', `${table}: ${error?.message}`).toBe(true)
      expect(data ?? [], `${table} must stay inside the team`).toHaveLength(0)
    }
    const playlists = await talent.from('review_playlists').select('*').eq('project_id', project!.id)
    expect(playlists.data ?? []).toHaveLength(0)
    const labels = await talent.from('review_labels').select('*').eq('org_id', org!.id)
    expect(labels.data ?? []).toHaveLength(0)
    const attention = await talent.from('events').select('type').eq('entity_id', applicationId).in('type', ['AUDITION_VIEWED', 'AUDITION_OPENED', 'AUDITION_COMPLETED'])
    expect(attention.data ?? []).toHaveLength(0)

    // La production, elle, lit tout.
    for (const [table, column] of hidden) {
      const { data } = await owner.from(table).select('*').eq(column, applicationId)
      expect(data, `${table} is readable by the team`).toHaveLength(1)
    }

    for (const client of [owner, talent]) await client.auth.signOut()
  } finally {
    await admin.from('projects').delete().eq('id', project!.id)
    await admin.from('organizations').delete().eq('id', org!.id)
    for (const id of [ownerId, talentId]) await admin.auth.admin.deleteUser(id).catch(() => {})
  }
})
