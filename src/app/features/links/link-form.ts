import { Component, inject, input, OnInit, output, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { Notifications } from '../../core/notifications';
import { VaultSession } from '../../core/vault-session';
import { LinkTree, saveLink } from '../../domain/links';
import { VaultLink } from '../../domain/vault-content';
import { describeError } from '../../domain/vault-error';
import { hostOf, readWebAddress } from '../../domain/web-address';
import { Dialog } from '../../shared/dialog';
import { FolderPicker } from './folder-picker';
import { ProtectionField } from './protection-field';

@Component({
  selector: 'vault-link-form',
  imports: [ReactiveFormsModule, Dialog, FolderPicker, ProtectionField],
  template: `
    <vault-dialog [title]="link() ? 'Modifier le lien' : 'Nouveau lien'" (closed)="closed.emit()">
      <form class="nz-form-panel" [formGroup]="form" (submit)="save($event)">
        <label for="url">Adresse</label>
        <input
          id="url"
          autocomplete="off"
          autocapitalize="none"
          spellcheck="false"
          inputmode="url"
          placeholder="https://"
          formControlName="url"
        />
        <label for="title">Titre</label>
        <input
          id="title"
          autocomplete="off"
          placeholder="Le nom du site si tu laisses vide"
          formControlName="title"
        />
        <vault-folder-picker [control]="form.controls.folderId" />
        <label for="note">Note</label>
        <textarea id="note" rows="2" spellcheck="false" formControlName="note"></textarea>
        <vault-protection-field
          [control]="form.controls.locked"
          [folder]="form.controls.folderId"
          label="Protéger ce lien"
          hint="La liste affichera « Lien protégé », sans titre ni adresse."
        />
        <div class="nz-alert nz-alert-error" role="alert">{{ error() }}</div>
        <div class="nz-dialog-actions">
          <button class="nz-button nz-button-secondary" type="button" (click)="closed.emit()">
            Annuler
          </button>
          <button class="nz-button nz-button-primary" [disabled]="busy()">Enregistrer</button>
        </div>
      </form>
    </vault-dialog>
  `,
})
export class LinkForm implements OnInit {
  /** Lien à modifier, ou rien pour en créer un. */
  readonly link = input<VaultLink>();
  /** Dossier proposé pour un nouveau lien. */
  readonly folderId = input<string | null>(null);
  readonly closed = output();

  protected readonly form = new FormGroup({
    url: new FormControl('', { nonNullable: true }),
    title: new FormControl('', { nonNullable: true }),
    folderId: new FormControl<string | null>(null),
    note: new FormControl('', { nonNullable: true }),
    locked: new FormControl(false, { nonNullable: true }),
  });
  protected readonly error = signal('');
  protected readonly busy = signal(false);
  private readonly session = inject(VaultSession);
  private readonly notifications = inject(Notifications);

  ngOnInit() {
    const link = this.link();
    this.form.patchValue(
      link
        ? { ...link, ...new LinkTree(this.session.content()).placeOf(link) }
        : { folderId: this.folderId() },
    );
  }

  protected async save(event: Event) {
    event.preventDefault();
    if (this.busy()) return;
    const value = this.form.getRawValue();
    const url = readWebAddress(value.url);
    this.error.set(url ? '' : 'Entre une adresse web, par exemple https://site.example.');
    if (!url) return;
    const draft = { ...value, url, title: value.title.trim() || hostOf(url), note: value.note.trim() };
    this.busy.set(true);
    try {
      const id = this.link()?.id ?? crypto.randomUUID();
      await this.session.update((content) => saveLink(content, id, draft, new Date().toISOString()));
      this.closed.emit();
      this.notifications.show('Enregistré.', { variant: 'success' });
    } catch (error) {
      this.error.set(describeError(error));
    } finally {
      this.busy.set(false);
    }
  }
}
