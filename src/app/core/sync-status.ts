import { computed, inject, Injectable } from '@angular/core';
import { VaultSync } from './vault-sync';

/**
 * Met en mots l'état de la synchronisation, pour l'en-tête et les pages.
 * Les libellés courts viennent du design system, commun à toutes les applications.
 */
@Injectable({ providedIn: 'root' })
export class SyncStatus {
  private readonly sync = inject(VaultSync);

  /** Vrai si la synchronisation attend un geste sur la page Sauvegarde. */
  readonly needsAction = computed(() =>
    ['signed-out', 'drive-refused', 'other-account', 'other-password', 'failed'].includes(
      this.sync.state(),
    ),
  );

  private readonly display = computed(() => {
    const states = window.nicolabzComponents.syncStates;
    switch (this.sync.state()) {
      case 'off':
        return states.local;
      case 'syncing':
        return states.syncing;
      case 'synced':
        return this.sync.pending() ? states.pending : states.synced;
      case 'unreachable':
        return navigator.onLine ? states.unavailable : states.offline;
      case 'signed-out':
        return states.signedOut;
      case 'drive-refused':
        return states.driveExpired;
      case 'failed':
        return states.failed;
      // Propres à Vault.
      case 'other-account':
        return { label: 'Autre compte Google', tone: 'error' };
      case 'other-password':
        return { label: 'Coffres à réunir', tone: 'error' };
    }
  });
  readonly label = computed(() => this.display().label);
  readonly tone = computed(() => this.display().tone);

  /** Ce que le libellé court ne dit pas. Vide s'il suffit. */
  readonly detail = computed(() => {
    if (this.sync.state() === 'off') return 'Ton coffre n’existe que sur cet appareil.';
    if (this.sync.state() === 'syncing' || !this.sync.pending()) return '';
    return 'Des changements ne sont pas encore dans Drive.';
  });
}
