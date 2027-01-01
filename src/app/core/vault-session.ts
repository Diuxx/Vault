import { computed, inject, Injectable, signal } from '@angular/core';
import { restoreBackup } from '../domain/merge';
import { emptyContent, VaultContent } from '../domain/vault-content';
import { FileMark, VaultEnvelope } from '../domain/vault-envelope';
import { VaultError } from '../domain/vault-error';
import { DERIVE_KEY } from './key-derivation';
import { reconcile, Reconciliation } from './reconcile';
import {
  createVault,
  ensureRecovery,
  OpenedVault,
  openVault,
  openWithRecoveryKey,
  reopenVault,
  updateVault,
} from './vault-crypto';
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
    const stored = await openVault(password, await this.storage.read(), this.deriveKey);
    this.opened.set(await this.addMissingRecovery(password, stored));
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
    const opened = await openVault(password, file, this.deriveKey);
    const vault = await ensureRecovery(password, opened, this.deriveKey);
    await this.storage.replace(stored, vault.envelope);
    this.opened.set(vault);
  }

  /**
   * Rouvre le coffre de l'appareil avec la clé de secours et remplace le mot de passe maître oublié.
   * `file` est un export à ouvrir sur un appareil sans coffre. Ne change rien si la clé est incorrecte.
   */
  async recover(recoveryKey: string, password: string, file?: VaultEnvelope) {
    const vault = await openWithRecoveryKey(
      recoveryKey,
      file ?? (await this.storage.read()),
      this.deriveKey,
    );
    const changed = await createVault(password, vault.content, this.deriveKey);
    await this.storage.replace(file ? null : vault.envelope, changed.envelope);
    this.opened.set(changed);
  }

  /**
   * Efface le coffre verrouillé, devenu impossible à ouvrir, et en crée un vide à sa place.
   * `beforeOpening` s'exécute une fois le remplacement fait, avant que le nouveau coffre soit visible.
   */
  async startOver(password: string, beforeOpening: () => Promise<void>) {
    const stored = (await this.storage.read()) as VaultEnvelope | undefined;
    const vault = await createVault(password, emptyContent, this.deriveKey);
    await this.storage.replace(stored ?? null, vault.envelope);
    await beforeOpening();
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
    return this.replaceKeys(current, next, (content) => content);
  }

  /**
   * Remplace une clé de secours compromise. La clé du coffre change aussi : celle qu'on aurait tirée d'une
   * ancienne copie n'ouvre pas la suite.
   */
  replaceRecoveryKey(password: string) {
    return this.replaceKeys(password, password, (content) => ({ ...content, recovery: null }));
  }

  private replaceKeys(current: string, next: string, prepare: (content: VaultContent) => VaultContent) {
    return this.write(async (vault) => {
      const latest = await this.readLatest(vault);
      // Le mot de passe actuel est exigé même coffre ouvert, sur un appareil laissé sans surveillance.
      const verified = await openVault(current, latest.envelope, this.deriveKey);
      const changed = await createVault(next, prepare(verified.content), this.deriveKey);
      await this.storage.replace(latest.envelope, changed.envelope);
      return changed;
    });
  }

  /** Sans place ou face à un autre onglet, mieux vaut ouvrir sans clé de secours que ne pas ouvrir. */
  private async addMissingRecovery(password: string, vault: OpenedVault) {
    if (vault.content.recovery) return vault;
    try {
      const complete = await ensureRecovery(password, vault, this.deriveKey);
      await this.storage.replace(vault.envelope, complete.envelope);
      return complete;
    } catch (error) {
      console.warn('Clé de secours non créée :', error);
      return vault;
    }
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
