import { expect, Page, test } from '@playwright/test';
import { createVault, masterPassword, unlock } from './vault';

/** Lit le fichier stocké, après l'avoir modifié si `change` est fourni. */
function storedFile(page: Page, change?: 'content') {
  return page.evaluate(
    (change) =>
      new Promise<string>((resolve, reject) => {
        const opening = indexedDB.open('vault');
        opening.onerror = () => reject(opening.error);
        opening.onsuccess = () => {
          const store = opening.result.transaction('files', 'readwrite').objectStore('files');
          const reading = store.get('vault');
          reading.onsuccess = () => {
            const file = reading.result;
            if (change) {
              const { data } = file.content;
              file.content.data = (data[0] === 'A' ? 'B' : 'A') + data.slice(1);
              store.put(file, 'vault');
            }
            opening.result.close();
            resolve(JSON.stringify(file));
          };
        };
      }),
    change,
  );
}

async function changePassword(page: Page, current: string, next: string) {
  await page.getByLabel('Compte et réglages').click();
  await page.getByRole('link', { name: 'Réglages' }).click();
  await page.getByRole('button', { name: 'Changer' }).click();
  await submitChange(page, current, next);
}

async function submitChange(page: Page, current: string, next: string) {
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Actuel').fill(current);
  await dialog.getByLabel('Nouveau').fill(next);
  await dialog.getByLabel('Confirme-le').fill(next);
  await dialog.getByRole('button', { name: 'Changer' }).click();
}

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await createVault(page);
});

test('verrouille au rechargement et protège chaque adresse', async ({ page }) => {
  await page.reload();
  await expect(page).toHaveURL('/verrou');
  await page.goto('/reglages');
  await expect(page).toHaveURL('/verrou');

  await unlock(page, 'mauvais-mot-de-passe');
  await expect(page.getByRole('alert')).toHaveText('Mot de passe maître incorrect.');
  await expect(page.getByLabel('Mot de passe maître')).toHaveValue('');
  await unlock(page, masterPassword);
  await expect(page).toHaveURL('/coffre');
});

test('le bouton Précédent ne rouvre pas un coffre verrouillé', async ({ page }) => {
  await page.getByRole('button', { name: 'Verrouiller le coffre' }).click();
  await expect(page).toHaveURL('/verrou');
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Coffre verrouillé' })).toBeVisible();
});

test('ne garde ni mot de passe ni contenu lisible sur l’appareil', async ({ page }) => {
  const file = await storedFile(page);
  const others = await page.evaluate(() => JSON.stringify([{ ...localStorage }, { ...sessionStorage }]));
  for (const secret of [masterPassword, 'entries']) expect(file + others).not.toContain(secret);
});

test('refuse un fichier modifié', async ({ page }) => {
  await storedFile(page, 'content');
  await page.reload();
  await unlock(page, masterPassword);
  await expect(page.getByRole('alert')).toContainText('abîmé ou a été modifié');
  await expect(page).toHaveURL('/verrou');
});

test('change le mot de passe maître', async ({ page }) => {
  const next = 'sapin-fictif-1234';
  await changePassword(page, 'mauvais-mot-de-passe', next);
  await expect(page.getByRole('alert')).toHaveText('Mot de passe maître incorrect.');
  await submitChange(page, masterPassword, next);
  await expect(page.getByRole('status')).toHaveText('Mot de passe maître changé.');

  await page.getByRole('button', { name: 'Verrouiller le coffre' }).click();
  await unlock(page, masterPassword);
  await expect(page.getByRole('alert')).toHaveText('Mot de passe maître incorrect.');
  await unlock(page, next);
  await expect(page).toHaveURL('/coffre');
});

test('n’écrase pas un changement fait dans un autre onglet', async ({ page, context }) => {
  const other = await context.newPage();
  await other.goto('/');
  await unlock(other, masterPassword);
  await expect(other).toHaveURL('/coffre');

  await changePassword(page, masterPassword, 'sapin-fictif-1234');
  await expect(page.getByRole('status')).toHaveText('Mot de passe maître changé.');
  await changePassword(other, masterPassword, 'erable-fictif-1234');
  await expect(other.getByRole('alert')).toContainText('changé dans un autre onglet');
});
