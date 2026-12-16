import { expect, test } from '@playwright/test'
import { createClient, type SupabaseClient } from '@supabase/supabase-js'
import { DEMO_PASSWORD, localEnv } from './env'

/**
 * Supprimer un casting, ou toute une organisation, emporte ce qui en dépend.
 * Les événements gardent leur trace sans lien (role_id et project_id à null) :
 * deux liens qui se vident dans la même suppression ne doivent pas la faire
 * échouer (c'était le cas : « events_role_id_fkey »).
 */

const env = localEnv()
const admin = createClient(env.VITE_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })

async function makeAccount(email: string, type: 'talent' | 'production', name: string) {
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password: DEMO_PASSWORD,
    email_confirm: true,
    user_metadata: { first_name: name, last_name: 'Gone' },
  })
  if (error) throw error
  await admin
    .from('profiles')
    .update({
      account_type: type,
      first_name: name,
      last_name: 'Gone',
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

async function signedIn(email: string): Promise<SupabaseClient> {
  const client = createClient(env.VITE_SUPABASE_URL, env.VITE_SUPABASE_ANON_KEY, { auth: { persistSession: false } })
  const { error } = await client.auth.signInWithPassword({ email, password: DEMO_PASSWORD })
  if (error) throw error
  return client
}

async function castingWithHistory(ownerId: string, talentId: string, stamp: number, label: string) {
  const { data: org } = await admin
    .from('organizations')
    .insert({ name: `${label} Films ${stamp}`, slug: `${label.toLowerCase()}-films-${stamp}`, created_by: ownerId, verification_status: 'verified' })
    .select('id')
    .single()
  await admin.from('organization_members').insert({ org_id: org!.id, profile_id: ownerId, role: 'owner', status: 'active' })
  const { data: project } = await admin.from('projects').insert({ org_id: org!.id, created_by: ownerId, title: `${label} ${stamp}` }).select('id').single()
  const { data: casting } = await admin
    .from('casting_calls')
    .insert({ project_id: project!.id, created_by: ownerId, title: `${label} ${stamp}`, status: 'published', published_at: new Date().toISOString() })
    .select('id')
    .single()
  const { data: role } = await admin.from('roles').insert({ casting_call_id: casting!.id, name: `Lead ${stamp}` }).select('id').single()
  const { data: application, error } = await admin
    .from('applications')
    .insert({ role_id: role!.id, talent_id: talentId, status: 'submitted', submitted_at: new Date().toISOString() })
    .select('id')
    .single()
  expect(error).toBeNull()
  // Des événements qui pointent à la fois vers le projet et vers le rôle.
  await admin.from('applications').update({ status: 'shortlisted' }).eq('id', application!.id)
  const { count } = await admin.from('events').select('id', { count: 'exact', head: true }).eq('role_id', role!.id)
  expect(count ?? 0, 'the history exists before the deletion').toBeGreaterThan(0)
  return { orgId: org!.id as string, projectId: project!.id as string, castingId: casting!.id as string, roleId: role!.id as string }
}

test('deleting a casting, then a whole organization, works and keeps the events unlinked', async () => {
  test.setTimeout(120_000)
  const stamp = Date.now()
  const ownerEmail = `e2e.del.owner.${stamp}@letitcast.dev`
  const ownerId = await makeAccount(ownerEmail, 'production', 'Dora')
  const talentId = await makeAccount(`e2e.del.talent.${stamp}@letitcast.dev`, 'talent', 'Teo')
  const first = await castingWithHistory(ownerId, talentId, stamp, 'Erase')
  const second = await castingWithHistory(ownerId, talentId, stamp + 1, 'Sweep')

  try {
    // La production supprime son casting depuis l'app (même appel que l'écran).
    const owner = await signedIn(ownerEmail)
    const deleted = await owner.from('casting_calls').delete().eq('id', first.castingId).select('id')
    expect(deleted.error?.message ?? null).toBeNull()
    expect(deleted.data ?? []).toHaveLength(1)
    const { count: left } = await admin.from('roles').select('id', { count: 'exact', head: true }).eq('id', first.roleId)
    expect(left).toBe(0)

    // Le nettoyage supprime une organisation entière.
    const sweep = await admin.from('organizations').delete().eq('id', second.orgId)
    expect(sweep.error?.message ?? null).toBeNull()
    const { count: projects } = await admin.from('projects').select('id', { count: 'exact', head: true }).eq('id', second.projectId)
    expect(projects).toBe(0)
  } finally {
    await admin.from('organizations').delete().in('id', [first.orgId, second.orgId])
    await admin.auth.admin.deleteUser(ownerId).catch(() => {})
    await admin.auth.admin.deleteUser(talentId).catch(() => {})
  }
})

test('a role with a Cast talent is filled, and opens again when the Cast is undone', async () => {
  test.setTimeout(120_000)
  const stamp = Date.now()
  const ownerId = await makeAccount(`e2e.book.owner.${stamp}@letitcast.dev`, 'production', 'Bea')
  const talentId = await makeAccount(`e2e.book.talent.${stamp}@letitcast.dev`, 'talent', 'Tom')
  const made = await castingWithHistory(ownerId, talentId, stamp, 'Booked')
  try {
    const { data: application } = await admin.from('applications').select('id').eq('role_id', made.roleId).single()
    await admin.from('applications').update({ status: 'callback' }).eq('id', application!.id)
    await admin.from('applications').update({ status: 'cast' }).eq('id', application!.id)
    const { data: filled } = await admin.from('roles').select('status').eq('id', made.roleId).single()
    expect(filled!.status).toBe('booked')

    await admin.from('applications').update({ status: 'under_review' }).eq('id', application!.id)
    const { data: open } = await admin.from('roles').select('status').eq('id', made.roleId).single()
    expect(open!.status).toBe('open')
  } finally {
    await admin.from('organizations').delete().eq('id', made.orgId)
    await admin.auth.admin.deleteUser(ownerId).catch(() => {})
    await admin.auth.admin.deleteUser(talentId).catch(() => {})
  }
})
