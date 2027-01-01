import { Browser, expect, Page, test } from '@playwright/test';
import { FakeIdentity } from './identity';
import {
  addEntry,
  createVault,
  fillNewVault,
  masterPassword,
  recover,
  replaceKey,
  revealKey,
  row,
  startOver,
  unlock,
} from './vault';

let identity: FakeIdentity;
test.beforeEach(() => {
  identity = new FakeIdentity();
});

async function openDevice(browser: Browser, signedIn = false) {
  const context = await browser.newContext({ permissions: ['clipboard-read', 'clipboard-write'] });
  const session = await identity.connect(context, signedIn);
  const page = await context.newPage();
  await page.goto('/');
  return { context, page, session };
}

const synced = (page: Page) =>
  expect(page.getByRole('main').getByText('Synchronisé.', { exact: false })).toBeVisible();

/** Premier appareil : connexion, création du coffre et premier envoi. */
async function firstDevice(browser: Browser) {
  const device = await openDevice(browser);
  await device.page.getByRole('button', { name: 'Se connecter avec Google' }).click();
  await fillNewVault(device.page);
  await synced(device.page);
  return device;
}

async function secondDevice(browser: Browser) {
  const device = await openDevice(browser);
  await device.page.getByRole('button', { name: 'Se connecter avec Google' }).click();
  await unlock(device.page, masterPassword);
  await synced(device.page);
  return device;
}

async function syncNow(page: Page) {
  await page.getByRole('navigation').getByRole('link', { name: 'Sauvegarde' }).click();
  await page.getByRole('button', { name: 'Synchroniser' }).click();
  await expect(page.getByRole('main').getByText(/^Synchronisé le/)).toBeVisible();
  await page.getByRole('navigation').getByRole('link', { name: 'Coffre' }).click();
}

async function editPassword(page: Page, title: string, password: string) {
  await row(page, title).getByRole('button').first().click();
  await page.getByRole('button', { name: 'Modifier' }).click();
  await page.getByRole('dialog').getByLabel('Mot de passe', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page.getByRole('dialog')).toBeHidden();
}

test('récupère le coffre sur un deuxième appareil, sans envoyer de texte lisible', async ({
  browser,
}) => {
  const first = await firstDevice(browser);
  await expect(first.page).toHaveURL('/coffre');
  await addEntry(first.page, 'Banque Horizon', 'secret-fictif-1');
  await synced(first.page);
  const sent = JSON.stringify(identity.document.data);
  for (const text of ['Banque', 'secret-fictif', 'camille', masterPassword])
    expect(sent).not.toContain(text);

  const second = await secondDevice(browser);
  await expect(row(second.page, 'Banque Horizon')).toBeVisible();
});

test('retrouve un lien protégé sur un deuxième appareil', async ({ browser }) => {
  const first = await firstDevice(browser);
  const openLinks = (page: Page) =>
    page.getByRole('navigation').getByRole('link', { name: 'Warez' }).click();
  await openLinks(first.page);
  await first.page.getByRole('button', { name: 'Ajouter' }).click();
  await first.page.getByLabel('Adresse', { exact: true }).fill('https://discret.example');
  await first.page.getByRole('switch').check();
  const writes = identity.writes;
  await first.page.getByRole('button', { name: 'Enregistrer' }).click();
  await expect.poll(() => identity.writes).toBeGreaterThan(writes);
  expect(identity.document.data.version).toBe(3);
  expect(JSON.stringify(identity.document.data)).not.toContain('discret');

  const second = await secondDevice(browser);
  await openLinks(second.page);
  await expect(row(second.page, 'Lien protégé')).toBeVisible();
  expect(await second.page.content()).not.toContain('discret');
});

test('réunit deux appareils modifiés hors ligne, sans aucune perte', async ({ browser }) => {
  const first = await firstDevice(browser);
  await addEntry(first.page, 'Banque Horizon', 'secret-initial');
  await synced(first.page);
  const second = await secondDevice(browser);

  await first.context.setOffline(true);
  await second.context.setOffline(true);
  await first.context.unroute('http://localhost:3000/**');
  await second.context.unroute('http://localhost:3000/**');
  await editPassword(first.page, 'Banque Horizon', 'secret-telephone');
  await addEntry(first.page, 'Forum vélo', 'secret-velo');
  await expect(
    first.page.getByRole('main').getByText('Des changements ne sont pas encore dans Drive.'),
  ).toBeVisible();
  await editPassword(second.page, 'Banque Horizon', 'secret-ordinateur');
  await addEntry(second.page, 'Boîte mail', 'secret-mail');

  for (const device of [first, second]) {
    await identity.connect(device.context, true);
    await device.context.setOffline(false);
    await synced(device.page);
  }
  await expect(second.page.getByText('Modifications de tes appareils réunies.')).toBeVisible();
  await syncNow(first.page);

  for (const { page } of [first, second]) {
    // Le presse-papiers n’est accessible qu’à la fenêtre active.
    await page.bringToFront();
    for (const title of ['Banque Horizon', 'Forum vélo', 'Boîte mail']) {
      await expect(row(page, title)).toBeVisible();
    }
    const copied = [];
    await row(page, 'Banque Horizon').getByRole('button').first().click();
    const buttons = page.getByRole('dialog').locator('button[name$="ot de passe"]');
    await expect(buttons).toHaveCount(3);
    for (const button of await buttons.all()) {
      await button.click();
      await expect(button).toHaveClass(/copied/);
      copied.push(await page.evaluate(() => navigator.clipboard.readText()));
    }
    expect(copied[0]).toBe('secret-ordinateur');
    expect(copied.slice(1).sort()).toEqual(['secret-initial', 'secret-telephone']);
    await page.keyboard.press('Escape');
  }
  // Une fois d'accord, les appareils ne se renvoient plus rien.
  const { writes } = identity;
  await syncNow(second.page);
  await syncNow(first.page);
  expect(identity.writes).toBe(writes);
});

test('relit Drive si un autre appareil a écrit juste avant l’envoi', async ({ browser }) => {
  const first = await firstDevice(browser);
  const second = await secondDevice(browser);
  identity.beforeWrite = async () => {
    identity.beforeWrite = undefined;
    await addEntry(second.page, 'Forum vélo', 'secret-velo');
    await synced(second.page);
  };
  await addEntry(first.page, 'Banque Horizon', 'secret-fictif-1');
  await synced(first.page);
  for (const title of ['Banque Horizon', 'Forum vélo'])
    await expect(row(first.page, title)).toBeVisible();
});

test('ne contacte pas Google sans demande, puis relie un coffre local', async ({ browser }) => {
  const { page } = await openDevice(browser, true);
  const calls: string[] = [];
  page.on('request', (request) => {
    if (request.url().startsWith('http://localhost:3000')) calls.push(request.url());
  });
  await createVault(page);
  await addEntry(page, 'Banque Horizon', 'secret-fictif-1');
  await expect(
    page.getByRole('main').getByText('Ton coffre n’existe que sur cet appareil.'),
  ).toBeVisible();
  expect(calls).toEqual([]);

  await page.getByRole('navigation').getByRole('link', { name: 'Sauvegarde' }).click();
  await page.getByRole('button', { name: 'Se connecter avec Google' }).click();
  await expect(page.getByRole('main').getByText(/^Synchronisé le/)).toBeVisible();
  expect(identity.writes).toBe(1);
});

test('réunit un coffre local et un coffre déjà présent dans Drive', async ({ browser }) => {
  const first = await firstDevice(browser);
  await addEntry(first.page, 'Banque Horizon', 'secret-fictif-1');
  await synced(first.page);

  const { page } = await openDevice(browser, true);
  await createVault(page);
  await addEntry(page, 'Forum vélo', 'secret-velo');
  await page.getByRole('navigation').getByRole('link', { name: 'Sauvegarde' }).click();
  await page.getByRole('button', { name: 'Se connecter avec Google' }).click();
  const field = page.getByLabel('Mot de passe maître du coffre de Drive');
  await field.fill('mauvais-mot-de-passe');
  await page.getByRole('button', { name: 'Réunir les coffres' }).click();
  await expect(page.getByRole('alert')).toHaveText('Mot de passe maître incorrect.');
  await field.fill(masterPassword);
  await page.getByRole('button', { name: 'Réunir les coffres' }).click();
  await expect(
    page.getByText('Ton mot de passe maître et ta clé de secours sont maintenant ceux du coffre'),
  ).toBeVisible();
  await expect(page.getByRole('main').getByText(/^Synchronisé le/)).toBeVisible();
  await page.getByRole('navigation').getByRole('link', { name: 'Coffre' }).click();
  await expect(page.getByRole('listitem')).toHaveCount(2);
});

test('suit un mot de passe maître changé sur un autre appareil', async ({ browser }) => {
  const first = await firstDevice(browser);
  const second = await secondDevice(browser);
  await second.page.getByRole('button', { name: 'Verrouiller le coffre' }).click();

  const { page } = first;
  await page.getByLabel('Compte et réglages').click();
  await page.getByRole('link', { name: 'Réglages' }).click();
  await page.getByRole('button', { name: 'Changer' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Actuel').fill(masterPassword);
  await dialog.getByLabel('Nouveau').fill('sapin-fictif-1234');
  await dialog.getByLabel('Confirme-le').fill('sapin-fictif-1234');
  await dialog.getByRole('button', { name: 'Changer' }).click();
  await expect(page.getByText('Mot de passe maître changé.')).toBeVisible();
  await syncNow(page);

  await unlock(second.page, 'sapin-fictif-1234');
  await expect(second.page).toHaveURL('/coffre');
  await synced(second.page);
});

test('envoie à Drive le mot de passe choisi après un oubli', async ({ browser }) => {
  const { page } = await firstDevice(browser);
  await addEntry(page, 'Banque Horizon', 'secret-fictif');
  const key = await revealKey(page);
  const second = await secondDevice(browser);
  await page.reload();
  // Drive reçoit une entrée pendant que le mot de passe est oublié ici.
  const writes = identity.writes;
  await addEntry(second.page, 'Forum vélo', 'secret-fictif');
  await expect.poll(() => identity.writes).toBeGreaterThan(writes);
  await second.page.getByRole('button', { name: 'Verrouiller le coffre' }).click();

  await recover(page, key, 'sapin-fictif-1234');
  await expect(row(page, 'Forum vélo')).toBeVisible();
  await synced(page);
  await unlock(second.page, 'sapin-fictif-1234');
  await expect(row(second.page, 'Banque Horizon')).toBeVisible();
  await expect(row(second.page, 'Forum vélo')).toBeVisible();
});

test('remplace aussi la clé de secours dans Drive, sans perdre un autre appareil', async ({
  browser,
}) => {
  const { page, context } = await firstDevice(browser);
  await addEntry(page, 'Banque Horizon', 'secret-fictif');
  await synced(page);
  const second = await secondDevice(browser);
  const old = await revealKey(page);

  // Hors ligne, l'ancienne clé resterait bonne dans Drive : rien ne change.
  await context.unroute('http://localhost:3000/**');
  await context.route('http://localhost:3000/**', (route) => route.abort());
  await replaceKey(page);
  await expect(page.getByText('La clé n’a pas été remplacée')).toBeVisible();
  await context.unroute('http://localhost:3000/**');
  await identity.connect(context, true);

  const before = identity.document.data;
  await page.getByRole('dialog').getByLabel('Mot de passe maître').fill(masterPassword);
  await page.getByRole('dialog').getByRole('button', { name: 'Remplacer la clé' }).click();
  await expect(page.getByText('Clé remplacée. Jette l’ancienne')).toBeVisible();
  const key = await page.getByRole('status', { name: 'Clé de secours' }).innerText();
  expect(key).not.toBe(old);
  expect(identity.document.data.key.iv).not.toBe(before.key.iv);
  expect(identity.document.data.recovery.iv).not.toBe(before.recovery.iv);

  // L'autre appareil garde son ajout, et prend la nouvelle clé après le même mot de passe maître.
  await addEntry(second.page, 'Forum vélo', 'secret-fictif');
  await second.page.getByRole('link', { name: 'Voir pourquoi' }).click();
  await second.page.getByLabel('Mot de passe maître du coffre de Drive').fill(masterPassword);
  await second.page.getByRole('button', { name: 'Réunir les coffres' }).click();
  await expect(second.page.getByText(/^Synchronisé le/)).toBeVisible();
  await second.page.getByRole('navigation').getByRole('link', { name: 'Coffre' }).click();
  await expect(row(second.page, 'Banque Horizon')).toBeVisible();
  await expect(row(second.page, 'Forum vélo')).toBeVisible();
  expect(await revealKey(second.page)).toBe(key);
});

test('efface aussi de Drive un coffre oublié', async ({ browser }) => {
  const next = 'sapin-fictif-1234';
  const { page, context } = await firstDevice(browser);
  await addEntry(page, 'Banque Horizon', 'secret-fictif');
  await synced(page);
  const second = await secondDevice(browser);
  // Drive a changé depuis la dernière synchronisation de l'appareil qui efface.
  await page.getByRole('button', { name: 'Verrouiller le coffre' }).click();
  const writes = identity.writes;
  await addEntry(second.page, 'Forum vélo', 'secret-fictif');
  await expect.poll(() => identity.writes).toBeGreaterThan(writes);
  await synced(second.page);
  const forgotten = identity.document.data;

  // Hors ligne, rien n'est effacé.
  await context.unroute('http://localhost:3000/**');
  await context.route('http://localhost:3000/**', (route) => route.abort());
  await page.getByRole('button', { name: 'Mot de passe oublié ?' }).click();
  await page.getByRole('button', { name: 'Effacer ce coffre et recommencer' }).click();
  await expect(page.getByText('La connexion à Nicolabz Identity a échoué.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Effacer et recommencer' })).toBeHidden();
  await context.unroute('http://localhost:3000/**');
  await identity.connect(context, true);

  await page.reload();
  await startOver(page, next);
  await synced(page);
  await expect(page.getByText('Banque Horizon')).toHaveCount(0);
  expect(identity.document.data.key.iv).not.toBe(forgotten.key.iv);

  // L'autre appareil ne ramène pas l'ancien coffre tout seul.
  const after = identity.writes;
  await addEntry(second.page, 'Boîte mail', 'secret-fictif');
  await expect(second.page.getByRole('link', { name: 'Voir pourquoi' })).toBeVisible();
  expect(identity.writes).toBe(after);

  const third = await openDevice(browser);
  await third.page.getByRole('button', { name: 'Se connecter avec Google' }).click();
  await unlock(third.page, next);
  await synced(third.page);
  await expect(third.page.getByText('Forum vélo')).toHaveCount(0);
});

test('reconnecte le compte avant d’effacer un coffre relié', async ({ browser }) => {
  const { page, session } = await firstDevice(browser);
  session.signedIn = false;
  await page.reload();
  await page.getByRole('button', { name: 'Mot de passe oublié ?' }).click();
  await page.getByRole('button', { name: 'Effacer ce coffre et recommencer' }).click();
  await expect(page.getByRole('button', { name: 'Mot de passe oublié ?' })).toBeVisible();
  await startOver(page, 'sapin-fictif-1234');
  await synced(page);
  expect(identity.writes).toBe(2);
});

test('signale une session ou une autorisation expirée, puis reprend', async ({ browser }) => {
  const { page, session } = await firstDevice(browser);
  session.signedIn = false;
  await addEntry(page, 'Banque Horizon', 'secret-fictif-1');
  await expect(
    page
      .getByRole('main')
      .getByText('Compte à reconnecter. Des changements ne sont pas encore dans Drive.'),
  ).toBeVisible();
  await page.getByRole('link', { name: 'Voir pourquoi' }).click();
  await page.getByRole('button', { name: 'Se reconnecter à Google' }).click();
  await expect(page).toHaveURL('/verrou');
  await unlock(page, masterPassword);
  await synced(page);
  await expect(row(page, 'Banque Horizon')).toBeVisible();

  identity.driveExpired = true;
  await addEntry(page, 'Forum vélo', 'secret-velo');
  await page.getByRole('link', { name: 'Voir pourquoi' }).click();
  await expect(page.getByText('Google a retiré l’accès à Drive')).toBeVisible();
});

test('n’envoie rien vers un autre compte Google', async ({ browser }) => {
  const { page } = await firstDevice(browser);
  identity.user = { id: 2, name: 'Autre', email: 'autre@example.org', picture: null };
  const { writes } = identity;
  await addEntry(page, 'Banque Horizon', 'secret-fictif-1');
  await page.getByRole('link', { name: 'Voir pourquoi' }).click();
  await expect(page.getByText('relié à un autre compte Google que autre@example.org')).toBeVisible();
  expect(identity.writes).toBe(writes);
});

test('se déconnecte de Google et garde le coffre', async ({ browser }) => {
  const { page } = await firstDevice(browser);
  await page.getByLabel('Compte et réglages').click();
  await page.getByRole('button', { name: 'Se déconnecter de Google' }).click();
  await expect(page.getByText('Déconnecté de Google, aussi dans')).toBeVisible();
  await expect(page).toHaveURL('/coffre');
});

/** Tout ce que l'appareil garde, hors fichiers publics de l'application. */
const readDevice = (page: Page) =>
  page.evaluate(async () => {
    const database = await new Promise<IDBDatabase>((resolve) => {
      const request = indexedDB.open('vault');
      request.onsuccess = () => resolve(request.result);
    });
    const store = database.transaction('files').objectStore('files');
    const all = (request: IDBRequest) =>
      new Promise<any[]>((resolve) => (request.onsuccess = () => resolve(request.result)));
    const [keys, values] = await Promise.all([all(store.getAllKeys()), all(store.getAll())]);
    database.close();
    const web = JSON.stringify([{ ...localStorage }, { ...sessionStorage }]);
    return { keys, text: JSON.stringify(values) + web };
  });

async function deviceWithoutCopy(browser: Browser) {
  const device = await openDevice(browser);
  await device.page.getByLabel('Garder une copie sur cet appareil').uncheck();
  await device.page.getByRole('button', { name: 'Se connecter avec Google' }).click();
  return device;
}

async function expectNoVault(page: Page) {
  const { keys, text } = await readDevice(page);
  expect(keys).not.toContain('vault');
  expect(text).not.toContain('argon2id');
  expect(text).not.toContain(identity.document.data.content.data);
}

test('ne laisse rien du coffre sur un appareil sans copie', async ({ browser }) => {
  const first = await firstDevice(browser);
  await addEntry(first.page, 'Banque Horizon', 'secret-fictif-1');
  await synced(first.page);

  const { page, context } = await deviceWithoutCopy(browser);
  await unlock(page, masterPassword);
  await expect(row(page, 'Banque Horizon')).toBeVisible();
  await addEntry(page, 'Forum vélo', 'secret-velo');
  await synced(page);
  await expectNoVault(page);
  await page.getByRole('button', { name: 'Verrouiller le coffre' }).click();
  await expect(page.getByRole('button', { name: 'Déverrouiller' })).toBeVisible();
  await expectNoVault(page);

  // Après un rechargement, le coffre revient de Drive.
  await page.reload();
  await unlock(page, masterPassword);
  await expect(page.getByRole('listitem')).toHaveCount(2);
  await page.getByRole('button', { name: 'Verrouiller le coffre' }).click();

  // Sans réseau, il ne s'ouvre pas et l'application dit pourquoi.
  await context.unroute('http://localhost:3000/**');
  await context.route('http://localhost:3000/**', (route) => route.abort());
  await page.reload();
  await expect(page.getByText('La connexion à Nicolabz Identity a échoué.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Déverrouiller' })).toBeHidden();
  await context.unroute('http://localhost:3000/**');
  await identity.connect(context);
  await page.getByRole('button', { name: 'Récupérer le coffre' }).click();
  await unlock(page, masterPassword);
  await expect(page.getByRole('listitem')).toHaveCount(2);
});

test('crée un premier coffre sans copie locale', async ({ browser }) => {
  const { page } = await deviceWithoutCopy(browser);
  await fillNewVault(page);
  await synced(page);
  expect(identity.writes).toBe(1);
  await expectNoVault(page);
});

test('prévient avant de perdre un changement sans copie locale', async ({ browser }) => {
  const { page, context } = await deviceWithoutCopy(browser);
  await fillNewVault(page);
  await synced(page);
  await context.unroute('http://localhost:3000/**');
  await context.route('http://localhost:3000/**', (route) => route.abort());
  await addEntry(page, 'Forum vélo', 'secret-velo');
  await expect(
    page.getByRole('main').getByText('Des changements ne sont pas encore dans Drive.'),
  ).toBeVisible();
  const lock = page.getByRole('button', { name: 'Verrouiller le coffre' });
  await lock.click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('button', { name: 'Rester ouvert' }).click();
  await expect(row(page, 'Forum vélo')).toBeVisible();

  // Dès que l'envoi réussit, le verrouillage demandé se fait tout seul.
  await lock.click();
  await expect(dialog).toBeVisible();
  await context.unroute('http://localhost:3000/**');
  await identity.connect(context, true);
  await page.evaluate(() => window.dispatchEvent(new Event('online')));
  await expect(page).toHaveURL('/verrou');
  await unlock(page, masterPassword);
  await expect(row(page, 'Forum vélo')).toBeVisible();
});

test('se reconnecte dans un autre onglet sans perdre un changement non copié', async ({ browser }) => {
  const { page, context, session } = await deviceWithoutCopy(browser);
  await fillNewVault(page);
  await synced(page);
  session.signedIn = false;
  await addEntry(page, 'Forum vélo', 'secret-velo');
  await page.getByRole('link', { name: 'Voir pourquoi' }).click();
  const opening = context.waitForEvent('page');
  await page.getByRole('button', { name: 'Se reconnecter à Google' }).click();
  const tab = await opening;
  await expect(tab.getByRole('heading', { level: 1 })).toHaveText('Coffre verrouillé');
  await tab.close();
  await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
  await expect(page.getByRole('main').getByText(/^Synchronisé le/)).toBeVisible();
  expect(identity.writes).toBe(2);
});

test('change le choix de la copie dans les réglages', async ({ browser }) => {
  const { page, context } = await firstDevice(browser);
  await addEntry(page, 'Banque Horizon', 'secret-fictif-1');
  await synced(page);
  await page.getByLabel('Compte et réglages').click();
  await page.getByRole('link', { name: 'Réglages' }).click();
  const choice = page.getByRole('switch', { name: 'Garder une copie sur cet appareil' });
  await expect(choice).toBeChecked();

  // Hors ligne, Drive ne confirme rien : la copie doit rester.
  await context.unroute('http://localhost:3000/**');
  await context.route('http://localhost:3000/**', (route) => route.abort());
  await choice.click();
  await expect(page.getByText('La copie est gardée')).toBeVisible();
  await expect(choice).toBeChecked();
  expect((await readDevice(page)).keys).toContain('vault');

  await context.unroute('http://localhost:3000/**');
  await identity.connect(context, true);
  await choice.click();
  await expect(page.getByText('Copie effacée.')).toBeVisible();
  await expect(choice).not.toBeChecked();
  await expectNoVault(page);

  await choice.click();
  await expect(page.getByText('Le coffre reste maintenant')).toBeVisible();
  await page.reload();
  await unlock(page, masterPassword);
  await expect(row(page, 'Banque Horizon')).toBeVisible();
});

test('dit au verrouillage automatique que des changements sont perdus', async ({ browser }) => {
  const { page, context } = await deviceWithoutCopy(browser);
  await fillNewVault(page);
  await synced(page);
  await context.unroute('http://localhost:3000/**');
  await context.route('http://localhost:3000/**', (route) => route.abort());
  await addEntry(page, 'Forum vélo', 'secret-velo');
  await expect(
    page.getByRole('main').getByText('Des changements ne sont pas encore dans Drive.'),
  ).toBeVisible();
  await page.clock.install();
  await page.getByRole('heading', { level: 1 }).click();
  await page.clock.runFor(5 * 60_000);
  await expect(page).toHaveURL('/verrou');
  await expect(page.getByText('Des changements non envoyés à Drive ont été perdus.')).toBeVisible();
});

test('respecte le refus de la copie après une première connexion abandonnée', async ({ browser }) => {
  const { page } = await openDevice(browser);
  await page.getByRole('button', { name: 'Se connecter avec Google' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Créer ton coffre');
  await page.reload();
  await page.getByLabel('Garder une copie sur cet appareil').uncheck();
  await page.getByRole('button', { name: 'Se connecter avec Google' }).click();
  await fillNewVault(page);
  await synced(page);
  await expectNoVault(page);
});

const status = (page: Page) => page.getByRole('banner').getByRole('status');

test('montre la photo du compte et son état dans l’en-tête', async ({ browser }) => {
  const picture = 'https://lh3.googleusercontent.com/a/exemple=s96-c';
  identity.user = { ...identity.user, picture };
  const { page, context } = await openDevice(browser);
  await page.setViewportSize({ width: 360, height: 640 });
  await context.route(picture, (route) =>
    route.fulfill({
      contentType: 'image/svg+xml',
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="96" height="96"><rect width="96" height="96" fill="#3a7"/></svg>',
    }),
  );
  await page.getByRole('button', { name: 'Se connecter avec Google' }).click();
  await fillNewVault(page);
  await expect(status(page)).toHaveText('Synchronisé');
  await expect(page.locator('.nz-avatar img')).toHaveJSProperty('naturalWidth', 96);

  identity.driveExpired = true;
  await addEntry(page, 'Banque Horizon', 'secret-fictif-1');
  await expect(status(page)).toHaveText('Drive à réautoriser');
  await expect(status(page)).toBeVisible();
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBe(0);
});

test('garde l’initiale quand la photo du compte ne se charge pas', async ({ browser }) => {
  const picture = 'https://lh3.googleusercontent.com/a/absente=s96-c';
  identity.user = { ...identity.user, picture };
  const { page, context } = await openDevice(browser);
  await context.route(picture, (route) => route.abort());
  await page.getByRole('button', { name: 'Se connecter avec Google' }).click();
  await fillNewVault(page);
  await expect(page.locator('.nz-avatar img')).toHaveAttribute('hidden');
  await expect(page.locator('.nz-avatar')).toContainText('C');
});
