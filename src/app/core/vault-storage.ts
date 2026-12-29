import { Injectable } from '@angular/core';
import { FileMark, VaultEnvelope } from '../domain/vault-envelope';
import { VaultError } from '../domain/vault-error';

const storeName = 'files';
const fileKey = 'vault';
const syncKey = 'sync';
const localCopyKey = 'local-copy';

/** Lien entre cet appareil et un compte. Il est stocké en clair : n'y mettre aucun secret. */
export interface SyncRecord {
  readonly userId: number;
  /** Dernier fichier commun à l'appareil et à Drive. */
  readonly base: FileMark | null;
  readonly syncedAt: string | null;
}

/**
 * Garde le fichier chiffré du coffre dans l'IndexedDB de l'appareil ou, si on y a refusé la copie
 * locale, dans la mémoire de l'onglet jusqu'au verrouillage.
 */
@Injectable({ providedIn: 'root' })
export class VaultStorage {
  private memory: VaultEnvelope | undefined;

  /** Renvoie le fichier tel quel, non vérifié, ou undefined s'il n'y en a pas. */
  async read(): Promise<unknown> {
    // Le choix est relu à chaque fois : un autre onglet a pu le changer.
    if (!(await this.hasLocalCopy())) return this.memory;
    return this.transact('readonly', (store) => store.get(fileKey));
  }

  /**
   * Remplace `previous` par `next` en une transaction. `previous` vaut null à la création.
   * Refuse si un autre onglet a écrit entre-temps, pour ne pas effacer son travail.
   */
  async replace(previous: VaultEnvelope | null, next: VaultEnvelope): Promise<void> {
    let conflict = false;
    await this.transact('readwrite', (store) => {
      const choice = store.get(localCopyKey);
      const reading = store.get(fileKey);
      reading.onsuccess = () => {
        const local = choice.result !== false;
        conflict = !isSameFile(local ? reading.result : this.memory, previous);
        if (conflict) return;
        if (local) store.put(next, fileKey);
        else this.memory = next;
      };
      return reading;
    });
    if (conflict) throw new VaultError(previous ? 'changed-elsewhere' : 'already-exists');
  }

  async hasLocalCopy() {
    return (await this.transact('readonly', (store) => store.get(localCopyKey))) !== false;
  }

  /**
   * Garde ou efface la copie de l'appareil. `current` est le coffre ouvert, ou null s'il n'y en a pas.
   * Le choix et le fichier changent dans la même transaction : l'un ne va jamais sans l'autre.
   */
  async setLocalCopy(keep: boolean, current: VaultEnvelope | null): Promise<void> {
    let conflict = false;
    await this.transact('readwrite', (store) => {
      const choice = store.get(localCopyKey);
      const reading = store.get(fileKey);
      reading.onsuccess = () => {
        const file = choice.result !== false ? reading.result : this.memory;
        conflict = !isSameFile(file, current);
        if (conflict) return;
        store.put(keep, localCopyKey);
        if (keep && current) store.put(current, fileKey);
        else store.delete(fileKey);
        this.memory = keep ? undefined : (current ?? undefined);
      };
      return reading;
    });
    if (conflict) throw new VaultError('changed-elsewhere');
  }

  /** À appeler au verrouillage : sans copie locale, il ne reste alors plus rien du coffre. */
  forgetMemory() {
    this.memory = undefined;
  }

  async readSync() {
    return (await this.transact('readonly', (store) => store.get(syncKey))) as SyncRecord | undefined;
  }

  async writeSync(record: SyncRecord): Promise<void> {
    await this.transact('readwrite', (store) => store.put(record, syncKey));
  }

  private async transact(
    mode: IDBTransactionMode,
    action: (store: IDBObjectStore) => IDBRequest,
  ): Promise<unknown> {
    const database = await openDatabase();
    try {
      return await new Promise((resolve, reject) => {
        const transaction = database.transaction(storeName, mode);
        const request = action(transaction.objectStore(storeName));
        transaction.oncomplete = () => resolve(request.result);
        transaction.onabort = () => reject(transaction.error);
      });
    } finally {
      database.close();
    }
  }
}

/** L'IV du contenu change à chaque écriture : il identifie une version du fichier. */
function isSameFile(stored: VaultEnvelope | undefined, expected: VaultEnvelope | null) {
  if (!stored || !expected) return !stored && !expected;
  return stored.content?.iv === expected.content.iv;
}

function openDatabase() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('vault', 1);
    request.onupgradeneeded = () => request.result.createObjectStore(storeName);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
