import { encodeRecoveryKey, readRecoveryKey, recoveryKeyLength } from '../domain/recovery-key';
import { parseContent, RecoveryKey, VaultContent } from '../domain/vault-content';
import {
  EncryptedBlock,
  KeyDerivationParameters,
  parseEnvelope,
  VaultEnvelope,
} from '../domain/vault-envelope';
import { VaultError } from '../domain/vault-error';
import { Bytes, DeriveKey } from './argon2';

/** Réglages des nouveaux coffres. Ils sont écrits dans le fichier : les changer n'en casse aucun. */
const defaultParameters: KeyDerivationParameters = { memoryKiB: 64 * 1024, iterations: 3 };

/** Coffre ouvert. Il ne vit qu'en mémoire. */
export interface OpenedVault {
  readonly envelope: VaultEnvelope;
  readonly key: CryptoKey;
  readonly content: VaultContent;
}

type BlockUsage = 'key' | 'recovery' | 'content';

/** Chiffre un contenu avec un nouveau sel et une nouvelle clé de coffre. La clé de secours reste la même. */
export async function createVault(
  password: string,
  content: VaultContent,
  deriveKey: DeriveKey,
): Promise<OpenedVault> {
  const salt = randomBytes(16);
  const vaultKey = randomBytes(32);
  const passwordKey = await importKey(await deriveKey(password, salt, defaultParameters));
  const kdf = { name: 'argon2id', ...defaultParameters, salt: toBase64(salt) } as const;
  const recovery = await createRecovery(vaultKey, kdf, content.recovery, deriveKey);
  const complete = { ...content, recovery };
  const key = await importKey(vaultKey);
  const envelope: VaultEnvelope = {
    format: 'vault',
    version: versionFor(complete),
    kdf,
    key: await encrypt(passwordKey, vaultKey, 'key'),
    recovery: recovery.block,
    content: await encryptContent(key, complete),
  };
  return { envelope, key, content: complete };
}

export async function openVault(
  password: string,
  file: unknown,
  deriveKey: DeriveKey,
): Promise<OpenedVault> {
  const envelope = parseEnvelope(file);
  return reopenVault(await importKey(await unwrapWithPassword(password, envelope, deriveKey)), envelope);
}

/** Ouvre un coffre dont le mot de passe maître est oublié. */
export async function openWithRecoveryKey(
  recoveryKey: string,
  file: unknown,
  deriveKey: DeriveKey,
): Promise<OpenedVault> {
  const envelope = parseEnvelope(file);
  if (!envelope.recovery) throw new VaultError('no-recovery-key');
  const key = readRecoveryKey(recoveryKey);
  if (key.length !== recoveryKeyLength) throw new VaultError('wrong-recovery-key');
  const unwrappingKey = await deriveFrom(key, envelope.kdf, deriveKey);
  const vaultKey = await decrypt(unwrappingKey, envelope.recovery, 'recovery', 'wrong-recovery-key');
  return reopenVault(await importKey(vaultKey), envelope);
}

/** Donne une clé de secours à un coffre créé avant elle. Renvoie `vault` tel quel s'il en a une. */
export async function ensureRecovery(
  password: string,
  vault: OpenedVault,
  deriveKey: DeriveKey,
): Promise<OpenedVault> {
  if (vault.content.recovery) return vault;
  const vaultKey = await unwrapWithPassword(password, vault.envelope, deriveKey);
  const recovery = await createRecovery(vaultKey, vault.envelope.kdf, null, deriveKey);
  return updateVault(vault, { ...vault.content, recovery });
}

/** Relit un fichier du même coffre, sans redemander le mot de passe maître. */
export async function reopenVault(key: CryptoKey, file: unknown): Promise<OpenedVault> {
  const envelope = parseEnvelope(file);
  const content = await decryptContent(key, envelope);
  return { envelope: withRecoveryOf(content, envelope), key, content };
}

/** Rechiffre le contenu modifié, sans redemander le mot de passe maître. */
export async function updateVault(vault: OpenedVault, content: VaultContent): Promise<OpenedVault> {
  const encrypted = await encryptContent(vault.key, content);
  const envelope = { ...vault.envelope, version: versionFor(content), content: encrypted };
  return { envelope: withRecoveryOf(content, envelope), key: vault.key, content };
}

/** Le contenu fait foi, car il est authentifié : la copie du fichier peut être abîmée ou dépassée. */
function withRecoveryOf(content: VaultContent, envelope: VaultEnvelope): VaultEnvelope {
  return content.recovery ? { ...envelope, recovery: content.recovery.block } : envelope;
}

/**
 * Chiffre la clé du coffre avec `previous`, ou avec une nouvelle clé de secours. Celle-ci est calculée
 * depuis la clé du coffre : deux appareils hors ligne donnent ainsi la même, et celle qui est déjà
 * écrite sur papier reste bonne après leur réunion.
 */
async function createRecovery(
  vaultKey: Bytes,
  kdf: VaultEnvelope['kdf'],
  previous: RecoveryKey | null,
  deriveKey: DeriveKey,
): Promise<RecoveryKey> {
  const key = previous?.key ?? (await computeRecoveryKey(vaultKey));
  const wrappingKey = await deriveFrom(key, kdf, deriveKey);
  const block = await encrypt(wrappingKey, vaultKey, 'recovery');
  return { key, block, notedAt: previous?.notedAt ?? null };
}

async function computeRecoveryKey(vaultKey: Bytes) {
  const source = await crypto.subtle.importKey('raw', vaultKey, 'HKDF', false, ['deriveBits']);
  const info = new TextEncoder().encode('vault:1:recovery-key');
  const parameters = { name: 'HKDF', hash: 'SHA-256', salt: new Uint8Array(), info };
  const bits = await crypto.subtle.deriveBits(parameters, source, recoveryKeyLength * 8);
  return encodeRecoveryKey(new Uint8Array(bits));
}

async function unwrapWithPassword(password: string, envelope: VaultEnvelope, deriveKey: DeriveKey) {
  const passwordKey = await deriveFrom(password, envelope.kdf, deriveKey);
  return decrypt(passwordKey, envelope.key, 'key', 'wrong-password');
}

async function deriveFrom(secret: string, kdf: VaultEnvelope['kdf'], deriveKey: DeriveKey) {
  return importKey(await deriveKey(secret, fromBase64(kdf.salt), kdf));
}

/** Chaque nouveauté du contenu demande une version de Vault qui la connaît. */
function versionFor(content: VaultContent): VaultEnvelope['version'] {
  if (content.recovery) return 3;
  return content.links.length || content.folders.length ? 2 : 1;
}

async function decryptContent(key: CryptoKey, envelope: VaultEnvelope) {
  const bytes = await decrypt(key, envelope.content, 'content', 'damaged');
  const content = parseContent(JSON.parse(new TextDecoder().decode(bytes)));
  if (!content) throw new VaultError('damaged');
  return content;
}

function importKey(bytes: Bytes) {
  return crypto.subtle.importKey('raw', bytes, 'AES-GCM', false, ['encrypt', 'decrypt']);
}

// L'usage est authentifié avec les données : un bloc ne peut pas prendre la place de l'autre.
function algorithm(iv: Bytes, usage: BlockUsage) {
  return { name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(`vault:1:${usage}`) };
}

function encryptContent(key: CryptoKey, content: VaultContent) {
  return encrypt(key, new TextEncoder().encode(JSON.stringify(content)), 'content');
}

async function encrypt(key: CryptoKey, data: Bytes, usage: BlockUsage): Promise<EncryptedBlock> {
  // AES-GCM perd sa sécurité si un IV sert deux fois avec la même clé.
  const iv = randomBytes(12);
  const encrypted = await crypto.subtle.encrypt(algorithm(iv, usage), key, data);
  return { iv: toBase64(iv), data: toBase64(new Uint8Array(encrypted)) };
}

async function decrypt(
  key: CryptoKey,
  block: EncryptedBlock,
  usage: BlockUsage,
  failure: 'wrong-password' | 'wrong-recovery-key' | 'damaged',
) {
  try {
    const iv = fromBase64(block.iv);
    return new Uint8Array(
      await crypto.subtle.decrypt(algorithm(iv, usage), key, fromBase64(block.data)),
    );
  } catch {
    throw new VaultError(failure);
  }
}

function randomBytes(length: number): Bytes {
  return crypto.getRandomValues(new Uint8Array(length));
}

function toBase64(bytes: Bytes) {
  let binary = '';
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

function fromBase64(text: string): Bytes {
  return Uint8Array.from(atob(text), (character) => character.charCodeAt(0));
}
