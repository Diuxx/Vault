import { Component, inject, input, OnInit, output, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { Notifications } from '../../core/notifications';
import { Settings } from '../../core/settings';
import { VaultSession } from '../../core/vault-session';
import { generatePassword } from '../../domain/password-generator';
import { categories, Category, EntryDraft, saveEntry, VaultEntry } from '../../domain/vault-content';
import { describeError } from '../../domain/vault-error';
import { Dialog } from '../../shared/dialog';
import { Icon } from '../../shared/icon';

@Component({
  selector: 'vault-entry-form',
  imports: [ReactiveFormsModule, Dialog, Icon],
  templateUrl: './entry-form.html',
})
export class EntryForm implements OnInit {
  /** Entrée à modifier, ou rien pour en créer une. */
  readonly entry = input<VaultEntry>();
  readonly closed = output();

  protected readonly categories = categories;
  protected readonly form = new FormGroup({
    title: new FormControl('', { nonNullable: true }),
    login: new FormControl('', { nonNullable: true }),
    password: new FormControl('', { nonNullable: true }),
    site: new FormControl('', { nonNullable: true }),
    category: new FormControl<Category>('Perso', { nonNullable: true }),
    notes: new FormControl('', { nonNullable: true }),
    favorite: new FormControl(false, { nonNullable: true }),
  });
  protected readonly generated = signal(false);
  protected readonly revealed = signal(false);
  protected readonly error = signal('');
  protected readonly busy = signal(false);
  private readonly session = inject(VaultSession);
  private readonly settings = inject(Settings);
  private readonly notifications = inject(Notifications);

  ngOnInit() {
    const entry = this.entry();
    if (entry) this.form.patchValue(entry);
  }

  protected generate() {
    this.form.controls.password.setValue(generatePassword(this.settings.value().generator));
    this.generated.set(true);
  }

  protected async save(event: Event) {
    event.preventDefault();
    if (this.busy()) return;
    const draft = this.readDraft();
    this.error.set(draft.title ? '' : 'Donne un nom à cette entrée.');
    if (this.error()) return;
    this.busy.set(true);
    try {
      const id = this.entry()?.id ?? crypto.randomUUID();
      await this.session.update((content) => saveEntry(content, id, draft, new Date().toISOString()));
      this.closed.emit();
      this.notifications.show('Enregistré sur cet appareil.', { variant: 'success' });
    } catch (error) {
      this.error.set(describeError(error));
    } finally {
      this.busy.set(false);
    }
  }

  /** Retire les espaces autour des textes, sauf dans le mot de passe où ils peuvent compter. */
  private readDraft(): EntryDraft {
    const value = this.form.getRawValue();
    return {
      ...value,
      title: value.title.trim(),
      login: value.login.trim(),
      site: value.site.trim(),
      notes: value.notes.trim(),
    };
  }
}
