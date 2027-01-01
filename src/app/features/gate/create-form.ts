import { Component, inject, input, output, signal } from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { VaultSession } from '../../core/vault-session';
import { describeIdentityError } from '../../core/identity-api';
import { VaultSync } from '../../core/vault-sync';
import { checkNewPassword, minimumLength } from '../../domain/master-password';

@Component({
  selector: 'vault-create-form',
  imports: [ReactiveFormsModule],
  template: `
    <h1>{{ replacing() ? 'Repartir d’un coffre vide' : 'Créer ton coffre' }}</h1>
    @if (replacing()) {
      <p>
        L’ancien coffre sera effacé
        @if (sync.user(); as user) {
          de cet appareil et du Google Drive de {{ user.email }}.
        } @else {
          de cet appareil.
        }
        Ses mots de passe et ses liens seront perdus.
      </p>
    }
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
      @if (replacing()) {
        <label class="nz-choice">
          <input type="checkbox" required />
          <span>Effacer définitivement l’ancien coffre.</span>
        </label>
      }
      <div id="create-error" class="nz-alert nz-alert-error" role="alert">{{ error() }}</div>
      <button
        class="nz-button nz-control-lg"
        [class]="replacing() ? 'nz-button-danger' : 'nz-button-primary'"
        [disabled]="busy()"
      >
        {{ busy() ? 'Création…' : replacing() ? 'Effacer et recommencer' : 'Créer le coffre' }}
      </button>
    </form>
  `,
})
export class CreateForm {
  /** Vrai pour effacer le coffre verrouillé et mettre le nouveau à sa place. */
  readonly replacing = input(false);
  readonly opened = output();
  protected readonly minimumLength = minimumLength;
  protected readonly form = new FormGroup({
    password: new FormControl('', { nonNullable: true }),
    confirmation: new FormControl('', { nonNullable: true }),
    understood: new FormControl(false, { nonNullable: true }),
  });
  protected readonly error = signal('');
  protected readonly busy = signal(false);
  protected readonly sync = inject(VaultSync);
  private readonly session = inject(VaultSession);

  protected async create(event: Event) {
    event.preventDefault();
    if (this.busy()) return;
    const { password, confirmation } = this.form.getRawValue();
    this.error.set(checkNewPassword(password, confirmation));
    if (this.error()) return;
    this.busy.set(true);
    try {
      if (this.replacing()) await this.sync.startOver(password);
      else await this.session.create(password);
      // Sans cet accord, le navigateur peut effacer le coffre s'il manque de place.
      void navigator.storage?.persist?.();
      this.opened.emit();
    } catch (error) {
      this.error.set(describeIdentityError(error));
    } finally {
      this.busy.set(false);
    }
  }
}
