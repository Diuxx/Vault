import {
  afterNextRender,
  Component,
  DestroyRef,
  ElementRef,
  inject,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { describeError } from '../../domain/vault-error';
import { Dialog } from '../../shared/dialog';
import { LinkGuard } from './link-guard';

@Component({
  selector: 'vault-reveal-dialog',
  imports: [Dialog, ReactiveFormsModule],
  template: `
    <vault-dialog title="Éléments protégés" (closed)="closed.emit()">
      <p>
        Le même mot de passe que pour ouvrir Vault. Tous les éléments protégés s’affichent, puis se
        masquent après une minute sans activité.
      </p>
      <form class="nz-form-panel" (submit)="reveal($event)">
        <label for="reveal-password">Mot de passe maître</label>
        <input
          #field
          id="reveal-password"
          type="password"
          autocomplete="off"
          required
          aria-describedby="reveal-error"
          [formControl]="password"
        />
        <div id="reveal-error" class="nz-alert nz-alert-error" role="alert">{{ error() }}</div>
        <div class="nz-dialog-actions">
          <button class="nz-button nz-button-secondary" type="button" (click)="closed.emit()">
            Annuler
          </button>
          <button class="nz-button nz-button-primary" [disabled]="busy()">
            {{ busy() ? 'Vérification…' : 'Afficher' }}
          </button>
        </div>
      </form>
    </vault-dialog>
  `,
})
export class RevealDialog {
  readonly closed = output();
  readonly revealed = output();
  protected readonly password = new FormControl('', { nonNullable: true });
  protected readonly error = signal('');
  protected readonly busy = signal(false);
  private readonly guard = inject(LinkGuard);
  private readonly field = viewChild.required<ElementRef<HTMLInputElement>>('field');

  constructor() {
    afterNextRender(() => this.field().nativeElement.focus());
    inject(DestroyRef).onDestroy(() => this.guard.cancel());
  }

  protected async reveal(event: Event) {
    event.preventDefault();
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      if (await this.guard.reveal(this.password.value)) this.revealed.emit();
    } catch (error) {
      this.error.set(describeError(error));
      this.password.reset();
      this.field().nativeElement.focus();
    } finally {
      this.busy.set(false);
    }
  }
}
