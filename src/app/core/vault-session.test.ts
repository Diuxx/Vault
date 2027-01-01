import { Injector } from '@angular/core';
import { beforeEach, describe, expect, it } from 'vitest';
import { VaultEnvelope } from '../domain/vault-envelope';
import { deleteEntry, emptyContent, saveEntry } from '../domain/vault-content';
import { markRecoveryNoted } from '../domain/recovery-key';
import { saveLink } from '../domain/links';
import { VaultError } from '../domain/vault-error';
import { DeriveKey } from './argon2';
import { DERIVE_KEY } from './key-derivation';
import { openWithRecoveryKey, reopenVault } from './vault-crypto';
import { VaultSession } from './vault-session';
import { VaultStorage } from './vault-storage';

const password = 'tilleul-fictif-42';
const nextPassword = 'sapin-fictif-1234';

// Argon2id a ses propres tests : ici, une dérivation instantanée suffit.
const deriveQuickly: DeriveKey = async (text, salt) =>
  new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text + salt)));

class MemoryStorage {
  file: VaultEnvelope | undefined;
  onReplace = () => {};
  forgetMemory() {}
  async read() {
    return this.file;
  }
  async replace(previous: VaultEnvelope | null, next: VaultEnvelope) {
    if (this.file?.content.iv !== previous?.content.iv) throw new VaultError('changed-elsewhere');
    this.file = next;
    this.onReplace();
  }
}

let storage: MemoryStorage;
let session: VaultSession;

/** Une session par onglet, sur le même stockage. */
function openTab() {
  return Injector.create({
    providers: [
      { provide: VaultSession },
      { provide: VaultStorage, useValue: storage },
      { provide: DERIVE_KEY, useValue: deriveQuickly },
    ],
  }).get(VaultSession);
}

const draft = {
  title: 'Banque fictive',
  login: 'camille',
  password: 'fictif-1',
  site: '',
  category: 'Argent',
  notes: '',
  favorite: false,
} as const;
const add = (id: string) => (content: typeof emptyContent) =>
  saveEntry(content, id, draft, '2026-12-29T10:00:00.000Z');
const ids = (tab: VaultSession) => tab.content().entries.map((entry) => entry.id);

/** Verrouille un coffre d'avant la clé de secours, avec l'entrée « a ». */
async function withoutRecovery() {
  await session.update((content) => ({ ...add('a')(content), recovery: null }));
  const file = session.envelope()!;
  session.lock();
  return file;
}

beforeEach(async () => {
  storage = new MemoryStorage();
  session = openTab();
  await session.create(password);
});

describe('VaultSession', () => {
  it('verrouille puis rouvre', async () => {
    expect(session.unlocked()).toBe(true);
    session.lock();
    expect(session.unlocked()).toBe(false);
    await expect(session.unlock(nextPassword)).rejects.toMatchObject({ code: 'wrong-password' });
    expect(session.unlocked()).toBe(false);
    await session.unlock(password);
    expect(session.unlocked()).toBe(true);
  });

  it('vérifie le mot de passe maître sans fermer le coffre', async () => {
    await expect(session.checkMasterPassword(password)).resolves.toBeUndefined();
    await expect(session.checkMasterPassword('autre')).rejects.toMatchObject({ code: 'wrong-password' });
    expect(session.unlocked()).toBe(true);
    session.lock();
    await expect(session.checkMasterPassword(password)).rejects.toMatchObject({ code: 'locked' });
  });

  it('garde les liens après un verrouillage', async () => {
    const link = {
      title: 'Forum',
      url: 'https://forum.example/',
      note: '',
      folderId: null,
      locked: true,
    };
    await session.update((content) => saveLink(content, 'l', link, '2026-12-29T10:00:00.000Z'));
    expect(storage.file?.version).toBe(3);
    session.lock();
    await session.unlock(password);
    expect(session.content().links).toMatchObject([link]);
  });

  it('exige le mot de passe actuel pour le changer', async () => {
    const before = storage.file;
    await expect(session.changeMasterPassword('autre', nextPassword)).rejects.toMatchObject({
      code: 'wrong-password',
    });
    expect(storage.file).toBe(before);
  });

  it('remplace l’ancien mot de passe', async () => {
    await session.changeMasterPassword(password, nextPassword);
    session.lock();
    await expect(session.unlock(password)).rejects.toMatchObject({ code: 'wrong-password' });
    await session.unlock(nextPassword);
    expect(session.unlocked()).toBe(true);
  });

  it('reste verrouillé si on verrouille pendant le changement', async () => {
    storage.onReplace = () => session.lock();
    await session.changeMasterPassword(password, nextPassword);
    expect(session.unlocked()).toBe(false);
  });

  it('garde les entrées après un verrouillage, et vide la mémoire entre-temps', async () => {
    await session.update(add('a'));
    session.lock();
    expect(session.content()).toEqual(emptyContent);
    await session.unlock(password);
    expect(ids(session)).toEqual(['a']);
  });

  it('enchaîne deux changements simultanés sans en perdre', async () => {
    await Promise.all([session.update(add('a')), session.update(add('b'))]);
    expect(ids(session)).toEqual(['a', 'b']);
  });

  it('reprend les entrées ajoutées dans un autre onglet', async () => {
    const other = openTab();
    await other.unlock(password);
    await other.update(add('a'));
    await session.update(add('b'));
    expect(ids(session)).toEqual(['a', 'b']);
  });

  it('refuse d’écrire si le mot de passe maître a changé dans un autre onglet', async () => {
    const other = openTab();
    await other.unlock(password);
    await other.changeMasterPassword(password, nextPassword);
    await expect(session.update(add('a'))).rejects.toMatchObject({ code: 'changed-elsewhere' });
  });

  it('n’enregistre rien une fois verrouillé, et continue après un échec', async () => {
    session.lock();
    const before = storage.file;
    await expect(session.update(add('a'))).rejects.toMatchObject({ code: 'locked' });
    expect(storage.file).toBe(before);
    await session.unlock(password);
    await session.update(add('a'));
    await session.update((content) => deleteEntry(content, 'a', '2026-12-29T11:00:00.000Z'));
    expect(ids(session)).toEqual([]);
    expect(session.content().deletions).toHaveLength(1);
  });

  it('rouvre avec la clé de secours et remplace le mot de passe oublié', async () => {
    await session.update(add('a'));
    await session.update((content) => markRecoveryNoted(content, '2026-12-31T10:00:00.000Z'));
    const { key } = session.content().recovery!;
    session.lock();
    const before = storage.file;
    await expect(session.recover('fausse-cle', nextPassword)).rejects.toMatchObject({
      code: 'wrong-recovery-key',
    });
    expect(storage.file).toBe(before);
    expect(session.unlocked()).toBe(false);

    await session.recover(key, nextPassword);
    expect(ids(session)).toEqual(['a']);
    session.lock();
    await expect(session.unlock(password)).rejects.toMatchObject({ code: 'wrong-password' });
    await session.unlock(nextPassword);
    expect(session.content().recovery).toMatchObject({ key, notedAt: '2026-12-31T10:00:00.000Z' });
  });

  it('garde la même clé de secours quand le mot de passe maître change', async () => {
    const { key } = session.content().recovery!;
    await session.changeMasterPassword(password, nextPassword);
    session.lock();
    await session.recover(key, password);
    expect(session.content().recovery!.key).toBe(key);
  });

  it('remplace une clé de secours compromise, et la clé du coffre avec elle', async () => {
    await session.update(add('a'));
    await session.update((content) => markRecoveryNoted(content, '2026-12-31T10:00:00.000Z'));
    const { key } = session.content().recovery!;
    const before = storage.file!;
    await expect(session.replaceRecoveryKey('autre')).rejects.toMatchObject({ code: 'wrong-password' });
    expect(storage.file).toBe(before);

    const stolen = await openWithRecoveryKey(key, before, deriveQuickly);
    await session.replaceRecoveryKey(password);
    const replaced = session.content().recovery!;
    expect(replaced.key).not.toBe(key);
    expect(replaced.notedAt).toBeNull();
    session.lock();
    await expect(session.recover(key, nextPassword)).rejects.toMatchObject({
      code: 'wrong-recovery-key',
    });
    await expect(reopenVault(stolen.key, storage.file)).rejects.toMatchObject({ code: 'damaged' });
    await session.unlock(password);
    expect(ids(session)).toEqual(['a']);
    expect(JSON.stringify(session.content())).not.toContain(key);
    session.lock();
    await session.recover(replaced.key, nextPassword);
    expect(ids(session)).toEqual(['a']);
  });

  it('rouvre un export avec la clé de secours sur un appareil vierge', async () => {
    await session.update(add('a'));
    const file = session.envelope()!;
    const { key } = session.content().recovery!;
    storage = new MemoryStorage();
    const blank = openTab();
    await blank.recover(key, nextPassword, file);
    expect(ids(blank)).toEqual(['a']);
  });

  it('donne une clé de secours à un ancien coffre, ou l’ouvre sans elle si l’écriture échoue', async () => {
    const { recovery: _, ...old } = await withoutRecovery();
    storage.file = old;
    const failing = storage.replace;
    storage.replace = async () => {
      throw new VaultError('changed-elsewhere');
    };
    await session.unlock(password);
    expect(session.unlocked()).toBe(true);
    expect(session.content().recovery).toBeNull();
    expect(storage.file).toBe(old);
    session.lock();

    storage.replace = failing;
    await session.unlock(password);
    const { key } = session.content().recovery!;
    session.lock();
    await session.recover(key, nextPassword);
    expect(ids(session)).toEqual(['a']);
  });

  it('garde sa clé de secours en restaurant un export', async () => {
    const file = session.envelope()!;
    storage = new MemoryStorage();
    const other = openTab();
    await other.create(nextPassword);
    const { recovery } = other.content();
    await other.restore(password, file);
    expect(other.content().recovery).toEqual(recovery);
  });

  it('restaure un export sur un appareil vierge, seulement avec son mot de passe', async () => {
    await session.update(add('a'));
    const file = session.envelope()!;
    storage = new MemoryStorage();
    const blank = openTab();
    await expect(blank.unlockWith(nextPassword, file, null)).rejects.toMatchObject({
      code: 'wrong-password',
    });
    expect(storage.file).toBeUndefined();
    await blank.unlockWith(password, file, null);
    expect(ids(blank)).toEqual(['a']);
    expect(storage.file).toEqual(file);
  });

  it('retrouve dans un export les entrées supprimées depuis', async () => {
    await session.update(add('a'));
    await session.update(add('b'));
    const file = session.envelope()!;
    await session.update((content) => deleteEntry(content, 'a', '2026-12-29T11:00:00.000Z'));
    await session.update(add('c'));
    await session.changeMasterPassword(password, nextPassword);
    expect(await session.restore(password, file)).toEqual({ entries: 1, links: 0 });
    expect(ids(session).sort()).toEqual(['a', 'b', 'c']);
    expect(session.content().deletions).toEqual([]);
  });
});
