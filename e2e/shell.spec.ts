import { expect, Page, test } from '@playwright/test';
import { createVault } from './vault';

// Ces tests relèvent aussi les erreurs du service worker.
test.use({ serviceWorkers: 'allow' });

const pages = [
  { link: 'Coffre', heading: 'Mots de passe' },
  { link: 'Warez', heading: 'Warez' },
  { link: 'Générateur', heading: 'Générateur' },
  { link: 'Sauvegarde', heading: 'Sauvegarde' },
];

/** Erreurs de page, de console (dont les refus de la CSP) et fichiers introuvables. */
function collectProblems(page: Page) {
  const problems: string[] = [];
  page.on('pageerror', (error) => problems.push(error.message));
  page.on('console', (message) => {
    if (message.type() === 'error' || message.type() === 'warning') problems.push(message.text());
  });
  page.on('response', (response) => {
    if (response.status() >= 400) problems.push(`${response.status()} ${response.url()}`);
  });
  return problems;
}

for (const colorScheme of ['light', 'dark'] as const) {
  for (const width of [390, 800, 1280]) {
    test(`affiche chaque écran, ${colorScheme}, ${width} px`, async ({ browser }) => {
      const context = await browser.newContext({ colorScheme, viewport: { width, height: 800 } });
      const page = await context.newPage();
      const problems = collectProblems(page);
      const check = async (heading: string) => {
        await expect(page.getByRole('heading', { level: 1 })).toHaveText(heading);
        await expect(page.locator('html')).toHaveAttribute('data-theme', colorScheme);
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        expect(overflow, heading).toBe(0);
      };
      await page.goto('/');
      await check('Vault');
      await createVault(page);
      for (const { link, heading } of pages) {
        await page.getByRole('navigation').getByRole('link', { name: link }).click();
        await check(heading);
      }
      await page.getByLabel('Compte et réglages').click();
      await page.getByRole('link', { name: 'Réglages' }).click();
      await check('Réglages');
      await page.getByRole('button', { name: 'Verrouiller le coffre' }).click();
      await check('Coffre verrouillé');
      expect(problems).toEqual([]);
      await context.close();
    });
  }
}

test('ouvre sur le verrou, parcourt le menu et revient au verrou', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveURL('/verrou');
  await createVault(page);

  const nav = page.getByRole('navigation', { name: 'Navigation principale' });
  await expect(nav.getByRole('link', { name: 'Coffre' })).toHaveAttribute('aria-current', 'page');
  await nav.getByRole('link', { name: 'Générateur' }).click();
  await expect(page).toHaveURL('/generateur');
  await expect(nav.locator('[aria-current="page"]')).toHaveText('Générateur');

  await page.getByLabel('Compte et réglages').click();
  await page.getByRole('link', { name: 'Réglages' }).click();
  await expect(page).toHaveURL('/reglages');
  await expect(page.getByRole('link', { name: 'Réglages' })).toBeHidden();

  await page.getByRole('button', { name: 'Verrouiller le coffre' }).click();
  await expect(page).toHaveURL('/verrou');
});

test('garde le thème choisi après rechargement', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: 'Mode sombre' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.getByRole('button', { name: 'Mode clair' })).toBeVisible();
});

for (const width of [390, 1280]) {
  test(`centre la carte du verrou, ${width} px`, async ({ page }) => {
    const height = 844;
    await page.setViewportSize({ width, height });
    await page.goto('/');
    await createVault(page);
    await page.getByRole('button', { name: 'Verrouiller le coffre' }).click();
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Coffre verrouillé');
    const card = (await page.locator('.nz-sign-in-card').boundingBox())!;
    expect(Math.abs(card.x + card.width / 2 - width / 2)).toBeLessThan(2);
    // L'en-tête est un peu plus haut que le pied de page.
    expect(Math.abs(card.y + card.height / 2 - height / 2)).toBeLessThan(12);
  });
}
