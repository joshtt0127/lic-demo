import { test, type Page } from '@playwright/test'
import { writeFileSync, mkdirSync } from 'node:fs'
import { createClient } from '@supabase/supabase-js'
import { localEnv, signInAs } from './env'

/**
 * Audit de toutes les pages, avec les vrais comptes de démo : chaque route est
 * ouverte, et l'on relève les erreurs JavaScript, les appels en échec, les
 * écrans d'erreur, les « undefined » / « NaN » à l'écran et les débordements.
 * À la demande : AUDIT=1 npx playwright test e2e/audit-crawl.spec.ts
 * (BASE=https://… pour viser la production). Rapport dans test-results/audit.
 */
test.skip(!process.env.AUDIT, 'audit, run on demand with AUDIT=1')

const env = localEnv()
const admin = createClient(env.VITE_SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
  auth: { persistSession: false, autoRefreshToken: false },
})
const BASE = process.env.BASE ?? ''
const OUT = process.env.AUDIT_OUT ?? 'audit-output'
type Finding = { who: string; path: string; width: number; kind: string; detail: string }
const findings: Finding[] = []

function watch(page: Page, who: string, current: { path: string }) {
  page.on('pageerror', (error) => findings.push({ who, path: current.path, width: 0, kind: 'js-error', detail: error.message.slice(0, 300) }))
  page.on('console', (message) => {
    if (message.type() !== 'error') return
    const text = message.text()
    if (/favicon|Download the React DevTools|net::ERR_ABORTED/.test(text)) return
    findings.push({ who, path: current.path, width: 0, kind: 'console-error', detail: text.slice(0, 300) })
  })
  page.on('response', (response) => {
    const status = response.status()
    if (status < 400) return
    const url = response.url()
    if (/favicon|\/auth\/v1\/token/.test(url)) return
    findings.push({ who, path: current.path, width: 0, kind: `http-${status}`, detail: `${response.request().method()} ${url.replace(/\?.*/, (q) => q.slice(0, 160))}` })
  })
}

async function inspect(page: Page, who: string, path: string) {
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: width === 1440 ? 900 : 844 })
    await page.waitForTimeout(700)
    const report = await page.evaluate(() => {
      const text = document.body.innerText
      const bad = [...text.matchAll(/[^\n]{0,40}\b(undefined|NaN|null|\[object Object\]|Invalid Date)\b[^\n]{0,40}/g)].map((match) => match[0].trim())
      const error = /Something went wrong|Rendered more hooks|Unexpected Application Error|Failed to fetch dynamically|is not a function|Cannot read properties/.exec(text)?.[0] ?? null
      const overflow = document.documentElement.scrollWidth - window.innerWidth
      const empty = text.trim().length < 40
      // Des éléments qui sortent de l'écran à droite (hors zones qui défilent).
      const sticking: string[] = []
      if (window.innerWidth < 500) {
        for (const element of Array.from(document.querySelectorAll('button, a, h1, h2, input, select'))) {
          const box = element.getBoundingClientRect()
          if (box.width === 0 || box.right <= window.innerWidth + 2) continue
          let scroller = element.parentElement
          let inScroller = false
          while (scroller) {
            const style = getComputedStyle(scroller)
            if (/(auto|scroll|hidden)/.test(style.overflowX)) { inScroller = true; break }
            scroller = scroller.parentElement
          }
          if (!inScroller) sticking.push((element.textContent || element.getAttribute('aria-label') || element.tagName).trim().slice(0, 40))
        }
      }
      return { bad, error, overflow, empty, sticking: sticking.slice(0, 5) }
    })
    if (report.error) findings.push({ who, path, width, kind: 'error-screen', detail: report.error })
    for (const bad of report.bad) findings.push({ who, path, width, kind: 'bad-text', detail: bad })
    if (report.overflow > 1) findings.push({ who, path, width, kind: 'overflow', detail: `${report.overflow}px` })
    if (report.empty) findings.push({ who, path, width, kind: 'empty-page', detail: 'almost no text' })
    for (const out of report.sticking) findings.push({ who, path, width, kind: 'off-screen', detail: out })
    if (width === 1440) await page.screenshot({ path: `${OUT}/${who}${path.replace(/[/?=&]/g, '_')}.png` })
  }
  await page.setViewportSize({ width: 1440, height: 900 })
}

async function crawl(page: Page, who: string, paths: string[]) {
  const current = { path: '' }
  watch(page, who, current)
  for (const path of paths) {
    current.path = path
    await page.goto(BASE + path).catch((error) => findings.push({ who, path, width: 0, kind: 'nav-failed', detail: String(error).slice(0, 200) }))
    await page.waitForLoadState('networkidle', { timeout: 20_000 }).catch(() => {})
    await page.waitForTimeout(1200)
    if (new URL(page.url()).pathname.startsWith('/auth') && !path.startsWith('/auth')) {
      findings.push({ who, path, width: 0, kind: 'redirected-to-auth', detail: page.url() })
    }
    await inspect(page, who, path)
  }
}

test('audit: every Production page', async ({ page }) => {
  test.setTimeout(30 * 60_000)
  mkdirSync(OUT, { recursive: true })
  const { data: users } = await admin.auth.admin.listUsers({ perPage: 1000 })
  const peter = users.users.find((user) => user.email === 'peter@letitcast.demo')!
  const { data: orgs } = await admin.from('organization_members').select('org_id').eq('profile_id', peter.id).eq('status', 'active')
  const { data: projects } = await admin
    .from('projects')
    .select('id, casting_calls(id)')
    .in('org_id', (orgs ?? []).map((org) => org.org_id))
    .order('created_at', { ascending: false })
    .limit(10)
  const { data: talents } = await admin.from('talent_profiles').select('profile_id').limit(2)
  const paths = [
    '/studio', '/studio/projects', '/studio/projects?sort=tapes', '/studio/projects/new', '/studio/casting-calls',
    '/studio/talent', '/studio/reports', '/studio/calendar', '/studio/messages', '/studio/notifications',
    '/studio/team', '/studio/settings', '/studio/dashboard', '/studio/search', '/studio/does-not-exist',
  ]
  for (const project of projects ?? []) {
    const casting = (project.casting_calls as { id: string }[])[0]?.id
    paths.push(`/studio/projects/${project.id}/wall`, `/studio/projects/${project.id}/setup?step=1`)
    if (casting) {
      paths.push(
        `/studio/casting/${casting}`, `/studio/casting/${casting}?tab=roles`, `/studio/casting/${casting}?tab=team`,
        `/studio/casting/${casting}?tab=activity`, `/studio/casting/${casting}/review`, `/studio/casting/${casting}/console`,
      )
    }
  }
  for (const talent of talents ?? []) paths.push(`/studio/talent/${talent.profile_id}`)
  await signInAs(page, 'peter@letitcast.demo', 'studio')
  await crawl(page, 'peter', paths)
})

test('audit: every Talent page', async ({ page }) => {
  test.setTimeout(20 * 60_000)
  mkdirSync(OUT, { recursive: true })
  const { data: open } = await admin.from('casting_calls').select('id').eq('status', 'published').order('created_at').limit(4)
  const paths = ['/talent', '/talent/casting-calls', '/talent/auditions', '/talent/messages', '/talent/notifications', '/talent/profile', '/talent/nope']
  for (const casting of open ?? []) paths.push(`/talent/casting/${casting.id}`, `/casting/${casting.id}`)
  await signInAs(page, 'maya@letitcast.demo', 'talent')
  await crawl(page, 'maya', paths)
})

test('audit: public pages', async ({ page }) => {
  test.setTimeout(10 * 60_000)
  mkdirSync(OUT, { recursive: true })
  await crawl(page, 'public', ['/', '/pitch', '/app', '/auth/sign-in', '/auth/sign-up', '/auth/forgot-password', '/invite/nope', '/admin', '/nope'])
})

test.afterAll(() => {
  mkdirSync(OUT, { recursive: true })
  writeFileSync(`${OUT}/findings-${test.info().workerIndex}-${Date.now()}.json`, JSON.stringify(findings, null, 2))
})
