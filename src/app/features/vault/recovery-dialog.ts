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
import { VaultSync } from '../../core/vault-sync';
import { formatRecoveryKey, markRecoveryNoted } from '../../domain/recovery-key';
import { describeError } from '../../domain/vault-error';
import { Dialog } from '../../shared/dialog';

/** Fiche de la clé de secours. Elle ne s'affiche qu'après le mot de passe maître, et ne se copie pas. */
@Component({
  selector: 'vault-recovery-dialog',
  imports: [Dialog, ReactiveFormsModule],
  template: `
    <vault-dialog title="Clé de secours" (closed)="closed.emit()">
      @if (replacing()) {
        <p>
          Si quelqu’un a pu voir ta clé, remplace-la : l’ancienne n’ouvrira plus le coffre. Tes autres
          appareils te demanderont une fois ton mot de passe maître, dans Sauvegarde.
        </p>
        <p>
          <strong>Ce que ça ne protège pas :</strong> les exports déjà faits et les anciennes versions
          que Google Drive garde environ 30 jours s’ouvrent toujours avec l’ancienne clé. Supprime tes
          vieux exports. Si quelqu’un a pu avoir la clé et un de ces fichiers, change aussi les mots de
          passe qu’il contient.
        </p>
      } @else {
        <p>
          <strong>Écris cette clé quelque part !</strong> Elle rouvre le coffre si tu oublies ton mot de
          passe maître. Garde-la sur papier, en lieu sûr : avec elle et ton fichier, n’importe qui peut
          ouvrir le coffre.
        </p>
      }
      @if (revealed()) {
        @if (replaced()) {
          @if (sync.pending()) {
            <div class="nz-alert nz-alert-warning" role="status">
              Clé remplacée ici, mais pas encore dans Google Drive : l’ancienne y ouvre toujours le
              coffre. Garde Vault ouvert jusqu’à l’envoi.
            </div>
          } @else {
            <div class="nz-alert nz-alert-success" role="status">
              Clé remplacée. Jette l’ancienne et note celle-ci.
            </div>
          }
        }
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
          @if (!replaced()) {
            <button class="nz-button nz-button-ghost" type="button" (click)="askToReplace()">
              Remplacer la clé
            </button>
          }
          <button class="nz-button nz-button-secondary" type="button" (click)="closed.emit()">
            Fermer
          </button>
        </div>
      } @else {
        <form class="nz-form-panel" (submit)="submit($event)">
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
            <button
              class="nz-button"
              [class]="replacing() ? 'nz-button-danger' : 'nz-button-primary'"
              [disabled]="busy()"
            >
              @if (replacing()) {
                {{ busy() ? 'Remplacement…' : 'Remplacer la clé' }}
              } @else {
                {{ busy() ? 'Vérification…' : 'Afficher la clé' }}
              }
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
  /** Vrai si le mot de passe maître demandé sert à remplacer la clé. */
  protected readonly replacing = signal(false);
  protected readonly replaced = signal(false);
  protected readonly error = signal('');
  protected readonly busy = signal(false);
  protected readonly sync = inject(VaultSync);
  private readonly session = inject(VaultSession);
  private readonly recovery = computed(() => this.session.content().recovery);
  protected readonly key = computed(() => formatRecoveryKey(this.recovery()?.key ?? ''));
  protected readonly notedAt = computed(() => this.recovery()?.notedAt);
  private readonly field = viewChild<ElementRef<HTMLInputElement>>('field');

  constructor() {
    afterNextRender(() => this.field()?.nativeElement.focus());
  }

  protected askToReplace() {
    this.error.set('');
    this.revealed.set(false);
    this.replacing.set(true);
  }

  protected async submit(event: Event) {
    event.preventDefault();
    if (this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    try {
      if (!this.replacing()) await this.session.checkMasterPassword(this.password.value);
      else if (await this.sync.replaceRecoveryKey(this.password.value)) {
        this.replaced.set(true);
        this.replacing.set(false);
      } else {
        this.error.set(
          'La clé n’a pas été remplacée : Google Drive n’a pas confirmé la dernière version. Vérifie la synchronisation dans Sauvegarde, puis réessaie.',
        );
        return;
      }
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
