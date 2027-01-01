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

export const recoveryCard = (page: Page) => page.getByRole('button', { name: 'Clé de secours' });

export async function askForKey(page: Page, password: string) {
  await recoveryCard(page).click();
  await page.getByRole('dialog').getByLabel('Mot de passe maître').fill(password);
  await page.getByRole('button', { name: 'Afficher la clé' }).click();
}

export async function revealKey(page: Page) {
  await askForKey(page, masterPassword);
  return page.getByRole('status', { name: 'Clé de secours' }).innerText();
}

/** Depuis le verrou, remplace le coffre oublié par un coffre vide. */
export async function startOver(page: Page, password: string) {
  await page.getByRole('button', { name: 'Mot de passe oublié ?' }).click();
  await page.getByRole('button', { name: 'Effacer ce coffre et recommencer' }).click();
  await page.getByLabel('Mot de passe maître', { exact: true }).fill(password);
  await page.getByLabel('Confirme-le').fill(password);
  await page.getByRole('checkbox', { name: 'J’ai compris' }).check();
  await page.getByRole('checkbox', { name: 'Effacer définitivement' }).check();
  await page.getByRole('button', { name: 'Effacer et recommencer' }).click();
}

export async function recover(page: Page, key: string, password: string) {
  await page.getByRole('button', { name: 'Mot de passe oublié ?' }).click();
  await page.getByLabel('Clé de secours').fill(key);
  await page.getByLabel('Nouveau mot de passe maître').fill(password);
  await page.getByLabel('Confirme-le').fill(password);
  await page.getByRole('button', { name: 'Rouvrir le coffre' }).click();
}

/** Depuis la fiche où la clé est affichée. */
export async function replaceKey(page: Page) {
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Remplacer la clé' }).click();
  await dialog.getByLabel('Mot de passe maître').fill(masterPassword);
  await dialog.getByRole('button', { name: 'Remplacer la clé' }).click();
}
