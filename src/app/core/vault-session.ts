import { computed, inject, Injectable, signal } from '@angular/core';
import { emptyContent } from '../domain/vault-content';
import { VaultError } from '../domain/vault-error';
import { DERIVE_KEY } from './key-derivation';
import { createVault, OpenedVault, openVault } from './vault-crypto';
import { VaultStorage } from './vault-storage';

/** Ouvre et ferme le coffre. La clé et le contenu déchiffré ne sortent pas de la mémoire. */
@Injectable({ providedIn: 'root' })
export class VaultSession {
  private readonly storage = inject(VaultStorage);
  private readonly deriveKey = inject(DERIVE_KEY);
  private readonly opened = signal<OpenedVault | null>(null);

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

  /** Change aussi la clé du coffre : une ancienne copie et son mot de passe n'ouvrent pas la suite. */
  async changeMasterPassword(current: string, next: string) {
    const before = this.opened();
    if (!before) throw new VaultError('changed-elsewhere');
    // Le mot de passe actuel est exigé même coffre ouvert, sur un appareil laissé sans surveillance.
    const verified = await openVault(current, before.envelope, this.deriveKey);
    const after = await createVault(next, verified.content, this.deriveKey);
    await this.storage.replace(before.envelope, after.envelope);
    // Le coffre a pu être verrouillé pendant le calcul : ne pas le rouvrir.
    if (this.opened() === before) this.opened.set(after);
  }
}
