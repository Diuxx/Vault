import { Injector } from '@angular/core';
import { beforeEach, describe, expect, it } from 'vitest';
import { VaultEnvelope } from '../domain/vault-envelope';
import { DeriveKey } from './argon2';
import { DERIVE_KEY } from './key-derivation';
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
  async read() {
    return this.file;
  }
  async replace(_previous: VaultEnvelope | null, next: VaultEnvelope) {
    this.file = next;
    this.onReplace();
  }
}

let storage: MemoryStorage;
let session: VaultSession;

beforeEach(async () => {
  storage = new MemoryStorage();
  const injector = Injector.create({
    providers: [
      { provide: VaultSession },
      { provide: VaultStorage, useValue: storage },
      { provide: DERIVE_KEY, useValue: deriveQuickly },
    ],
  });
  session = injector.get(VaultSession);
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
});
