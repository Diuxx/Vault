import { computed, inject, Injectable, signal } from '@angular/core';
import { emptyContent, VaultContent } from '../domain/vault-content';
import { VaultError } from '../domain/vault-error';
import { DERIVE_KEY } from './key-derivation';
import { createVault, OpenedVault, openVault, reopenVault, updateVault } from './vault-crypto';
import { VaultStorage } from './vault-storage';

/** Ouvre et ferme le coffre. La clé et le contenu déchiffré ne sortent pas de la mémoire. */
@Injectable({ providedIn: 'root' })
export class VaultSession {
  private readonly storage = inject(VaultStorage);
  private readonly deriveKey = inject(DERIVE_KEY);
  private readonly opened = signal<OpenedVault | null>(null);
  private lastWrite: Promise<unknown> = Promise.resolve();

  readonly unlocked = computed(() => this.opened() !== null);
  readonly content = computed(() => this.opened()?.content ?? emptyContent);

  async exists() {
    return (await this.storage.read()) !== undefined;
  }

  async create(password: string) {
    const vault = await createVault(password, emptyContent, this.deriveKey);
    await this.storage.replace(null, vault.envelope);
    this.opened.set(vault);
  }

  async unlock(password: string) {
    this.opened.set(await openVault(password, await this.storage.read(), this.deriveKey));
  }

  lock() {
    this.opened.set(null);
  }

  /** Applique un changement au contenu et l'enregistre, chiffré, sur l'appareil. */
  update(change: (content: VaultContent) => VaultContent) {
    return this.write(async (vault) => {
      const latest = await this.readLatest(vault);
      const next = await updateVault(latest, change(latest.content));
      await this.storage.replace(latest.envelope, next.envelope);
      return next;
    });
  }

  /** Change aussi la clé du coffre : une ancienne copie et son mot de passe n'ouvrent pas la suite. */
  changeMasterPassword(current: string, next: string) {
    return this.write(async (vault) => {
      const latest = await this.readLatest(vault);
      // Le mot de passe actuel est exigé même coffre ouvert, sur un appareil laissé sans surveillance.
      const verified = await openVault(current, latest.envelope, this.deriveKey);
      const changed = await createVault(next, verified.content, this.deriveKey);
      await this.storage.replace(latest.envelope, changed.envelope);
      return changed;
    });
  }

  /** Enchaîne les écritures : deux changements rapprochés partent chacun du résultat du précédent. */
  private write(action: (vault: OpenedVault) => Promise<OpenedVault>) {
    const writing = this.lastWrite.then(async () => {
      const before = this.opened();
      if (!before) throw new VaultError('locked');
      const after = await action(before);
      // Le coffre a pu être verrouillé pendant l'écriture : ne pas le rouvrir.
      if (this.opened() === before) this.opened.set(after);
    });
    this.lastWrite = writing.catch(() => {});
    return writing;
  }

  /** Repart du fichier stocké : un autre onglet a pu y ajouter des entrées. */
  private async readLatest(vault: OpenedVault) {
    try {
      return await reopenVault(vault.key, await this.storage.read());
    } catch (error) {
      // Clé différente : le mot de passe maître a changé dans un autre onglet.
      if (error instanceof VaultError) throw new VaultError('changed-elsewhere');
      throw error;
    }
  }
}
