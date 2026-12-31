import {
  afterNextRender,
  Component,
  ElementRef,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { VaultSession } from '../../core/vault-session';
import { checkNewPassword, minimumLength } from '../../domain/master-password';
import { VaultEnvelope } from '../../domain/vault-envelope';
import { describeError } from '../../domain/vault-error';

@Component({
  selector: 'vault-recover-form',
  imports: [ReactiveFormsModule],
  template: `
    <h1>Mot de passe oublié</h1>
    <p>Entre la clé de secours que tu as notée, puis choisis un nouveau mot de passe maître.</p>
    <form class="nz-form-panel" [formGroup]="form" (submit)="recover($event)">
      <label class="nz-field-label" for="recovery-key">Clé de secours</label>
      <input
        #field
        id="recovery-key"
        class="nz-control-lg secret"
        autocomplete="off"
        autocapitalize="characters"
        spellcheck="false"
        required
        aria-describedby="recovery-key-help recover-error"
        formControlName="key"
      />
      <p id="recovery-key-help" class="hint field-hint">28 caractères. Les tirets sont facultatifs.</p>
      <label class="nz-field-label" for="password">Nouveau mot de passe maître</label>
      <input
        id="password"
        class="nz-control-lg"
        type="password"
        autocomplete="off"
        required
        aria-describedby="password-help"
        formControlName="password"
      />
      <p id="password-help" class="hint field-hint">{{ minimumLength }} caractères minimum.</p>
      <label class="nz-field-label" for="confirmation">Confirme-le</label>
      <input
        id="confirmation"
        class="nz-control-lg"
        type="password"
        autocomplete="off"
        required
        formControlName="confirmation"
      />
      <div id="recover-error" class="nz-alert nz-alert-error" role="alert">{{ error() }}</div>
      <button class="nz-button nz-button-primary nz-control-lg" [disabled]="busy()">
        {{ busy() ? 'Ouverture…' : 'Rouvrir le coffre' }}
      </button>
    </form>
  `,
})
export class RecoverForm {
  /** Export à ouvrir et à garder, sur un appareil qui n'a pas de coffre. */
  readonly file = input<VaultEnvelope>();
  readonly opened = output();
  protected readonly minimumLength = minimumLength;
  protected readonly form = new FormGroup({
    key: new FormControl('', { nonNullable: true }),
    password: new FormControl('', { nonNullable: true }),
    confirmation: new FormControl('', { nonNullable: true }),
  });
  protected readonly error = signal('');
  protected readonly busy = signal(false);
  private readonly session = inject(VaultSession);
  private readonly field = viewChild.required<ElementRef<HTMLInputElement>>('field');

  constructor() {
    afterNextRender(() => this.field().nativeElement.focus());
  }

  protected async recover(event: Event) {
    event.preventDefault();
    if (this.busy()) return;
    const { key, password, confirmation } = this.form.getRawValue();
    this.error.set(checkNewPassword(password, confirmation));
    if (this.error()) return;
    this.busy.set(true);
    try {
      await this.session.recover(key, password, this.file());
      void navigator.storage?.persist?.();
      this.opened.emit();
    } catch (error) {
      this.error.set(describeError(error));
    } finally {
      this.busy.set(false);
    }
  }
}
