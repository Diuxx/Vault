import { Component, inject } from '@angular/core';
import { VaultLock } from '../core/vault-lock';
import { Dialog } from '../shared/dialog';

/** Prévient avant de verrouiller un coffre sans copie locale dont l'envoi n'est pas terminé. */
@Component({
  selector: 'vault-lock-dialog',
  imports: [Dialog],
  template: `
    <vault-dialog title="Changements non envoyés" (closed)="vaultLock.waiting.set(false)">
      <p>
        Google Drive n’a pas encore tes derniers changements et cet appareil n’en garde pas de copie.
        Verrouiller maintenant les perd. Sinon, Vault se verrouille dès qu’ils sont envoyés.
      </p>
      <div class="nz-dialog-actions">
        <button
          class="nz-button nz-button-secondary"
          type="button"
          (click)="vaultLock.waiting.set(false)"
        >
          Rester ouvert
        </button>
        <button class="nz-button nz-button-danger" type="button" (click)="vaultLock.lock()">
          Verrouiller et les perdre
        </button>
      </div>
    </vault-dialog>
  `,
})
export class LockDialog {
  protected readonly vaultLock = inject(VaultLock);
}
