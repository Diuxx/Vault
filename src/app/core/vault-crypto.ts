import { parseContent, VaultContent } from '../domain/vault-content';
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

/** Chiffre un contenu avec un nouveau sel et une nouvelle clé de coffre. */
export async function createVault(
  password: string,
  content: VaultContent,
  deriveKey: DeriveKey,
): Promise<OpenedVault> {
  const salt = randomBytes(16);
  const vaultKey = randomBytes(32);
  const passwordKey = await importKey(await deriveKey(password, salt, defaultParameters));
  const wrappedKey = await encrypt(passwordKey, vaultKey, 'key');
  const key = await importKey(vaultKey);
  const envelope: VaultEnvelope = {
    format: 'vault',
    version: versionFor(content),
    kdf: { name: 'argon2id', ...defaultParameters, salt: toBase64(salt) },
    key: wrappedKey,
    content: await encryptContent(key, content),
  };
  return { envelope, key, content };
}

export async function openVault(
  password: string,
  file: unknown,
  deriveKey: DeriveKey,
): Promise<OpenedVault> {
  const envelope = parseEnvelope(file);
  const passwordKey = await importKey(
    await deriveKey(password, fromBase64(envelope.kdf.salt), envelope.kdf),
  );
  const vaultKey = await decrypt(passwordKey, envelope.key, 'key', 'wrong-password');
  const key = await importKey(vaultKey);
  return { envelope, key, content: await decryptContent(key, envelope) };
}

/** Relit un fichier du même coffre, sans redemander le mot de passe maître. */
export async function reopenVault(key: CryptoKey, file: unknown): Promise<OpenedVault> {
  const envelope = parseEnvelope(file);
  return { envelope, key, content: await decryptContent(key, envelope) };
}

/** Rechiffre le contenu modifié, sans redemander le mot de passe maître. */
export async function updateVault(vault: OpenedVault, content: VaultContent): Promise<OpenedVault> {
  const encrypted = await encryptContent(vault.key, content);
  const envelope = { ...vault.envelope, version: versionFor(content), content: encrypted };
  return { envelope, key: vault.key, content };
}

/** Sans lien, le fichier reste lisible par les versions de Vault d'avant le menu Warez. */
function versionFor(content: VaultContent): VaultEnvelope['version'] {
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
function algorithm(iv: Bytes, usage: 'key' | 'content') {
  return { name: 'AES-GCM', iv, additionalData: new TextEncoder().encode(`vault:1:${usage}`) };
}

function encryptContent(key: CryptoKey, content: VaultContent) {
  return encrypt(key, new TextEncoder().encode(JSON.stringify(content)), 'content');
}

async function encrypt(key: CryptoKey, data: Bytes, usage: 'key' | 'content'): Promise<EncryptedBlock> {
  // AES-GCM perd sa sécurité si un IV sert deux fois avec la même clé.
  const iv = randomBytes(12);
  const encrypted = await crypto.subtle.encrypt(algorithm(iv, usage), key, data);
  return { iv: toBase64(iv), data: toBase64(new Uint8Array(encrypted)) };
}

async function decrypt(
  key: CryptoKey,
  block: EncryptedBlock,
  usage: 'key' | 'content',
  failure: 'wrong-password' | 'damaged',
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
