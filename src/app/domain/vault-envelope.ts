import { VaultError } from './vault-error';

export interface KeyDerivationParameters {
  readonly memoryKiB: number;
  readonly iterations: number;
}

export interface EncryptedBlock {
  readonly iv: string;
  readonly data: string;
}

/**
 * Fichier du coffre, le seul contenu qui quitte la mémoire. Les octets sont en base64.
 * Le mot de passe maître donne une clé qui ouvre `key` ; `key` contient la clé qui ouvre `content`.
 */
export interface VaultEnvelope {
  readonly format: 'vault';
  /** 2 si le contenu a des liens : une version de Vault qui les ignore refuse alors le fichier. */
  readonly version: 1 | 2;
  readonly kdf: KeyDerivationParameters & { readonly name: 'argon2id'; readonly salt: string };
  readonly key: EncryptedBlock;
  readonly content: EncryptedBlock;
}

/** Reconnaît une version du fichier sans l'ouvrir : chaque IV ne sert qu'une fois. */
export interface FileMark {
  readonly key: string;
  readonly content: string;
}

export function markOf(envelope: VaultEnvelope): FileMark {
  return { key: envelope.key.iv, content: envelope.content.iv };
}

/** Vérifie un fichier lu avant toute opération. Il peut avoir été abîmé ou modifié. */
export function parseEnvelope(value: unknown): VaultEnvelope {
  if (!isRecord(value) || value['format'] !== 'vault') throw new VaultError('damaged');
  if (typeof value['version'] === 'number' && value['version'] > 2) throw new VaultError('unsupported');
  const { version, kdf, key, content } = value;
  if ((version !== 1 && version !== 2) || !isKdf(kdf) || !isBlock(key) || !isBlock(content)) {
    throw new VaultError('damaged');
  }
  return { format: 'vault', version, kdf, key, content };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null;
}

function isBase64(value: unknown): value is string {
  return typeof value === 'string' && value.length % 4 === 0 && /^[A-Za-z0-9+/]+={0,2}$/.test(value);
}

function isBlock(value: unknown): value is EncryptedBlock {
  return isRecord(value) && isBase64(value['iv']) && isBase64(value['data']);
}

// Les bornes évitent qu'un fichier modifié bloque l'appareil ou demande un calcul trop faible.
function isKdf(value: unknown): value is VaultEnvelope['kdf'] {
  return (
    isRecord(value) &&
    value['name'] === 'argon2id' &&
    isBase64(value['salt']) &&
    isIntegerBetween(value['memoryKiB'], 19 * 1024, 256 * 1024) &&
    isIntegerBetween(value['iterations'], 2, 10)
  );
}

function isIntegerBetween(value: unknown, minimum: number, maximum: number) {
  return Number.isInteger(value) && (value as number) >= minimum && (value as number) <= maximum;
}
