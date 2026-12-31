import { Component, computed, inject, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { describeIdentityError } from '../../core/identity-api';
import { Notifications } from '../../core/notifications';
import { downloadExport, exportTypes, readExport } from '../../core/vault-export';
import { VaultSession } from '../../core/vault-session';
import { VaultSync } from '../../core/vault-sync';
import { VaultEnvelope } from '../../domain/vault-envelope';
import { describeError } from '../../domain/vault-error';
import { FilePicker } from '../../shared/file-picker';
import { Icon } from '../../shared/icon';
import { CsvDialog } from './csv-dialog';
import { RestoreDialog } from './restore-dialog';

@Component({
  selector: 'vault-backup-page',
  imports: [Icon, ReactiveFormsModule, FilePicker, CsvDialog, RestoreDialog],
  templateUrl: './backup-page.component.html',
})
export class BackupPage {
  protected readonly sync = inject(VaultSync);
  private readonly session = inject(VaultSession);
  private readonly notifications = inject(Notifications);
  protected readonly remotePassword = new FormControl('', { nonNullable: true });
  protected readonly error = signal('');
  protected readonly busy = signal(false);

  protected readonly exportTypes = exportTypes;
  // Certains téléphones ne reconnaissent un CSV qu'à l'un de ces types.
  protected readonly csvTypes = '.csv,text/csv,text/comma-separated-values';
  protected readonly backup = signal<VaultEnvelope | null>(null);
  protected readonly csv = signal<File | null>(null);
  protected readonly fileError = signal('');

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

  protected export() {
    const envelope = this.session.envelope();
    if (envelope) downloadExport(envelope);
  }

  protected async openExport(file: File) {
    this.fileError.set('');
    try {
      this.backup.set(await readExport(file));
    } catch (error) {
      this.fileError.set(describeError(error));
    }
  }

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
          ? 'Coffres réunis. Ton mot de passe maître et ta clé de secours sont maintenant ceux du coffre de Drive.'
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
