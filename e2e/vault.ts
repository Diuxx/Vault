import { expect, Page } from '@playwright/test';

/** Mot de passe fictif, réservé aux tests. */
export const masterPassword = 'tilleul-fictif-42';

/** Crée un coffre depuis l'accueil, sans compte Google. */
export async function createVault(page: Page) {
  await page.getByRole('button', { name: 'Continuer sans compte' }).click();
  await fillNewVault(page);
}

export async function fillNewVault(page: Page) {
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

export async function addEntry(page: Page, title: string, password: string, category = 'Perso') {
  await page.getByRole('button', { name: 'Ajouter' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Nom').fill(title);
  await dialog.getByLabel('Identifiant').fill('camille.exemple');
  await dialog.getByLabel('Mot de passe', { exact: true }).fill(password);
  await dialog.getByLabel('Catégorie').selectOption(category);
  await dialog.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(dialog).toBeHidden();
}

export const row = (page: Page, title: string) => page.getByRole('listitem').filter({ hasText: title });
