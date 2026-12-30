import { isSameContent, mergeContents } from '../domain/merge';
import { FileMark, markOf, parseEnvelope, VaultEnvelope } from '../domain/vault-envelope';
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
  const sameKey = remoteMark.key === localMark.key;
  // Un IV identique avec d'autres données trahit un fichier abîmé ou modifié dans Drive.
  const intactKey = !sameKey || isSameHeader(envelope, local.envelope);
  if (isSameMark(remoteMark, localMark)) {
    const intact = intactKey && envelope.content.data === local.envelope.content.data;
    return { vault: local, push: !intact, merged: false };
  }
  if (base && isSameMark(remoteMark, base)) return { vault: local, push: true, merged: false };

  let remote: OpenedVault;
  // La clé protégée n'est vérifiée qu'avec le mot de passe : garder celle de l'appareil, qui s'ouvre.
  if (sameKey) {
    const { version, content } = envelope;
    remote = await reopenVault(local.key, { ...local.envelope, version, content });
  } else if (password === undefined) throw new VaultError('other-password');
  else remote = await openVault(password, envelope, deriveKey);

  const content = mergeContents(local.content, remote.content);
  // Le mot de passe maître de Drive l'emporte, sauf si seul cet appareil l'a changé depuis la base.
  const keptKey = !sameKey && base?.key === remoteMark.key ? local : remote;
  const vault = isSameContent(content, keptKey.content) ? keptKey : await updateVault(keptKey, content);
  return {
    vault,
    push: !intactKey || !isSameMark(markOf(vault.envelope), remoteMark),
    merged: !isSameContent(content, local.content) && !isSameContent(content, remote.content),
  };
}

function isSameHeader(a: VaultEnvelope, b: VaultEnvelope) {
  return (
    a.key.data === b.key.data &&
    a.kdf.salt === b.kdf.salt &&
    a.kdf.memoryKiB === b.kdf.memoryKiB &&
    a.kdf.iterations === b.kdf.iterations
  );
}

export function isSameMark(a: FileMark | null, b: FileMark | null) {
  return a?.key === b?.key && a?.content === b?.content;
}
