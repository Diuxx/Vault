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
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { VaultSession } from '../../core/vault-session';
import { VaultSync } from '../../core/vault-sync';
import { VaultEnvelope } from '../../domain/vault-envelope';
import { describeError, VaultError } from '../../domain/vault-error';

@Component({
  selector: 'vault-unlock-form',
  imports: [ReactiveFormsModule],
  template: `
    <h1>{{ file() ? 'Restaurer un export' : 'Coffre verrouillé' }}</h1>
    @if (file()) {
      <p>Entre le mot de passe maître que le coffre avait au moment de l’export.</p>
    }
    <form class="nz-form-panel" (submit)="unlock($event)">
      <label class="nz-field-label" for="password">Mot de passe maître</label>
      <input
        #field
        id="password"
        class="nz-control-lg"
        type="password"
        autocomplete="off"
        required
        aria-describedby="unlock-error"
        [attr.aria-invalid]="error() ? true : null"
        [formControl]="password"
      />
      <div id="unlock-error" class="nz-alert nz-alert-error" role="alert">{{ error() }}</div>
      <button class="nz-button nz-button-primary nz-control-lg" [disabled]="busy()">
        {{ busy() ? 'Ouverture…' : file() ? 'Restaurer' : 'Déverrouiller' }}
      </button>
    </form>
  `,
})
export class UnlockForm {
  /** Export à ouvrir et à garder, sur un appareil qui n'a pas de coffre. */
  readonly file = input<VaultEnvelope>();
  readonly opened = output();
  protected readonly password = new FormControl('', { nonNullable: true });
  protected readonly error = signal('');
  protected readonly busy = signal(false);
  private readonly session = inject(VaultSession);
  private readonly sync = inject(VaultSync);
  private readonly field = viewChild.required<ElementRef<HTMLInputElement>>('field');

  constructor() {
    afterNextRender(() => this.field().nativeElement.focus());
  }

  protected async unlock(event: Event) {
    event.preventDefault();
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      await this.open(this.password.value);
      this.opened.emit();
    } catch (error) {
      this.error.set(describeError(error));
      this.password.reset();
      this.field().nativeElement.focus();
    } finally {
      this.busy.set(false);
    }
  }

  private async open(password: string) {
    const file = this.file();
    if (file) {
      await this.session.unlockWith(password, file, null);
      void navigator.storage?.persist?.();
      return;
    }
    try {
      await this.session.unlock(password);
    } catch (error) {
      const wrong = error instanceof VaultError && error.code === 'wrong-password';
      if (!wrong || !(await this.sync.unlockFromDrive(password))) throw error;
    }
  }
}
