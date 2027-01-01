import { expect, Page, test } from '@playwright/test';
import {
  addEntry,
  askForKey,
  createVault,
  masterPassword,
  recover,
  recoveryCard as card,
  replaceKey,
  revealKey,
  row,
  startOver,
  unlock,
} from './vault';

const next = 'sapin-fictif-1234';
const reminder = (page: Page) => page.getByText('Tu n’as pas encore noté ta clé de secours.');

test('montre la clé après le mot de passe maître, et rappelle de la noter', async ({ page }) => {
  await page.goto('/');
  await createVault(page);
  await expect(reminder(page)).toBeVisible();
  await expect(card(page)).toContainText('Écris cette clé quelque part !');

  await askForKey(page, 'mauvais-mot-de-passe');
  await expect(page.getByRole('dialog').getByRole('alert')).toHaveText('Mot de passe maître incorrect.');
  await expect(page.getByRole('status', { name: 'Clé de secours' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Supprimer' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Annuler' }).click();

  expect(await revealKey(page)).toMatch(/^([0-9A-Z]{4}-){6}[0-9A-Z]{4}$/);
  await page.getByRole('checkbox', { name: 'Je l’ai notée' }).check();
  await expect(page.getByText('Clé notée.')).toBeVisible();
  await page.getByRole('button', { name: 'Fermer', exact: true }).click();
  await expect(reminder(page)).toHaveCount(0);

  await page.reload();
  await unlock(page, masterPassword);
  await expect(card(page)).toContainText('Notée hors de Vault');
  await expect(reminder(page)).toHaveCount(0);
});

test('rouvre le coffre après un oubli, avec un nouveau mot de passe', async ({ page }) => {
  await page.goto('/');
  await createVault(page);
  await addEntry(page, 'Banque Horizon', 'secret-fictif');
  const key = await revealKey(page);

  await page.reload();
  await recover(page, 'AAAA-AAAA', next);
  await expect(page.getByRole('alert').first()).toContainText('Clé de secours incorrecte');
  await page.getByLabel('Clé de secours').fill(key.toLowerCase().replaceAll('-', ' '));
  await page.getByRole('button', { name: 'Rouvrir le coffre' }).click();
  await expect(row(page, 'Banque Horizon')).toBeVisible();

  await page.reload();
  await unlock(page, next);
  await expect(row(page, 'Banque Horizon')).toBeVisible();
});

test('remplace une clé compromise', async ({ page }) => {
  await page.goto('/');
  await createVault(page);
  await addEntry(page, 'Banque Horizon', 'secret-fictif');
  const old = await revealKey(page);
  await page.getByRole('checkbox', { name: 'Je l’ai notée' }).check();
  await expect(page.getByText('Clé notée.')).toBeVisible();
  await replaceKey(page);
  await expect(page.getByText('Clé remplacée. Jette l’ancienne')).toBeVisible();
  const key = await page.getByRole('status', { name: 'Clé de secours' }).innerText();
  expect(key).not.toBe(old);
  await page.getByRole('dialog').getByRole('button', { name: 'Fermer', exact: true }).click();
  await expect(reminder(page)).toBeVisible();

  await page.reload();
  await recover(page, old, next);
  await expect(page.getByRole('alert').first()).toContainText('Clé de secours incorrecte');
  await page.getByLabel('Clé de secours').fill(key);
  await page.getByRole('button', { name: 'Rouvrir le coffre' }).click();
  await expect(row(page, 'Banque Horizon')).toBeVisible();
});

test('efface un coffre oublié et repart d’un coffre vide', async ({ page }) => {
  await page.goto('/');
  await createVault(page);
  await addEntry(page, 'Banque Horizon', 'secret-fictif');
  await page.reload();

  // Sans la case d'effacement, rien ne part.
  await page.getByRole('button', { name: 'Mot de passe oublié ?' }).click();
  await page.getByRole('button', { name: 'Effacer ce coffre et recommencer' }).click();
  await page.getByLabel('Mot de passe maître', { exact: true }).fill(next);
  await page.getByLabel('Confirme-le').fill(next);
  await page.getByRole('checkbox', { name: 'J’ai compris' }).check();
  await page.getByRole('button', { name: 'Effacer et recommencer' }).click();
  await expect(page).toHaveURL('/verrou');
  await page.reload();
  await unlock(page, masterPassword);
  await expect(row(page, 'Banque Horizon')).toBeVisible();

  await page.reload();
  await startOver(page, next);
  await expect(page).toHaveURL('/coffre');
  await expect(row(page, 'Banque Horizon')).toHaveCount(0);
  await page.reload();
  await unlock(page, masterPassword);
  await expect(page.getByRole('alert').first()).toHaveText('Mot de passe maître incorrect.');
  await unlock(page, next);
  await expect(page).toHaveURL('/coffre');
});

test('ajoute une clé à un coffre d’avant la clé de secours', async ({ page }) => {
  await page.goto('/');
  const choosing = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Restaurer un export' }).click();
  await (await choosing).setFiles('e2e/fixtures/vault-without-recovery.json');
  await recover(page, 'AAAA-AAAA', next);
  await expect(page.getByRole('alert').first()).toContainText('pas encore de clé de secours');
  await page.getByRole('button', { name: 'Revenir au mot de passe' }).click();
  await page.getByLabel('Mot de passe maître').fill(masterPassword);
  await page.getByRole('button', { name: 'Restaurer', exact: true }).click();
  await expect(row(page, 'Banque fictive')).toBeVisible();
  await expect(card(page)).toBeVisible();
});
