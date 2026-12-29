import { Component, inject, signal } from '@angular/core';
import { AppInstall } from '../../core/app-install';
import { clipboardDelays, lockDelays, Settings } from '../../core/settings';
import { VaultSync } from '../../core/vault-sync';
import { describeError } from '../../domain/vault-error';
import { ChangePasswordDialog } from './change-password-dialog';

@Component({
  selector: 'vault-settings-page',
  imports: [ChangePasswordDialog],
  templateUrl: './settings-page.component.html',
})
export class SettingsPage {
  protected readonly settings = inject(Settings);
  protected readonly sync = inject(VaultSync);
  protected readonly install = inject(AppInstall);
  protected readonly lockDelays = lockDelays;
  protected readonly clipboardDelays = clipboardDelays;
  protected readonly changing = signal(false);
  protected readonly message = signal('');
  protected readonly error = signal('');
  protected readonly busy = signal(false);

  protected async keepLocalCopy(field: HTMLInputElement) {
    this.message.set('');
    this.error.set('');
    this.busy.set(true);
    try {
      const keep = field.checked;
      if (!(await this.sync.keepLocalCopy(keep))) {
        this.error.set('La copie est gardée : Google Drive n’a pas confirmé la dernière version.');
      } else if (keep) this.message.set('Le coffre reste maintenant sur cet appareil, chiffré.');
      else this.message.set('Copie effacée. Le coffre quittera cet appareil à chaque verrouillage.');
    } catch (error) {
      this.error.set(describeError(error));
    } finally {
      // En cas d'échec, l'interrupteur doit revenir au choix réel.
      field.checked = this.sync.localCopy();
      this.busy.set(false);
    }
  }

  protected close(changed: boolean) {
    this.changing.set(false);
    this.message.set(changed ? 'Mot de passe maître changé.' : '');
  }
}
