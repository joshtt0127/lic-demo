import { readFileSync } from 'node:fs'
import { expect, test, type Page } from '@playwright/test'
import { signInAs } from './env'

/**
 * The Wall — sur la démo « Clem » (`npm run db:seed:wall`).
 *
 * Le test change une sélection, la vide, puis remet le mur exactement comme le
 * seed l'a laissé : la démo reste présentable après chaque passage.
 */

/** Depuis une carte vide de My simulation : la Casting Room du rôle, le lecteur, « Place on Wall », retour au mur. */
async function placeFromQueue(page: Page, role: string, actor: string) {
  await page.getByRole('article', { name: `${role}, open role` }).getByRole('button', { name: 'Choose talent' }).click()
  await expect(page).toHaveURL(/\/review\?role=.*board=mine/)
  await expect(page.getByText(`Choosing an actor for ${role}.`)).toBeVisible()
  // « Place on Wall » lives in the player (Production Spec, S‑15), and places on My simulation.
  await page.getByRole('button', { name: `Watch ${actor}’s audition`, exact: false }).first().click()
  await page.getByRole('dialog', { name: `Watching ${actor}` }).getByRole('button', { name: /Place on Wall/ }).click()
  await expect(page.getByText(`${actor} placed on the Wall as ${role}`)).toBeVisible()
  await page.getByRole('button', { name: 'Close' }).last().click()
  await page.getByRole('button', { name: 'Back to The Wall' }).click()
  await expect(page.getByRole('heading', { name: 'The Wall', level: 1 })).toBeVisible()
}

async function openWall(page: Page, view: 'Live' | 'My simulation' = 'Live') {
  await page.goto('/studio/projects')
  await page.getByRole('link', { name: 'The Wall' }).first().waitFor()
  const card = page.locator('li', { has: page.getByText('Clem', { exact: true }) })
  await card.getByRole('link', { name: 'The Wall' }).click()
  await expect(page.getByRole('heading', { name: 'The Wall', level: 1 })).toBeVisible()
  if (view !== 'Live') {
    await page.getByRole('radio', { name: view }).click()
    await expect(page.getByRole('note').filter({ hasText: 'Simulation' })).toBeVisible()
    await expect(page.locator('article h3').first()).toBeVisible()
  }
}

const titles = (page: Page) => page.locator('article h3')
const card = (page: Page, role: string) =>
  page.locator('article[data-role-id]', { has: page.locator('h3', { hasText: new RegExp(`^${role}$`) }) })

test.describe('The Wall', () => {
  test.beforeEach(async ({ page }) => {
    await signInAs(page, 'peter@letitcast.demo', 'studio')
  })

  test('Live : une carte par rôle, seuls les Cast, et des compteurs qui mènent à la Casting Room', async ({ page }) => {
    await openWall(page)
    await expect(page.getByRole('radio', { name: 'Live' })).toHaveAttribute('aria-checked', 'true')
    await expect(titles(page)).toHaveText([
      'Clem',
      'Alizée',
      'Mademoiselle Lecoutre',
      'Julien',
      'Michel',
      'Maman Parc',
      'La Radiologue',
      'Mélusine',
    ])
    // Live: only Cast talents. Julien is cast; the simulation's choices are not here.
    await expect(page.getByText('1 of 8', { exact: true })).toBeVisible()
    await expect(page.getByText('roles cast', { exact: false }).first()).toBeVisible()
    await expect(card(page, 'Julien').getByText('Julien Faure')).toBeVisible()
    await expect(page.getByRole('article', { name: 'Maman Parc, open role' })).toBeVisible()
    await expect(page.getByRole('note').filter({ hasText: 'Simulation' })).toHaveCount(0)

    // Rôle vide : « Choose talent » et les compteurs, jamais d'image de remplacement, pas de numéro.
    const alizee = page.getByRole('article', { name: 'Alizée, open role' })
    await expect(alizee.getByRole('button', { name: 'Choose talent' })).toBeVisible()
    await expect(alizee.getByRole('button', { name: '12 auditions' })).toBeVisible()
    await expect(alizee.locator('img')).toHaveCount(0)
    await expect(page.getByRole('article', { name: 'Mélusine, open role' }).getByText('No auditions yet')).toBeVisible()

    // Catégories : celles de la production, groupes compris.
    await page.getByRole('tab', { name: /Day Player/ }).click()
    await expect(titles(page)).toHaveText(['Maman Parc', 'La Radiologue', 'Mélusine'])
    await expect(page).toHaveURL(/view=small/)
    await page.getByRole('tab', { name: /La famille Parc/ }).click()
    await expect(titles(page)).toHaveText(['Clem', 'Julien', 'Michel', 'Maman Parc'])

    // Un compteur ouvre la Casting Room filtrée sur le rôle et le statut.
    await page.getByRole('tab', { name: /All Roles/ }).click()
    await page.getByRole('article', { name: 'Mademoiselle Lecoutre, open role' }).getByRole('button', { name: '1 callback' }).click()
    await expect(page).toHaveURL(/\/review\?role=.*status=callback/)
  })

  test('My simulation : remplacer, vider, choisir dans la Casting Room, sans jamais toucher Live', async ({ page }) => {
    await openWall(page, 'My simulation')
    await expect(page.getByRole('note').filter({ hasText: 'A simulation never changes a status' })).toBeVisible()
    await expect(page.getByText('5 of 8', { exact: true })).toBeVisible()
    await expect(card(page, 'Maman Parc').getByText('Nadia Ferrand')).toBeVisible()

    // Remplacer par une alternative, par une action explicite.
    await card(page, 'Maman Parc').getByRole('button', { name: 'Selection options for Maman Parc' }).click()
    const menu = page.getByRole('dialog', { name: 'Maman Parc — selection' })
    // My simulation: no history, alternatives first.
    await expect(menu.getByRole('button', { name: 'Selection history' })).toHaveCount(0)
    await menu.getByRole('listitem').filter({ hasText: 'Sarah Lefèvre' }).getByRole('button', { name: 'Place' }).click()
    await expect(card(page, 'Maman Parc').getByText('Sarah Lefèvre')).toBeVisible()
    await expect(page.getByText('Sarah Lefèvre placed on the Wall as Maman Parc')).toBeVisible()

    // Survit au rechargement (la vue est dans l'adresse).
    await page.reload()
    await expect(page).toHaveURL(/board=mine/)
    await expect(card(page, 'Maman Parc').getByText('Sarah Lefèvre')).toBeVisible()

    // Vider la carte.
    await card(page, 'Maman Parc').getByRole('button', { name: 'Selection options for Maman Parc' }).click()
    await menu.getByRole('button', { name: 'Clear selection' }).click()
    await expect(page.getByText(/Maman Parc is open again/)).toBeVisible()
    await expect(page.getByText('4 of 8', { exact: true })).toBeVisible()

    // Choisir depuis la Casting Room remet la démo en état : Nadia Ferrand.
    await placeFromQueue(page, 'Maman Parc', 'Nadia Ferrand')
    await expect(page).toHaveURL(/board=mine/)
    await expect(card(page, 'Maman Parc').getByText('Nadia Ferrand')).toBeVisible()
    await expect(page.getByText('5 of 8', { exact: true })).toBeVisible()

    // Live n'a pas bougé : une simulation ne change jamais un statut.
    await page.getByRole('radio', { name: 'Live' }).click()
    await expect(page.getByRole('article', { name: 'Maman Parc, open role' })).toBeVisible()
    await expect(page.getByText('1 of 8', { exact: true })).toBeVisible()
  })

  test('Share as scenario : un mur nommé, partagé, avec son historique', async ({ page }) => {
    await openWall(page, 'My simulation')
    const name = `E2E pass ${Date.now()}`
    await page.getByRole('button', { name: 'Share as scenario' }).click()
    const dialog = page.getByRole('dialog', { name: 'Share as scenario' })
    await dialog.getByLabel('Scenario name').fill(name)
    await dialog.getByRole('button', { name: 'Share', exact: true }).click()
    await expect(page.getByText(`« ${name} » shared with the team`)).toBeVisible()
    await expect(page.getByRole('note').filter({ hasText: `Scenario « ${name} »` })).toBeVisible()
    await expect(page.getByText('5 of 8', { exact: true })).toBeVisible()

    // Scenarios: history and alternatives.
    await card(page, 'Michel').getByRole('button', { name: 'Selection options for Michel' }).click()
    const menu = page.getByRole('dialog', { name: 'Michel — selection' })
    await menu.getByRole('button', { name: 'Selection history' }).click()
    await expect(menu.getByText('No change recorded yet.')).toBeVisible()
    await menu.getByRole('button', { name: 'Close' }).click()

    // Nettoyage : seul l'auteur (ou un Project Admin) supprime un scénario.
    page.once('dialog', (confirm) => void confirm.accept())
    await page.getByRole('button', { name: 'Delete scenario' }).click()
    await expect(page.getByText(`« ${name} » deleted`)).toBeVisible()
    await expect(page.getByRole('radio', { name: 'Live' })).toHaveAttribute('aria-checked', 'true')
  })

  test('mode présentation, puis export', async ({ page }) => {
    await openWall(page)
    await page.getByRole('button', { name: 'Present' }).click()
    await expect(page.getByRole('button', { name: /Exit/ })).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.getByRole('button', { name: /Exit/ })).toHaveCount(0)

    await page.getByRole('button', { name: 'Export' }).click()
    const dialog = page.getByRole('dialog', { name: 'Export The Wall' })
    await expect(dialog.getByRole('img', { name: 'Preview of the export' })).toBeVisible()
    const csv = page.waitForEvent('download')
    await dialog.getByRole('button', { name: 'CSV with contacts' }).click()
    expect((await csv).suggestedFilename()).toBe('clem-the-wall-live.csv')
    await dialog.getByRole('button', { name: /Wallpaper/ }).click()
    await expect(dialog.getByText('2560 × 1440 px')).toBeVisible()
    const download = page.waitForEvent('download')
    await dialog.getByRole('button', { name: 'Download wallpaper' }).click()
    expect((await download).suggestedFilename()).toBe('clem-the-wall-2560x1440.png')

    // CHG‑13 : un vrai PDF, une carte par page.
    await page.getByRole('button', { name: 'Export' }).click()
    await dialog.getByRole('button', { name: /^PDF/ }).click()
    const pdf = page.waitForEvent('download')
    await dialog.getByRole('button', { name: 'Download PDF' }).click()
    const file = await pdf
    expect(file.suggestedFilename()).toBe('clem-the-wall.pdf')
    const bytes = readFileSync((await file.path())!)
    expect(bytes.subarray(0, 5).toString()).toBe('%PDF-')
    expect(bytes.toString('latin1')).toContain('/Type /Page ')
  })
})

test('la sélection retirée dans le test précédent est rétablie', async ({ page }) => {
  // Filet : si le test de remplacement a échoué en route, la démo est remise ici.
  await signInAs(page, 'peter@letitcast.demo', 'studio')
  await openWall(page, 'My simulation')
  const open = page.getByRole('article', { name: 'Maman Parc, open role' })
  if (await open.count()) await placeFromQueue(page, 'Maman Parc', 'Nadia Ferrand')
  if (!(await card(page, 'Maman Parc').getByText('Nadia Ferrand').count())) {
    await card(page, 'Maman Parc').getByRole('button', { name: 'Selection options for Maman Parc' }).click()
    const menu = page.getByRole('dialog', { name: 'Maman Parc — selection' })
    await menu.getByRole('listitem').filter({ hasText: 'Nadia Ferrand' }).getByRole('button', { name: 'Place' }).click()
  }
  await expect(card(page, 'Maman Parc').getByText('Nadia Ferrand')).toBeVisible()
})
