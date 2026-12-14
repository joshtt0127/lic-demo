import { expect, type Page } from '@playwright/test'

/** Une date à `days` jours d'ici, au format d'un champ date. */
export function dateIn(days: number): string {
  return new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10)
}

/**
 * New project, les trois étapes (User Flow Production, PF3 ; CHG‑12) :
 * The project → Roles → Review & publish. Renvoie l'id du casting.
 * `publish: false` s'arrête au récapitulatif, le projet reste Draft.
 */
export async function createProject(
  page: Page,
  input: {
    title: string
    location?: string
    role: string
    ageFrom?: string
    ageTo?: string
    visibility?: 'Open' | 'Unlisted' | 'Closed'
    teamMode?: 'Solo' | 'Team' | 'Large team'
    publish?: boolean
    /** Depuis le bouton New project de la home, plutôt que l'URL. */
    fromHome?: boolean
  },
): Promise<string | null> {
  if (input.fromHome) {
    await page.getByRole('link', { name: /New project/ }).first().click()
  } else {
    await page.goto('/studio/projects/new')
  }
  await expect(page.getByRole('heading', { name: 'New project', level: 1 })).toBeVisible()

  await page.getByLabel('Title', { exact: true }).fill(input.title)
  await page.getByLabel('Location', { exact: true }).fill(input.location ?? 'Marseille')
  await page.getByLabel('Deadline', { exact: true }).fill(dateIn(30))
  if (input.visibility && input.visibility !== 'Open') {
    await page.getByRole('radio', { name: new RegExp(input.visibility) }).click()
  }
  if (input.teamMode && input.teamMode !== 'Solo') {
    await page.getByRole('radio', { name: input.teamMode, exact: true }).click()
  }
  await page.getByRole('button', { name: 'Create and add roles' }).click()

  await expect(page.getByRole('heading', { name: '2. Roles' })).toBeVisible({ timeout: 20_000 })
  await page.getByLabel('Role name').fill(input.role)
  if (input.ageFrom) await page.getByLabel('Age from').fill(input.ageFrom)
  if (input.ageTo) await page.getByLabel('Age to').fill(input.ageTo)
  await page.locator('#role-description').fill('A lead with a past.')
  await page.locator('#role-selftape').fill('One scene from the sides, framed from the chest up.')
  await page.getByRole('button', { name: 'Add this role' }).click()
  await expect(page.getByText('Role added')).toBeVisible()

  await page.getByRole('button', { name: 'Review & publish', exact: true }).click()
  await expect(page.getByRole('heading', { name: '3. Review & publish' })).toBeVisible()
  if (input.publish === false) return null

  const publish = page.getByRole('button', { name: 'Publish', exact: true })
  await expect(publish).toBeEnabled({ timeout: 20_000 })
  await publish.click()
  await expect(page.getByRole('dialog', { name: `${input.title} is Live` })).toBeVisible({ timeout: 20_000 })
  await page.getByRole('button', { name: 'Go to project' }).click()
  await page.waitForURL('**/studio/casting/**/review')
  return page.url().match(/casting\/([^/]+)\/review/)?.[1] ?? null
}
