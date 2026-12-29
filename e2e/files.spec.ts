import { readFile } from 'node:fs/promises';
import { expect, Page, test } from '@playwright/test';
import { addEntry, createVault, masterPassword, row, unlock } from './vault';

const openBackup = (page: Page) =>
  page.getByRole('navigation').getByRole('link', { name: 'Sauvegarde' }).click();
const openVaultPage = (page: Page) =>
  page.getByRole('navigation').getByRole('link', { name: 'Coffre' }).click();

async function pick(page: Page, button: string, name: string, text: string) {
  const choosing = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: button }).click();
  await (await choosing).setFiles({ name, mimeType: 'text/plain', buffer: Buffer.from(text) });
}

async function exportVault(page: Page) {
  await openBackup(page);
  const downloading = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Exporter' }).click();
  const download = await downloading;
  expect(download.suggestedFilename()).toMatch(/^coffre-\d{4}-\d\d-\d\d\.vault\.json$/);
  return readFile(await download.path(), 'utf8');
}

test('restaure un export sur un navigateur vierge', async ({ page, browser }) => {
  await page.goto('/');
  await createVault(page);
  await addEntry(page, 'Banque Horizon', 'secret-fictif-1');
  const file = await exportVault(page);
  for (const text of ['Banque', 'secret-fictif', 'camille']) expect(file).not.toContain(text);

  const context = await browser.newContext({ permissions: ['clipboard-read', 'clipboard-write'] });
  const blank = await context.newPage();
  await blank.goto('/');
  await pick(blank, 'Restaurer un export', 'photo.json', '{"a":1}');
  await expect(blank.getByRole('alert')).toHaveText('Ce fichier n’est pas un export de Vault.');
  await pick(blank, 'Restaurer un export', 'coffre.vault.json', file);
  await blank.getByLabel('Mot de passe maître').fill('mauvais-mot-de-passe');
  await blank.getByRole('button', { name: 'Restaurer' }).click();
  await expect(blank.getByText('Mot de passe maître incorrect.')).toBeVisible();
  await blank.getByLabel('Mot de passe maître').fill(masterPassword);
  await blank.getByRole('button', { name: 'Restaurer' }).click();
  await row(blank, 'Banque Horizon').getByRole('button', { name: 'Copier' }).click();
  await expect(blank.getByText('Copié')).not.toHaveCount(0);
  expect(await blank.evaluate(() => navigator.clipboard.readText())).toBe('secret-fictif-1');
  await blank.reload();
  await unlock(blank, masterPassword);
  await expect(row(blank, 'Banque Horizon')).toBeVisible();
});

test('retrouve une entrée supprimée depuis l’export', async ({ page }) => {
  await page.goto('/');
  await createVault(page);
  await addEntry(page, 'Banque Horizon', 'secret-fictif-1');
  const file = await exportVault(page);
  await openVaultPage(page);
  await row(page, 'Banque Horizon').getByRole('button').first().click();
  await page.getByRole('button', { name: 'Supprimer' }).click();
  await addEntry(page, 'Forum vélo', 'secret-velo');
  await openBackup(page);
  await pick(page, 'Restaurer un export', 'coffre.vault.json', file);
  await page.getByLabel('Mot de passe maître au moment').fill(masterPassword);
  await page.getByRole('dialog').getByRole('button', { name: 'Restaurer' }).click();
  await expect(page.getByText('1 entrée retrouvée.')).toBeVisible();
  await openVaultPage(page);
  await expect(page.getByRole('listitem')).toHaveCount(2);
});

test('importe un CSV après un aperçu sans mot de passe', async ({ page }) => {
  const csv =
    'name,url,username,password,note\nForum vélo,https://forum.example,camille,secret-velo,\n<img src=x>,https://radio.example,,secret-radio,\nWifi,,,,\n';
  await page.goto('/');
  await createVault(page);
  await openBackup(page);
  await pick(page, 'Importer un CSV', 'export.csv', csv);
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByRole('listitem')).toHaveCount(2);
  await expect(dialog.getByText('<img src=x>')).toBeVisible();
  await expect(dialog.getByText('Lignes sans mot de passe, ignorées : 1.')).toBeVisible();
  expect(await page.content()).not.toContain('secret-');
  await dialog.getByRole('button', { name: 'Importer 2 entrées' }).click();
  await expect(page.getByText('2 entrées importées. Supprime maintenant le fichier CSV')).toBeVisible();

  await pick(page, 'Importer un CSV', 'export.csv', csv);
  await expect(dialog.getByText('Rien à importer.')).toBeVisible();
  await page.keyboard.press('Escape');
  await pick(page, 'Importer un CSV', 'photo.csv', 'date,montant\n1,2');
  await expect(dialog.getByRole('alert')).toContainText('Aucune colonne de mots de passe');
  await page.keyboard.press('Escape');
  await openVaultPage(page);
  await expect(row(page, 'Forum vélo')).toBeVisible();
});
