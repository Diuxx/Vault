import { Component, inject, signal } from '@angular/core';
import { clipboardDelays, lockDelays, Settings } from '../../core/settings';
import { ChangePasswordDialog } from './change-password-dialog';

@Component({
  selector: 'vault-settings-page',
  imports: [ChangePasswordDialog],
  templateUrl: './settings-page.component.html',
})
export class SettingsPage {
  protected readonly settings = inject(Settings);
  protected readonly lockDelays = lockDelays;
  protected readonly clipboardDelays = clipboardDelays;
  protected readonly changing = signal(false);
  protected readonly message = signal('');

  protected close(changed: boolean) {
    this.changing.set(false);
    this.message.set(changed ? 'Mot de passe maître changé.' : '');
  }
}
