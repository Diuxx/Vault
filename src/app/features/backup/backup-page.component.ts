import { Component, computed, inject, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { describeIdentityError } from '../../core/identity-api';
import { Notifications } from '../../core/notifications';
import { VaultSession } from '../../core/vault-session';
import { VaultSync } from '../../core/vault-sync';
import { describeError } from '../../domain/vault-error';
import { Icon } from '../../shared/icon';

@Component({
  selector: 'vault-backup-page',
  imports: [Icon, ReactiveFormsModule],
  templateUrl: './backup-page.component.html',
})
export class BackupPage {
  protected readonly sync = inject(VaultSync);
  private readonly session = inject(VaultSession);
  private readonly notifications = inject(Notifications);
  protected readonly remotePassword = new FormControl('', { nonNullable: true });
  protected readonly error = signal('');
  protected readonly busy = signal(false);

  protected readonly action = computed(() => {
    switch (this.sync.state()) {
      case 'off':
        return 'link';
      case 'signed-out':
      case 'drive-refused':
      case 'other-account':
        return 'reconnect';
      case 'synced':
      case 'unreachable':
      case 'failed':
        return 'sync';
      default:
        return null;
    }
  });

  protected readonly lastSync = computed(() => {
    const date = this.sync.syncedAt();
    return date ? new Date(date).toLocaleString('fr-FR', { dateStyle: 'long', timeStyle: 'short' }) : '';
  });

  protected async link() {
    this.busy.set(true);
    try {
      await this.sync.link();
    } catch (error) {
      this.notifications.show(describeIdentityError(error), { variant: 'error', duration: 0 });
    } finally {
      this.busy.set(false);
    }
  }

  protected async unite(event: Event) {
    event.preventDefault();
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      const previousKey = this.session.envelope()?.key.iv;
      await this.sync.syncWithPassword(this.remotePassword.value);
      if (this.sync.state() !== 'synced') return;
      const adopted = this.session.envelope()?.key.iv !== previousKey;
      this.notifications.show(
        adopted
          ? 'Coffres réunis. Ton mot de passe maître est maintenant celui du coffre de Drive.'
          : 'Coffres réunis. Ton mot de passe maître reste celui de cet appareil.',
        { variant: 'success', duration: 0 },
      );
    } catch (error) {
      this.error.set(describeError(error));
    } finally {
      this.remotePassword.reset();
      this.busy.set(false);
    }
  }
}
