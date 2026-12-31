import { VaultContent } from './vault-content';

/** Base 32 de Crockford : sans I, L, O ni U, faciles à confondre une fois écrits à la main. */
const alphabet = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
/** Chaque caractère porte 5 bits, soit 140 bits : impossible à deviner. */
export const recoveryKeyLength = 28;

/** Écrit une clé à partir d'octets aléatoires, un par caractère. */
export function encodeRecoveryKey(bytes: Uint8Array) {
  return Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join('');
}

/** Groupes de quatre, plus simples à recopier. */
export function formatRecoveryKey(key: string) {
  return key.match(/.{1,4}/g)?.join('-') ?? '';
}

/** Retrouve la clé d'origine malgré les minuscules, les séparateurs et les lettres confondues. */
export function readRecoveryKey(text: string) {
  return text
    .toUpperCase()
    .replace(/[^0-9A-Z]/g, '')
    .replace(/O/g, '0')
    .replace(/[IL]/g, '1');
}

/** Retient que la clé a été recopiée hors de Vault, ce qui arrête le rappel. */
export function markRecoveryNoted(content: VaultContent, now: string): VaultContent {
  if (!content.recovery || content.recovery.notedAt) return content;
  return { ...content, recovery: { ...content.recovery, notedAt: now } };
}
