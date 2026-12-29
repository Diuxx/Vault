import { expect, Page, test } from '@playwright/test';

const pages = [
  { path: '/verrou', heading: 'Vault' },
  { path: '/coffre', heading: 'Mots de passe' },
  { path: '/generateur', heading: 'Générateur' },
  { path: '/sauvegarde', heading: 'Sauvegarde' },
  { path: '/reglages', heading: 'Réglages' },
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
      for (const { path, heading } of pages) {
        await page.goto(path);
        await expect(page.getByRole('heading', { level: 1 })).toHaveText(heading);
        await expect(page.locator('html')).toHaveAttribute('data-theme', colorScheme);
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
        );
        expect(overflow, path).toBe(0);
      }
      expect(problems).toEqual([]);
      await context.close();
    });
  }
}

test('ouvre sur le verrou, parcourt le menu et revient au verrou', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveURL('/verrou');
  await page.getByRole('link', { name: 'Parcourir les écrans' }).click();

  const nav = page.getByRole('navigation', { name: 'Navigation principale' });
  await expect(nav.getByRole('link', { name: 'Coffre' })).toHaveAttribute('aria-current', 'page');
  await nav.getByRole('link', { name: 'Générateur' }).click();
  await expect(page).toHaveURL('/generateur');
  await expect(nav.locator('[aria-current="page"]')).toHaveText('Générateur');

  await page.getByLabel('Compte et réglages').click();
  await page.getByRole('link', { name: 'Réglages' }).click();
  await expect(page).toHaveURL('/reglages');
  await expect(page.getByRole('link', { name: 'Réglages' })).toBeHidden();

  await page.getByRole('link', { name: 'Verrouiller le coffre' }).click();
  await expect(page).toHaveURL('/verrou');
});

test('garde le thème choisi après rechargement', async ({ page }) => {
  await page.goto('/coffre');
  await page.getByRole('button', { name: 'Mode sombre' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.getByRole('button', { name: 'Mode clair' })).toBeVisible();
});
