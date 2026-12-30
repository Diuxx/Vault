import { expect, Page, test } from '@playwright/test';
import { createVault, masterPassword, row, unlock } from './vault';

const secret = 'Atelier discret';
const dialog = (page: Page) => page.getByRole('dialog');

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await createVault(page);
  await page.getByRole('navigation').getByRole('link', { name: 'Warez' }).click();
});

async function addLink(page: Page, title: string, url: string, locked = false) {
  await page.getByRole('button', { name: 'Ajouter' }).click();
  await dialog(page).getByLabel('Adresse', { exact: true }).fill(url);
  await dialog(page).getByLabel('Titre').fill(title);
  if (locked) await dialog(page).getByRole('switch').check();
  await dialog(page).getByRole('button', { name: 'Enregistrer' }).click();
  await expect(dialog(page)).toBeHidden();
}

async function addFolder(page: Page, name: string, locked = false) {
  await page.getByRole('button', { name: 'Dossier', exact: true }).click();
  await dialog(page).getByLabel('Nom').fill(name);
  if (locked) await dialog(page).getByRole('switch').check();
  await dialog(page).getByRole('button', { name: 'Enregistrer' }).click();
  await expect(dialog(page)).toBeHidden();
}

async function reveal(page: Page, password = masterPassword) {
  await dialog(page).getByLabel('Mot de passe maître').fill(password);
  await dialog(page).getByRole('button', { name: 'Afficher' }).click();
}

const openFolder = (page: Page, name: string) => row(page, name).getByRole('link').click();
const banner = (page: Page) => page.getByText('Éléments protégés visibles');

test('range des liens dans des sous-dossiers et les retrouve après verrouillage', async ({ page }) => {
  await addFolder(page, 'Jeux');
  await openFolder(page, 'Jeux');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Jeux');
  await addFolder(page, 'Rétro');
  await openFolder(page, 'Rétro');
  await addLink(page, '', 'www.forum.example/a');
  const link = row(page, 'forum.example').getByRole('link');
  await expect(link).toHaveAttribute('href', 'https://www.forum.example/a');
  await expect(link).toHaveAttribute('rel', 'noopener noreferrer');

  await page.goBack();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Jeux');
  await page.getByRole('searchbox').fill('FORUM');
  await expect(row(page, 'forum.example')).toContainText('Warez › Jeux › Rétro');

  await page.reload();
  await unlock(page, masterPassword);
  await page.getByRole('navigation').getByRole('link', { name: 'Warez' }).click();
  await expect(row(page, 'Jeux')).toContainText('1 dossier');
});

test('refuse une adresse qui n’est pas une page web', async ({ page }) => {
  await page.getByRole('button', { name: 'Ajouter' }).click();
  await dialog(page).getByLabel('Adresse', { exact: true }).fill('javascript:alert(1)');
  await dialog(page).getByRole('button', { name: 'Enregistrer' }).click();
  await expect(dialog(page).getByRole('alert')).toContainText('Entre une adresse web');
});

test('cache un lien protégé jusqu’au mot de passe maître', async ({ page }) => {
  await addLink(page, 'Public', 'https://public.example');
  await addLink(page, secret, 'https://discret.example', true);
  await expect(row(page, 'Lien protégé')).toBeVisible();
  for (const text of [secret, 'discret.example']) expect(await page.content()).not.toContain(text);
  await page.getByRole('searchbox').fill('discret');
  await expect(page.getByRole('heading', { name: 'Aucun résultat' })).toBeVisible();
  await expect(page.getByText('Les éléments protégés ne sont pas cherchés.')).toBeVisible();
  await page.getByRole('searchbox').fill('');

  await row(page, 'Lien protégé').getByRole('button').click();
  await reveal(page, 'mauvais-mot-de-passe');
  await expect(dialog(page).getByText('Mot de passe maître incorrect.')).toBeVisible();
  await reveal(page);
  await expect(row(page, secret)).toBeVisible();

  await page.getByRole('button', { name: 'Masquer' }).click();
  await expect(row(page, 'Lien protégé')).toBeVisible();
  expect(await page.content()).not.toContain(secret);
});

test('ne montre rien si on annule pendant la vérification', async ({ page }) => {
  await addLink(page, secret, 'https://discret.example', true);
  await row(page, 'Lien protégé').getByRole('button').click();
  await dialog(page).getByLabel('Mot de passe maître').fill(masterPassword);
  await page.evaluate(() => {
    const buttons = [...document.querySelectorAll<HTMLButtonElement>('dialog button')];
    const press = (label: string) => buttons.find((one) => one.textContent?.trim() === label)!.click();
    press('Afficher');
    press('Annuler');
  });
  await expect(dialog(page)).toBeHidden();
  // Plus long que la vérification annulée.
  await page.waitForTimeout(2000);
  await expect(banner(page)).toBeHidden();
  await expect(row(page, 'Lien protégé')).toBeVisible();
});

test('masque après une minute sans activité, et en quittant le menu', async ({ page }) => {
  await addFolder(page, 'Privé', true);
  await openFolder(page, 'Privé');
  await reveal(page);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Privé');
  await addLink(page, secret, 'https://discret.example');
  await expect(row(page, secret)).toBeVisible();

  await page.getByRole('navigation').getByRole('link', { name: 'Générateur' }).click();
  await expect(page).toHaveURL('/generateur');
  await page.goBack();
  await expect(page.getByRole('heading', { name: 'Contenu protégé' })).toBeVisible();
  expect(await page.content()).not.toContain(secret);

  await page.clock.install();
  await page.getByRole('button', { name: 'Déverrouiller' }).click();
  await reveal(page);
  await row(page, secret).getByRole('button').click();
  await page.clock.runFor(50_000);
  await expect(dialog(page)).toBeVisible();
  await page.keyboard.press('Shift');
  await page.clock.runFor(50_000);
  await expect(dialog(page)).toBeVisible();
  await page.clock.runFor(11_000);
  await expect(dialog(page)).toBeHidden();
  await expect(page.getByText('masqués après une minute sans activité')).toBeVisible();
  expect(await page.content()).not.toContain(secret);
});

test('demande le mot de passe avant de modifier un dossier protégé', async ({ page }) => {
  await addFolder(page, 'Privé', true);
  await expect(row(page, 'Privé')).toContainText('Contenu protégé');
  await row(page, 'Privé').getByRole('button').click();
  await expect(dialog(page).getByRole('switch')).toHaveCount(0);
  await reveal(page);
  await dialog(page).getByRole('switch').uncheck();
  await dialog(page).getByRole('button', { name: 'Enregistrer' }).click();
  await page.getByRole('button', { name: 'Masquer' }).click();
  await expect(row(page, 'Privé')).toContainText('Vide');
});

test('déplace, supprime un dossier avec ses liens, et annule', async ({ page }) => {
  await addFolder(page, 'Jeux');
  await addLink(page, 'Forum', 'https://forum.example');
  await row(page, 'Forum').getByRole('button').click();
  await dialog(page).getByRole('button', { name: 'Modifier' }).click();
  await expect(dialog(page).getByLabel('Adresse', { exact: true })).toHaveValue(
    'https://forum.example/',
  );
  await dialog(page).getByLabel('Ranger dans').selectOption({ index: 1 });
  await dialog(page).getByRole('button', { name: 'Enregistrer' }).click();
  await expect(row(page, 'Jeux')).toContainText('1 lien');

  await row(page, 'Jeux').getByRole('button').click();
  await dialog(page).getByRole('button', { name: 'Supprimer' }).click();
  await expect(page.getByText('Dossier Jeux supprimé avec 1 lien.')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Aucun lien' })).toBeVisible();
  await page.getByRole('button', { name: 'Annuler' }).click();
  await expect(row(page, 'Jeux')).toContainText('1 lien');
});

test('importe des favoris choisis, protégés', async ({ page }) => {
  const problems: string[] = [];
  page.on('console', (message) => message.type() === 'error' && problems.push(message.text()));
  const html = `<!DOCTYPE NETSCAPE-Bookmark-file-1><DL><p>
    <DT><H3>Musique</H3><DL><p><DT><A HREF="https://radio.example/">Radio</A>
      <DT><H3>Vinyles</H3><DL><p><DT><A HREF="https://vinyles.example/">Disques</A></DL><p></DL><p>
    <DT><H3><b>Voyages</b></H3><DL><p></DL><p>
    <DT><A HREF="https://seul.example/">&lt;img src=x&gt;</A></DL>`;
  await page.getByRole('button', { name: 'Importer' }).click();
  const choosing = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: 'Choisir un fichier' }).click();
  await (
    await choosing
  ).setFiles({ name: 'favoris.html', mimeType: 'text/html', buffer: Buffer.from(html) });
  await expect(dialog(page).getByRole('button', { name: 'Importer 3 liens' })).toBeVisible();
  await dialog(page).getByRole('checkbox', { name: 'Musique' }).uncheck();
  await expect(dialog(page).getByRole('checkbox', { name: 'Vinyles' })).not.toBeChecked();
  await dialog(page).getByRole('checkbox', { name: 'Vinyles' }).check();
  await expect(dialog(page).getByRole('checkbox', { name: 'Musique' })).toBeChecked();
  await dialog(page).getByRole('checkbox', { name: 'Hors dossier' }).uncheck();
  await dialog(page).getByRole('switch').check();
  await dialog(page).getByRole('button', { name: 'Importer 2 liens' }).click();
  await expect(page.getByText('2 liens importés.')).toBeVisible();
  await expect(row(page, 'Musique')).toContainText('Contenu protégé');
  await expect(page.getByRole('listitem')).toHaveCount(1);
  expect(problems).toEqual([]);
});
