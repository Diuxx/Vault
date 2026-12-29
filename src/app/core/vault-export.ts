import { parseEnvelope, VaultEnvelope } from '../domain/vault-envelope';
import { VaultError } from '../domain/vault-error';

export const exportTypes = '.json,application/json';
/** Bien au-delà d'un vrai coffre, limité à 1 Mio par Drive. */
const maximumSize = 20 * 1024 * 1024;

/** Télécharge le coffre tel qu'il est stocké : chiffré, et ouvert par son mot de passe maître. */
export function downloadExport(envelope: VaultEnvelope) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(envelope)], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `coffre-${new Date().toLocaleDateString('sv-SE')}.vault.json`;
  link.click();
  // Le navigateur lit l'adresse après le clic.
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export async function readExport(file: File): Promise<VaultEnvelope> {
  if (file.size > maximumSize) throw new VaultError('not-an-export');
  const text = await file.text();
  let value: any;
  try {
    value = JSON.parse(text);
  } catch {
    throw new VaultError('not-an-export');
  }
  if (value?.format !== 'vault') throw new VaultError('not-an-export');
  return parseEnvelope(value);
}
