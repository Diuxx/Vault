import { isSameContent, mergeContents } from '../domain/merge';
import { FileMark, markOf, parseEnvelope } from '../domain/vault-envelope';
import { VaultError } from '../domain/vault-error';
import { DeriveKey } from './argon2';
import { OpenedVault, openVault, reopenVault, updateVault } from './vault-crypto';

export interface Reconciliation {
  /** Coffre à garder sur l'appareil. */
  readonly vault: OpenedVault;
  /** Vrai si Drive doit recevoir ce coffre. */
  readonly push: boolean;
  /** Vrai si les deux côtés avaient des changements à réunir. */
  readonly merged: boolean;
}

/**
 * Réunit le coffre ouvert et le fichier lu dans Drive. `base` est le dernier fichier commun aux deux.
 * `password` ouvre le fichier de Drive quand sa clé n'est pas celle de cet appareil.
 */
export async function reconcile(
  local: OpenedVault,
  file: unknown,
  base: FileMark | null,
  deriveKey: DeriveKey,
  password?: string,
): Promise<Reconciliation> {
  const envelope = parseEnvelope(file);
  const remoteMark = markOf(envelope);
  const localMark = markOf(local.envelope);
  if (isSameMark(remoteMark, localMark)) return { vault: local, push: false, merged: false };
  if (base && isSameMark(remoteMark, base)) return { vault: local, push: true, merged: false };

  let remote: OpenedVault;
  const sameKey = remoteMark.key === localMark.key;
  if (sameKey) remote = await reopenVault(local.key, envelope);
  else if (password === undefined) throw new VaultError('other-password');
  else remote = await openVault(password, envelope, deriveKey);

  const content = mergeContents(local.content, remote.content);
  // Le mot de passe maître de Drive l'emporte, sauf si seul cet appareil l'a changé depuis la base.
  const keptKey = !sameKey && base?.key === remoteMark.key ? local : remote;
  const vault = isSameContent(content, keptKey.content) ? keptKey : await updateVault(keptKey, content);
  return {
    vault,
    push: !isSameMark(markOf(vault.envelope), remoteMark),
    merged: !isSameContent(content, local.content) && !isSameContent(content, remote.content),
  };
}

export function isSameMark(a: FileMark | null, b: FileMark | null) {
  return a?.key === b?.key && a?.content === b?.content;
}
