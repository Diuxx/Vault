import { describe, expect, it } from 'vitest';
import { parseEnvelope } from './vault-envelope';

const block = { iv: 'AAAA', data: 'AAAA' };
const kdf = { name: 'argon2id', memoryKiB: 65536, iterations: 3, salt: 'AAAA' };
const file = { format: 'vault', version: 1, kdf, key: block, content: block };

describe('parseEnvelope', () => {
  it('accepte un fichier valide', () => {
    expect(parseEnvelope(file)).toEqual(file);
  });

  it('signale un format plus récent', () => {
    expect(() => parseEnvelope({ ...file, version: 4 })).toThrow(
      expect.objectContaining({ code: 'unsupported' }),
    );
  });

  it('ignore une clé de secours abîmée, sans refuser le fichier', () => {
    expect(parseEnvelope({ ...file, version: 3, recovery: block }).recovery).toEqual(block);
    expect(parseEnvelope({ ...file, version: 3, recovery: 'x' })).toEqual({ ...file, version: 3 });
  });

  it.each([
    undefined,
    null,
    'texte',
    {},
    { ...file, format: 'autre' },
    { ...file, version: '1' },
    { ...file, key: undefined },
    { ...file, content: { iv: 'AAAA', data: 'pas du base64' } },
    { ...file, kdf: { ...kdf, name: 'pbkdf2' } },
    { ...file, kdf: { ...kdf, memoryKiB: 1024 } },
    { ...file, kdf: { ...kdf, memoryKiB: 4194304 } },
    { ...file, kdf: { ...kdf, iterations: 1000 } },
    { ...file, kdf: { ...kdf, iterations: 2.5 } },
  ])('refuse un fichier invalide (%#)', (value) => {
    expect(() => parseEnvelope(value)).toThrow(expect.objectContaining({ code: 'damaged' }));
  });
});
