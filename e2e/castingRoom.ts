import { expect, type Page } from '@playwright/test'

/**
 * Ouvre la review complète d'un candidat depuis The Casting Room (CHG‑2 : il
 * n'y a plus d'onglet Submissions) : le lecteur, puis « Full review, notes &
 * AI read ».
 */
export async function openFullReview(page: Page, castingId: string, name: string): Promise<void> {
  await page.goto(`/studio/casting/${castingId}/review`)
  // Premier chargement d'un nouveau contexte : le serveur de dev peut être lent en fin de suite.
  await expect(page.getByRole('heading', { name: /The Casting Room/ })).toBeVisible({ timeout: 45_000 })
  // Intelligence Feed ne montre que les talents déjà connus (CHG‑21) : la date les montre tous.
  await page.getByRole('radio', { name: 'Submission Date' }).click()
  await page.getByRole('button', { name: `Watch ${name}’s audition` }).first().click({ timeout: 20_000 })
  await page.getByRole('dialog', { name: `Watching ${name}` }).getByRole('button', { name: /Full review, notes & AI read/ }).click()
}
