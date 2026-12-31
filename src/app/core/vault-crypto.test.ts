import { describe, expect, it } from 'vitest';
import { VaultEnvelope } from '../domain/vault-envelope';
import { emptyContent, saveEntry } from '../domain/vault-content';
import { deriveWithArgon2 } from './argon2';
import oldFile from '../../../e2e/fixtures/vault-without-recovery.json';
import {
  createVault,
  ensureRecovery,
  openVault,
  openWithRecoveryKey,
  updateVault,
} from './vault-crypto';

function contentWith(title: string) {
  const draft = {
    title,
    login: '',
    password: 'fictif',
    site: '',
    category: 'Perso',
    notes: '',
  } as const;
  return saveEntry(emptyContent, title, { ...draft, favorite: false }, '2026-12-29T10:00:00.000Z');
}

const password = 'tilleul-fictif-42';
const content = contentWith('fictif-1');
const vault = await createVault(password, content, deriveWithArgon2);
const file = vault.envelope;

const open = (envelope: unknown, attempt = password) => openVault(attempt, envelope, deriveWithArgon2);

/** Change un octet, au milieu des données. */
function damage(text: string) {
  const middle = Math.floor(text.length / 2);
  return text.slice(0, middle) + (text[middle] === 'A' ? 'B' : 'A') + text.slice(middle + 1);
}

describe('coffre chiffré', () => {
  it('rend le contenu avec le bon mot de passe, après un passage en JSON', async () => {
    expect((await open(JSON.parse(JSON.stringify(file)))).content).toEqual(vault.content);
  });

  it('refuse un mauvais mot de passe', async () => {
    await expect(open(file, 'tilleul-fictif-43')).rejects.toMatchObject({ code: 'wrong-password' });
  });

  it('accepte les deux codages d’une même lettre accentuée', async () => {
    const accented = await createVault('forêt-fictive-é'.normalize('NFC'), content, deriveWithArgon2);
    expect((await open(accented.envelope, 'forêt-fictive-é'.normalize('NFD'))).content).toEqual(
      accented.content,
    );
  });

  it('refuse un contenu modifié', async () => {
    for (const changed of [
      { ...file.content, data: damage(file.content.data) },
      { ...file.content, iv: damage(file.content.iv) },
      file.key,
    ]) {
      await expect(open({ ...file, content: changed })).rejects.toMatchObject({ code: 'damaged' });
    }
  });

  it('refuse une clé, un sel ou des réglages modifiés', async () => {
    const changes: Partial<VaultEnvelope>[] = [
      { key: { ...file.key, data: damage(file.key.data) } },
      { kdf: { ...file.kdf, salt: damage(file.kdf.salt) } },
      { kdf: { ...file.kdf, iterations: 2 } },
    ];
    for (const change of changes) {
      await expect(open({ ...file, ...change })).rejects.toMatchObject({ code: 'wrong-password' });
    }
  });

  it('refuse le contenu d’un autre coffre', async () => {
    const other = await createVault(password, content, deriveWithArgon2);
    await expect(open({ ...file, content: other.envelope.content })).rejects.toMatchObject({
      code: 'damaged',
    });
  });

  it('rechiffre avec un nouvel IV à chaque enregistrement', async () => {
    const next = contentWith('fictif-2');
    const first = await updateVault(vault, next);
    const second = await updateVault(first, next);
    expect(new Set([file, first.envelope, second.envelope].map((e) => e.content.iv)).size).toBe(3);
    expect(first.envelope.content.data).not.toBe(second.envelope.content.data);
    expect((await open(second.envelope)).content).toEqual(next);
  });

  it('s’ouvre avec sa clé de secours, même mal recopiée', async () => {
    const { key } = vault.content.recovery!;
    expect(key).toMatch(/^[0-9A-HJKMNP-TV-Z]{28}$/);
    const written = ` ${key.toLowerCase().replace(/0/g, 'o').replace(/1/g, 'l')} `;
    const opened = await openWithRecoveryKey(written, file, deriveWithArgon2);
    expect(opened.content).toEqual(vault.content);
    const wrong = (key[0] === 'A' ? 'B' : 'A') + key.slice(1);
    for (const attempt of ['', wrong, password]) {
      await expect(openWithRecoveryKey(attempt, file, deriveWithArgon2)).rejects.toMatchObject({
        code: 'wrong-recovery-key',
      });
    }
  });

  it('ouvre un coffre créé avant la clé de secours, puis lui en donne une', async () => {
    const old = await open(oldFile);
    expect(old.content.entries[0].title).toBe('Banque fictive');
    expect(old.content.recovery).toBeNull();
    await expect(openWithRecoveryKey('A', oldFile, deriveWithArgon2)).rejects.toMatchObject({
      code: 'no-recovery-key',
    });

    const [first, second] = [
      await ensureRecovery(password, old, deriveWithArgon2),
      await ensureRecovery(password, old, deriveWithArgon2),
    ];
    const { key } = first.content.recovery!;
    // Deux appareils hors ligne doivent donner la même clé.
    expect(second.content.recovery!.key).toBe(key);
    expect(first.envelope.version).toBe(3);
    const opened = await openWithRecoveryKey(key, first.envelope, deriveWithArgon2);
    expect(opened.content.entries).toEqual(old.content.entries);
    expect((await open(first.envelope)).content).toEqual(first.content);
  });

  it('garde une clé impossible à extraire', () => {
    expect(vault.key.extractable).toBe(false);
  });
});
