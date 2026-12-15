import { expect, test, type Page } from '@playwright/test'
import { mkdirSync } from 'node:fs'
import { createClient } from '@supabase/supabase-js'
import { DEMO_PASSWORD, localEnv, signInAs } from './env'

/**
 * Recette visuelle : les écrans du User Flow Production (S‑01 à S‑26), en
 * bureau et sur téléphone, capturés pour être relus à l'œil. Lancé à la
 * demande seulement : VISUAL=1 npx playwright test e2e/visual-recette.spec.ts
 * (captures dans test-results/visual/). Chaque écran vérifie aussi qu'aucun
 * contenu ne déborde horizontalement et qu'aucune erreur n'est affichée.
 */

test.skip(!process.env.VISUAL, 'visual pass, run on demand with VISUAL=1')

const OUT = 'test-results/visual'
const CASTING = 'bd25154c-4d7e-439a-b49e-cae9a7d17dde' // MasterChef Australia (démo Review Queue)
const PROJECT = '34ca8d03-4216-4793-aa72-a226f1a7d175'
const WALL_PROJECT = '3c2fb17f-2e3b-4048-8b59-cb72a6c7dd2d' // Clem
const TALENT = 'b1079cb3-5dce-4bae-bc2e-aedb93b17be5'

const WIDTHS = [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'phone', width: 390, height: 844 },
]

async function shoot(page: Page, id: string) {
  await page.waitForLoadState('networkidle').catch(() => {})
  await page.waitForTimeout(800)
  for (const size of WIDTHS) {
    await page.setViewportSize({ width: size.width, height: size.height })
    await page.waitForTimeout(500)
    await page.screenshot({ path: `${OUT}/${id}-${size.name}.png`, fullPage: false })
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth)
    expect.soft(overflow, `${id} (${size.name}) overflows by ${overflow}px`).toBeLessThanOrEqual(1)
    await expect.soft(page.getByText(/Something went wrong|Rendered more hooks|is not available/), `${id} shows an error`).toHaveCount(0)
  }
  await page.setViewportSize({ width: 1440, height: 900 })
}

test('every production screen, desktop and phone', async ({ page, browser }) => {
  test.setTimeout(600_000)
  mkdirSync(OUT, { recursive: true })

  // Déconnecté : S‑01, S‑02, S‑07.
  const visitor = await (await browser.newContext()).newPage()
  await visitor.goto('/auth/sign-in')
  await shoot(visitor, 'S01-sign-in')
  await visitor.goto('/auth/sign-up')
  await shoot(visitor, 'S02-sign-up')
  await visitor.goto('/invite/not-a-real-token')
  await shoot(visitor, 'S07-invitation')

  // S‑03, S‑05, S‑06 : un compte neuf, sans onboarding.
  const env = localEnv()
  const admin = createClient(env.VITE_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
  const email = `e2e.visual.${Date.now()}@letitcast.dev`
  const { data: fresh } = await admin.auth.admin.createUser({ email, password: DEMO_PASSWORD, email_confirm: true })
  try {
    const newcomer = await (await browser.newContext()).newPage()
    await newcomer.goto('/auth/sign-in')
    await newcomer.getByLabel('Email', { exact: true }).fill(email)
    await newcomer.getByLabel('Password', { exact: true }).fill(DEMO_PASSWORD)
    await newcomer.getByRole('button', { name: /Sign in/ }).click()
    await newcomer.waitForURL('**/onboarding**', { timeout: 30_000 })
    await shoot(newcomer, 'S03-account-type')
    await newcomer.getByRole('button', { name: /production/i }).first().click()
    await newcomer.waitForTimeout(1500)
    await shoot(newcomer, 'S05-onboarding-profile')
  } finally {
    await admin.auth.admin.deleteUser(fresh!.user!.id).catch(() => {})
  }

  // Connecté (Peter, propriétaire de la démo).
  await signInAs(page, 'peter@letitcast.demo', 'studio')
  const screens: [string, string][] = [
    ['S08-command-center', '/studio'],
    ['S09-my-projects', '/studio/projects'],
    ['S10-new-project', '/studio/projects/new'],
    ['S14-casting-room-list', `/studio/casting/${CASTING}/review`],
    ['S16-roles', `/studio/casting/${CASTING}?tab=roles`],
    ['S17-team-tab', `/studio/casting/${CASTING}?tab=team`],
    ['S18-overview', `/studio/casting/${CASTING}`],
    ['S18-activity', `/studio/casting/${CASTING}?tab=activity`],
    ['S19-wall-live', `/studio/projects/${WALL_PROJECT}/wall`],
    ['S19-wall-simulation', `/studio/projects/${WALL_PROJECT}/wall?board=mine`],
    ['S20-team-page', '/studio/team'],
    ['S24-talent-profile', `/studio/talent/${TALENT}`],
    ['S25-messages', '/studio/messages'],
    ['S26-settings', '/studio/settings'],
    ['S26-settings-templates', '/studio/settings?tab=templates'],
    ['X-calendar', '/studio/calendar'],
    ['X-reports', '/studio/reports'],
    ['X-notifications', '/studio/notifications'],
  ]
  for (const [id, url] of screens) {
    await page.goto(url)
    await shoot(page, id)
  }

  // S‑14 en Grid, puis S‑15 : le player par-dessus.
  await page.goto(`/studio/casting/${CASTING}/review`)
  await page.getByRole('radio', { name: 'Grid' }).click()
  await shoot(page, 'S14-casting-room-grid')
  await page.getByRole('radio', { name: 'Board' }).click()
  await shoot(page, 'S14-casting-room-board')
  // CHG‑9 : au défilement, le titre et les onglets restent en haut.
  await page.evaluate(() => window.scrollTo(0, 900))
  await page.waitForTimeout(600)
  await page.screenshot({ path: `${OUT}/S14-sticky-header-desktop.png` })
  await expect(page.getByRole('navigation', { name: 'Project' })).toBeInViewport()
  await page.setViewportSize({ width: 390, height: 844 })
  await page.evaluate(() => window.scrollTo(0, 1400))
  await page.waitForTimeout(600)
  await page.screenshot({ path: `${OUT}/S14-sticky-header-phone.png` })
  await expect(page.getByRole('navigation', { name: 'Project' })).toBeInViewport()
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.evaluate(() => window.scrollTo(0, 0))
  await page.getByRole('radio', { name: 'List' }).click()
  await page.getByRole('radio', { name: 'Submission Date' }).click()
  await page.getByRole('button', { name: /’s audition$/ }).first().click()
  await shoot(page, 'S15-player')
  await page.keyboard.press('Escape')

  // S‑23 : Invite talents (modale du header).
  await page.goto(`/studio/casting/${CASTING}/review`)
  await expect(page.getByRole('heading', { name: /The Casting Room/ })).toBeVisible({ timeout: 45_000 })
  await page.getByRole('button', { name: 'Invite talents' }).first().click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await shoot(page, 'S23-invite-talents')
  await page.keyboard.press('Escape')

  // S‑12 : un Draft de Peter, s'il en a un (sinon l'étape 1 suffit).
  const { data: draft } = await admin.from('projects').select('id').eq('status', 'draft').eq('created_by', (await admin.from('profiles').select('id').eq('email', 'peter@letitcast.demo').maybeSingle()).data?.id ?? '').limit(1)
  if (draft?.[0]) {
    for (const step of [2, 3]) {
      await page.goto(`/studio/projects/${draft[0].id}/setup?step=${step}`)
      await shoot(page, `S1${step - 1 + 0}-new-project-step${step}`)
    }
  }
  void PROJECT
})
