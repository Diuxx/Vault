import { describe, expect, it } from 'vitest';
import { VaultEnvelope } from '../domain/vault-envelope';
import { emptyContent, saveEntry } from '../domain/vault-content';
import { deriveWithArgon2 } from './argon2';
import { createVault, openVault, updateVault } from './vault-crypto';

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
    expect((await open(JSON.parse(JSON.stringify(file)))).content).toEqual(content);
  });

  it('refuse un mauvais mot de passe', async () => {
    await expect(open(file, 'tilleul-fictif-43')).rejects.toMatchObject({ code: 'wrong-password' });
  });

  it('accepte les deux codages d’une même lettre accentuée', async () => {
    const accented = await createVault('forêt-fictive-é'.normalize('NFC'), content, deriveWithArgon2);
    expect((await open(accented.envelope, 'forêt-fictive-é'.normalize('NFD'))).content).toEqual(content);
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

  it('garde une clé impossible à extraire', () => {
    expect(vault.key.extractable).toBe(false);
  });
});
