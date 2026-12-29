import { expect, Page, test } from '@playwright/test';
import { createVault, masterPassword, unlock } from './vault';

const secret = 'Vq7!rolet-Mansarde-42';

async function addEntry(page: Page, title: string, password = secret, category = 'Perso') {
  await page.getByRole('button', { name: 'Ajouter' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Nom').fill(title);
  await dialog.getByLabel('Identifiant').fill('camille.exemple');
  await dialog.getByLabel('Mot de passe', { exact: true }).fill(password);
  await dialog.getByLabel('Catégorie').selectOption(category);
  await dialog.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(dialog).toBeHidden();
}

const row = (page: Page, title: string) => page.getByRole('listitem').filter({ hasText: title });
const clipboard = (page: Page) => page.evaluate(() => navigator.clipboard.readText());

/** Note chaque passage du secret dans la page : textes, attributs et champs. */
async function watchForSecret(page: Page) {
  await page.evaluate((secret) => {
    const leaks: string[] = [];
    const check = () => {
      const fields = [...document.querySelectorAll('input, textarea')].map(
        (field) => 'value' in field && field.value,
      );
      if (document.documentElement.outerHTML.includes(secret) || fields.includes(secret))
        leaks.push('fuite');
    };
    check();
    new MutationObserver(check).observe(document, {
      subtree: true,
      childList: true,
      attributes: true,
      characterData: true,
    });
    Object.assign(window, { leaks, check });
  }, secret);
  return () => page.evaluate('check(), leaks');
}

test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

test.beforeEach(async ({ page }) => {
  await page.goto('/');
  await createVault(page);
});

test('copie sans jamais écrire le mot de passe dans la page', async ({ page }) => {
  await addEntry(page, 'Banque Horizon');
  const leaks = await watchForSecret(page);

  await page.getByRole('button', { name: 'Copier le mot de passe de Banque Horizon' }).click();
  await expect(page.getByText('Mot de passe copié. Effacement dans 30 s.')).toBeVisible();
  expect(await clipboard(page)).toBe(secret);

  await page.evaluate(() => navigator.clipboard.writeText('autre'));
  await row(page, 'Banque Horizon').getByRole('button').first().click();
  await page.getByRole('dialog').getByRole('button', { name: 'Copier le mot de passe' }).click();
  await expect(page.getByRole('dialog').getByText('Mot de passe copié.')).toBeVisible();
  expect(await clipboard(page)).toBe(secret);
  expect(await leaks()).toEqual([]);

  // Le contrôle voit bien le secret quand on demande à l'afficher.
  await page.getByRole('button', { name: 'Afficher le mot de passe' }).click();
  await expect(page.getByText(secret)).toBeVisible();
  expect(await leaks()).not.toEqual([]);
});

test('masque de nouveau le mot de passe affiché', async ({ page }) => {
  await addEntry(page, 'Banque Horizon');
  await page.clock.install();
  await row(page, 'Banque Horizon').getByRole('button').first().click();
  await page.getByRole('button', { name: 'Afficher le mot de passe' }).click();
  await expect(page.getByText(secret)).toBeVisible();
  await page.clock.runFor(10_000);
  await expect(page.getByText(secret)).toHaveCount(0);
});

test('vide le presse-papiers après le délai', async ({ page }) => {
  await addEntry(page, 'Banque Horizon');
  await page.clock.install();
  await page.getByRole('button', { name: 'Copier le mot de passe de Banque Horizon' }).click();
  await expect(page.getByText('Mot de passe copié.')).toBeVisible();
  expect(await clipboard(page)).toBe(secret);
  await page.clock.runFor(30_000);
  await expect(page.getByText('Presse-papiers vidé.')).toBeVisible();
  expect(await clipboard(page)).toBe('');
});

test('attend le retour sur Vault pour vider le presse-papiers', async ({ page }) => {
  await addEntry(page, 'Banque Horizon');
  await page.clock.install();
  await page.getByRole('button', { name: 'Copier le mot de passe de Banque Horizon' }).click();
  await expect(page.getByText('Mot de passe copié.')).toBeVisible();
  await page.evaluate(() => (document.hasFocus = () => false));
  await page.clock.runFor(30_000);
  expect(await clipboard(page)).toBe(secret);
  await page.evaluate(() => {
    document.hasFocus = () => true;
    window.dispatchEvent(new Event('focus'));
  });
  await expect(page.getByText('Presse-papiers vidé.')).toBeVisible();
  expect(await clipboard(page)).toBe('');
});

test('modifie, garde l’ancien mot de passe, supprime et annule', async ({ page }) => {
  await addEntry(page, 'Banque Horizon');
  await row(page, 'Banque Horizon').getByRole('button').first().click();
  await page.getByRole('button', { name: 'Modifier' }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('Nom')).toHaveValue('Banque Horizon');
  await dialog.getByRole('button', { name: 'Générer' }).click();
  await dialog.getByLabel('Nom').fill('Banque Zénith');
  await dialog.getByRole('button', { name: 'Enregistrer' }).click();

  await page.getByRole('button', { name: 'Copier le mot de passe de Banque Zénith' }).click();
  await expect(page.getByText('Mot de passe copié.')).toBeVisible();
  expect(await clipboard(page)).toMatch(/^\S{20}$/);
  await row(page, 'Banque Zénith').getByRole('button').first().click();
  await page.getByRole('button', { name: /Copier le mot de passe remplacé le/ }).click();
  await expect(page.getByText('Ancien mot de passe copié.')).toBeVisible();
  expect(await clipboard(page)).toBe(secret);

  await page.getByRole('button', { name: 'Supprimer' }).click();
  await expect(page.getByRole('heading', { name: 'Aucune entrée' })).toBeVisible();
  await page.getByRole('button', { name: 'Annuler' }).click();
  await expect(row(page, 'Banque Zénith')).toBeVisible();

  await page.reload();
  await unlock(page, masterPassword);
  await expect(row(page, 'Banque Zénith')).toBeVisible();
});

test('cherche et filtre', async ({ page }) => {
  await addEntry(page, 'Forum vélo', secret, 'Loisirs');
  await addEntry(page, 'Banque Horizon', secret, 'Argent');
  await page.getByRole('searchbox').fill('velo');
  await expect(page.getByRole('listitem')).toHaveCount(1);
  await page.getByRole('button', { name: 'Argent', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Aucun résultat' })).toBeVisible();
  await page.getByRole('button', { name: 'Effacer la recherche' }).click();
  await expect(page.getByRole('listitem')).toHaveCount(2);
  await expect(page.getByRole('searchbox')).toHaveValue('');
});

test('verrouille après cinq minutes sans activité', async ({ page }) => {
  await addEntry(page, 'Banque Horizon');
  await page.clock.install();
  // Un geste remet le délai à zéro.
  await page.getByRole('heading', { level: 1 }).click();
  await page.clock.runFor(4 * 60_000);
  await page.getByRole('heading', { level: 1 }).click();
  await row(page, 'Banque Horizon').getByRole('button').first().click();
  await page.clock.runFor(4 * 60_000);
  await expect(page).toHaveURL('/coffre');
  await page.clock.runFor(60_000);
  await expect(page).toHaveURL('/verrou');
  await expect(page.getByText('Verrouillé après 5 min d’inactivité.')).toBeVisible();
  await expect(page.getByText('Banque Horizon')).toHaveCount(0);
});

test('verrouille au réveil si le délai est passé pendant la veille', async ({ page }) => {
  await page.clock.install();
  await page.getByRole('heading', { level: 1 }).click();
  // Avance l'heure sans lancer les minuteries, comme une veille.
  await page.evaluate(() => {
    const later = Date.now() + 10 * 60_000;
    Date.now = () => later;
  });
  await page.getByRole('button', { name: 'Ajouter' }).click();
  await expect(page).toHaveURL('/verrou');
});

test('garde les réglages et le choix du générateur', async ({ page }) => {
  await page.getByRole('navigation').getByRole('link', { name: 'Générateur' }).click();
  await page.getByLabel('Longueur').fill('12');
  await page.getByRole('switch', { name: 'Symboles' }).uncheck();
  await expect(page.getByLabel('Mot de passe généré')).toHaveText(/^[A-Za-z2-9]{12}$/);
  await page.getByLabel('Compte et réglages').click();
  await page.getByRole('link', { name: 'Réglages' }).click();
  await page.getByLabel('Verrouiller après').selectOption('15');

  await page.reload();
  await unlock(page, masterPassword);
  await page.getByLabel('Compte et réglages').click();
  await page.getByRole('link', { name: 'Réglages' }).click();
  await expect(page.getByLabel('Verrouiller après')).toHaveValue('15');
  await page.getByRole('navigation').getByRole('link', { name: 'Générateur' }).click();
  await expect(page.getByLabel('Mot de passe généré')).toHaveText(/^[A-Za-z2-9]{12}$/);
});
