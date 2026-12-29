import { expect, Page } from '@playwright/test';

/** Mot de passe fictif, réservé aux tests. */
export const masterPassword = 'tilleul-fictif-42';

export async function createVault(page: Page) {
  await page.getByLabel('Mot de passe maître').fill(masterPassword);
  await page.getByLabel('Confirme-le').fill(masterPassword);
  await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Créer le coffre' }).click();
  await expect(page).toHaveURL('/coffre');
}

export async function unlock(page: Page, password: string) {
  await page.getByLabel('Mot de passe maître').fill(password);
  await page.getByRole('button', { name: 'Déverrouiller' }).click();
}
