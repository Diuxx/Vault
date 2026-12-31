import {
  afterNextRender,
  Component,
  computed,
  ElementRef,
  inject,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { VaultSession } from '../../core/vault-session';
import { formatRecoveryKey, markRecoveryNoted } from '../../domain/recovery-key';
import { describeError } from '../../domain/vault-error';
import { Dialog } from '../../shared/dialog';

/** Fiche de la clé de secours. Elle ne s'affiche qu'après le mot de passe maître, et ne se copie pas. */
@Component({
  selector: 'vault-recovery-dialog',
  imports: [Dialog, ReactiveFormsModule],
  template: `
    <vault-dialog title="Clé de secours" (closed)="closed.emit()">
      <p>
        <strong>Écris cette clé quelque part !</strong> Elle rouvre le coffre si tu oublies ton mot de
        passe maître. Garde-la sur papier, en lieu sûr : avec elle et ton fichier, n’importe qui peut
        ouvrir le coffre.
      </p>
      @if (revealed()) {
        <output class="generated" aria-label="Clé de secours">{{ key() }}</output>
        @if (notedAt()) {
          <div class="nz-alert nz-alert-success" role="status">Clé notée. Le rappel est terminé.</div>
        } @else {
          <label class="nz-choice recovery-noted">
            <input #noted type="checkbox" [disabled]="busy()" (change)="confirmNoted(noted)" />
            <span>Je l’ai notée</span>
          </label>
        }
        <div class="nz-alert nz-alert-error" role="alert">{{ error() }}</div>
        <div class="nz-dialog-actions">
          <button class="nz-button nz-button-secondary" type="button" (click)="closed.emit()">
            Fermer
          </button>
        </div>
      } @else {
        <form class="nz-form-panel" (submit)="reveal($event)">
          <label for="recovery-password">Mot de passe maître</label>
          <input
            #field
            id="recovery-password"
            type="password"
            autocomplete="off"
            required
            aria-describedby="recovery-error"
            [formControl]="password"
          />
          <div id="recovery-error" class="nz-alert nz-alert-error" role="alert">{{ error() }}</div>
          <div class="nz-dialog-actions">
            <button class="nz-button nz-button-secondary" type="button" (click)="closed.emit()">
              Annuler
            </button>
            <button class="nz-button nz-button-primary" [disabled]="busy()">
              {{ busy() ? 'Vérification…' : 'Afficher la clé' }}
            </button>
          </div>
        </form>
      }
    </vault-dialog>
  `,
})
export class RecoveryDialog {
  readonly closed = output();
  protected readonly password = new FormControl('', { nonNullable: true });
  protected readonly revealed = signal(false);
  protected readonly error = signal('');
  protected readonly busy = signal(false);
  private readonly session = inject(VaultSession);
  private readonly recovery = computed(() => this.session.content().recovery);
  protected readonly key = computed(() => formatRecoveryKey(this.recovery()?.key ?? ''));
  protected readonly notedAt = computed(() => this.recovery()?.notedAt);
  private readonly field = viewChild<ElementRef<HTMLInputElement>>('field');

  constructor() {
    afterNextRender(() => this.field()?.nativeElement.focus());
  }

  protected async reveal(event: Event) {
    event.preventDefault();
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      await this.session.checkMasterPassword(this.password.value);
      this.revealed.set(true);
    } catch (error) {
      this.error.set(describeError(error));
      this.field()?.nativeElement.focus();
    } finally {
      this.password.reset();
      this.busy.set(false);
    }
  }

  protected async confirmNoted(field: HTMLInputElement) {
    this.busy.set(true);
    this.error.set('');
    try {
      await this.session.update((content) => markRecoveryNoted(content, new Date().toISOString()));
    } catch (error) {
      field.checked = false;
      this.error.set(describeError(error));
    } finally {
      this.busy.set(false);
    }
  }
}
