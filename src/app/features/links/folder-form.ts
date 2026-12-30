import { Component, inject, input, OnInit, output, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { Notifications } from '../../core/notifications';
import { VaultSession } from '../../core/vault-session';
import { LinkTree, saveFolder } from '../../domain/links';
import { LinkFolder } from '../../domain/vault-content';
import { describeError } from '../../domain/vault-error';
import { Dialog } from '../../shared/dialog';
import { Icon } from '../../shared/icon';
import { FolderPicker } from './folder-picker';
import { ProtectionField } from './protection-field';

@Component({
  selector: 'vault-folder-form',
  imports: [ReactiveFormsModule, Dialog, Icon, FolderPicker, ProtectionField],
  template: `
    <vault-dialog
      [title]="folder() ? 'Modifier le dossier' : 'Nouveau dossier'"
      (closed)="closed.emit()"
    >
      <form class="nz-form-panel" [formGroup]="form" (submit)="save($event)">
        <label for="name">Nom</label>
        <input id="name" required autocomplete="off" formControlName="name" />
        <vault-folder-picker [control]="form.controls.folderId" [excluded]="folder()" />
        <vault-protection-field
          [control]="form.controls.locked"
          [folder]="form.controls.folderId"
          label="Protéger ce dossier"
          hint="Son nom reste visible, pas son contenu ni ses sous-dossiers."
        />
        <div class="nz-alert nz-alert-error" role="alert">{{ error() }}</div>
        <div class="nz-dialog-actions">
          @if (folder()) {
            <button class="nz-button nz-button-danger" type="button" (click)="removed.emit()">
              <svg vaultIcon="trash-2"></svg> Supprimer
            </button>
          } @else {
            <button class="nz-button nz-button-secondary" type="button" (click)="closed.emit()">
              Annuler
            </button>
          }
          <button class="nz-button nz-button-primary" [disabled]="busy()">Enregistrer</button>
        </div>
      </form>
    </vault-dialog>
  `,
})
export class FolderForm implements OnInit {
  /** Dossier à modifier, ou rien pour en créer un. */
  readonly folder = input<LinkFolder>();
  /** Dossier proposé pour ranger un nouveau dossier. */
  readonly folderId = input<string | null>(null);
  readonly closed = output();
  readonly removed = output();

  protected readonly form = new FormGroup({
    name: new FormControl('', { nonNullable: true }),
    folderId: new FormControl<string | null>(null),
    locked: new FormControl(false, { nonNullable: true }),
  });
  protected readonly error = signal('');
  protected readonly busy = signal(false);
  private readonly session = inject(VaultSession);
  private readonly notifications = inject(Notifications);

  ngOnInit() {
    const folder = this.folder();
    this.form.patchValue(
      folder
        ? { ...folder, ...new LinkTree(this.session.content()).placeOf(folder) }
        : { folderId: this.folderId() },
    );
  }

  protected async save(event: Event) {
    event.preventDefault();
    if (this.busy()) return;
    const value = this.form.getRawValue();
    const draft = { ...value, name: value.name.trim() };
    this.error.set(draft.name ? '' : 'Donne un nom à ce dossier.');
    if (this.error()) return;
    this.busy.set(true);
    try {
      const id = this.folder()?.id ?? crypto.randomUUID();
      await this.session.update((content) => saveFolder(content, id, draft, new Date().toISOString()));
      this.closed.emit();
      this.notifications.show('Enregistré.', { variant: 'success' });
    } catch (error) {
      this.error.set(describeError(error));
    } finally {
      this.busy.set(false);
    }
  }
}
