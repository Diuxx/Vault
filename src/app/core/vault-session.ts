import { computed, inject, Injectable, signal } from '@angular/core';
import { restoreBackup } from '../domain/merge';
import { emptyContent, VaultContent } from '../domain/vault-content';
import { FileMark, VaultEnvelope } from '../domain/vault-envelope';
import { VaultError } from '../domain/vault-error';
import { DERIVE_KEY } from './key-derivation';
import { reconcile, Reconciliation } from './reconcile';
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

  /** Fichier chiffré du coffre ouvert. */
  readonly envelope = computed(() => this.opened()?.envelope ?? null);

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
    this.storage.forgetMemory();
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

  /** Réunit le coffre ouvert et celui de Drive, puis enregistre le résultat sur l'appareil. */
  async reconcile(file: unknown, base: FileMark | null, password?: string) {
    let result: Reconciliation | undefined;
    await this.write(async (vault) => {
      const latest = await this.readLatest(vault);
      result = await reconcile(latest, file, base, this.deriveKey, password);
      if (result.vault !== latest) {
        await this.storage.replace(latest.envelope, result.vault.envelope);
      }
      return result.vault;
    });
    return result!;
  }

  /**
   * Ouvre `file` et le met à la place du coffre verrouillé `stored`, ou null s'il n'y en a pas.
   * Ne change rien si `password` n'ouvre pas `file`.
   */
  async unlockWith(password: string, file: unknown, stored: VaultEnvelope | null) {
    const vault = await openVault(password, file, this.deriveKey);
    await this.storage.replace(stored, vault.envelope);
    this.opened.set(vault);
  }

  /** Vérifie que la personne devant l'écran connaît le mot de passe maître. Échoue sinon. */
  async checkMasterPassword(password: string) {
    const envelope = this.envelope();
    if (!envelope) throw new VaultError('locked');
    await openVault(password, envelope, this.deriveKey);
  }

  /** Ajoute le contenu d'un export au coffre ouvert. Renvoie ce qui a été retrouvé. */
  async restore(password: string, file: unknown) {
    const backup = await openVault(password, file, this.deriveKey);
    const before = this.content();
    await this.update((content) => restoreBackup(content, backup.content, new Date().toISOString()));
    const after = this.content();
    return {
      entries: after.entries.length - before.entries.length,
      links: after.links.length - before.links.length,
    };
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
