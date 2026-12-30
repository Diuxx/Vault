import { Component, inject, input, output, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { Notifications } from '../../core/notifications';
import { VaultSession } from '../../core/vault-session';
import { VaultEnvelope } from '../../domain/vault-envelope';
import { plural } from '../../domain/plural';
import { describeError } from '../../domain/vault-error';
import { Dialog } from '../../shared/dialog';

@Component({
  selector: 'vault-restore-dialog',
  imports: [Dialog, ReactiveFormsModule],
  template: `
    <vault-dialog title="Restaurer un export" (closed)="closed.emit()">
      <p>
        Les entrées et les liens de l’export qui manquent reviennent dans le coffre. Ceux qui y sont déjà
        gardent leur version la plus récente.
      </p>
      <form class="nz-form-panel" (submit)="restore($event)">
        <label for="backup-password">Mot de passe maître au moment de l’export</label>
        <input
          id="backup-password"
          type="password"
          autocomplete="off"
          required
          [formControl]="password"
        />
        <div class="nz-alert nz-alert-error" role="alert">{{ error() }}</div>
        <div class="nz-dialog-actions">
          <button class="nz-button nz-button-primary" [disabled]="busy()">
            {{ busy() ? 'Ouverture…' : 'Restaurer' }}
          </button>
        </div>
      </form>
    </vault-dialog>
  `,
})
export class RestoreDialog {
  readonly file = input.required<VaultEnvelope>();
  readonly closed = output();
  protected readonly password = new FormControl('', { nonNullable: true });
  protected readonly error = signal('');
  protected readonly busy = signal(false);
  private readonly session = inject(VaultSession);
  private readonly notifications = inject(Notifications);

  protected async restore(event: Event) {
    event.preventDefault();
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      const { entries, links } = await this.session.restore(this.password.value, this.file());
      const found = [
        entries && `${plural(entries, 'entrée')} retrouvée${entries > 1 ? 's' : ''}`,
        links && `${plural(links, 'lien')} retrouvé${links > 1 ? 's' : ''}`,
      ].filter(Boolean);
      this.notifications.show(found.length ? `${found.join(', ')}.` : 'Export lu : rien ne manquait.', {
        variant: 'success',
      });
      this.closed.emit();
    } catch (error) {
      this.error.set(describeError(error));
      this.password.reset();
    } finally {
      this.busy.set(false);
    }
  }
}
