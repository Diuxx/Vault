import { computed, inject, Injectable } from '@angular/core';
import { VaultSync } from './vault-sync';

/** Met en mots l'état de la synchronisation, pour l'en-tête et les pages. */
@Injectable({ providedIn: 'root' })
export class SyncStatus {
  private readonly sync = inject(VaultSync);

  /** Vrai si la synchronisation attend un geste sur la page Sauvegarde. */
  readonly needsAction = computed(() =>
    ['signed-out', 'drive-refused', 'other-account', 'other-password', 'failed'].includes(
      this.sync.state(),
    ),
  );

  readonly tone = computed(() => {
    if (this.sync.state() === 'synced') return 'success';
    return this.needsAction() ? 'error' : null;
  });

  readonly label = computed(() => {
    switch (this.sync.state()) {
      case 'off':
        return 'Sur cet appareil seulement';
      case 'syncing':
        return 'Synchronisation…';
      case 'synced':
        return 'Synchronisé';
      case 'unreachable':
        return this.sync.pending() ? 'Hors ligne, à envoyer' : 'Hors ligne';
      default:
        return this.sync.pending() ? 'Non synchronisé, à envoyer' : 'Non synchronisé';
    }
  });
}
