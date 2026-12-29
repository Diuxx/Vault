import {
  afterNextRender,
  Component,
  ElementRef,
  inject,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { VaultSession } from '../../core/vault-session';
import { checkNewPassword, minimumLength } from '../../domain/master-password';
import { describeError } from '../../domain/vault-error';

@Component({
  selector: 'vault-change-password-dialog',
  imports: [ReactiveFormsModule],
  template: `
    <dialog
      #dialog
      class="nz-dialog"
      aria-labelledby="change-title"
      (cancel)="keepOpenWhileBusy($event)"
      (close)="notifyClosed()"
    >
      <h2 id="change-title">Changer le mot de passe maître</h2>
      <form class="nz-form-panel" [formGroup]="form" (submit)="change($event)">
        <label for="current">Actuel</label>
        <input id="current" type="password" autocomplete="off" required formControlName="current" />
        <label for="next">Nouveau, {{ minimumLength }} caractères minimum</label>
        <input id="next" type="password" autocomplete="off" required formControlName="next" />
        <label for="confirmation">Confirme-le</label>
        <input
          id="confirmation"
          type="password"
          autocomplete="off"
          required
          formControlName="confirmation"
        />
        <div class="nz-alert nz-alert-error" role="alert">{{ error() }}</div>
        <div class="nz-dialog-actions">
          <button
            class="nz-button nz-button-secondary"
            type="button"
            [disabled]="busy()"
            (click)="dialog.close()"
          >
            Annuler
          </button>
          <button class="nz-button nz-button-primary" [disabled]="busy()">
            {{ busy() ? 'Changement…' : 'Changer' }}
          </button>
        </div>
      </form>
    </dialog>
  `,
})
export class ChangePasswordDialog {
  /** Vaut true si le mot de passe a été changé. */
  readonly closed = output<boolean>();
  private changed = false;
  protected readonly minimumLength = minimumLength;
  protected readonly form = new FormGroup({
    current: new FormControl('', { nonNullable: true }),
    next: new FormControl('', { nonNullable: true }),
    confirmation: new FormControl('', { nonNullable: true }),
  });
  protected readonly error = signal('');
  protected readonly busy = signal(false);
  private readonly session = inject(VaultSession);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  constructor() {
    afterNextRender(() => this.dialog().nativeElement.showModal());
  }

  protected async change(event: Event) {
    event.preventDefault();
    if (this.busy()) return;
    const { current, next, confirmation } = this.form.getRawValue();
    this.error.set(checkNewPassword(next, confirmation));
    if (this.error()) return;
    this.busy.set(true);
    try {
      await this.session.changeMasterPassword(current, next);
      this.changed = true;
      this.dialog().nativeElement.close();
    } catch (error) {
      this.error.set(describeError(error));
    } finally {
      this.busy.set(false);
      if (!this.dialog().nativeElement.open) this.notifyClosed();
    }
  }

  protected keepOpenWhileBusy(event: Event) {
    if (this.busy()) event.preventDefault();
  }

  // Le navigateur peut forcer la fermeture pendant le calcul : attendre alors le vrai résultat.
  protected notifyClosed() {
    if (!this.busy()) this.closed.emit(this.changed);
  }
}
