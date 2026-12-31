import { Component, inject, output, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { VaultSession } from '../../core/vault-session';
import { checkNewPassword, minimumLength } from '../../domain/master-password';
import { describeError } from '../../domain/vault-error';

@Component({
  selector: 'vault-create-form',
  imports: [ReactiveFormsModule],
  template: `
    <h1>Créer ton coffre</h1>
    <p>Choisis un mot de passe maître que tu n’utilises nulle part ailleurs.</p>
    <form class="nz-form-panel" [formGroup]="form" (submit)="create($event)">
      <label class="nz-field-label" for="password">Mot de passe maître</label>
      <input
        id="password"
        class="nz-control-lg"
        type="password"
        autocomplete="off"
        required
        aria-describedby="password-help create-error"
        formControlName="password"
      />
      <p id="password-help" class="hint field-hint">
        {{ minimumLength }} caractères minimum. Une phrase est plus facile à retenir.
      </p>
      <label class="nz-field-label" for="confirmation">Confirme-le</label>
      <input
        id="confirmation"
        class="nz-control-lg"
        type="password"
        autocomplete="off"
        required
        formControlName="confirmation"
      />
      <label class="nz-choice">
        <input type="checkbox" required formControlName="understood" />
        <span>J’ai compris : si je l’oublie, seule ma clé de secours pourra rouvrir le coffre.</span>
      </label>
      <div id="create-error" class="nz-alert nz-alert-error" role="alert">{{ error() }}</div>
      <button class="nz-button nz-button-primary nz-control-lg" [disabled]="busy()">
        {{ busy() ? 'Création…' : 'Créer le coffre' }}
      </button>
    </form>
  `,
})
export class CreateForm {
  readonly opened = output();
  protected readonly minimumLength = minimumLength;
  protected readonly form = new FormGroup({
    password: new FormControl('', { nonNullable: true }),
    confirmation: new FormControl('', { nonNullable: true }),
    understood: new FormControl(false, { nonNullable: true }),
  });
  protected readonly error = signal('');
  protected readonly busy = signal(false);
  private readonly session = inject(VaultSession);

  protected async create(event: Event) {
    event.preventDefault();
    if (this.busy()) return;
    const { password, confirmation } = this.form.getRawValue();
    this.error.set(checkNewPassword(password, confirmation));
    if (this.error()) return;
    this.busy.set(true);
    try {
      await this.session.create(password);
      // Sans cet accord, le navigateur peut effacer le coffre s'il manque de place.
      void navigator.storage?.persist?.();
      this.opened.emit();
    } catch (error) {
      this.error.set(describeError(error));
    } finally {
      this.busy.set(false);
    }
  }
}
