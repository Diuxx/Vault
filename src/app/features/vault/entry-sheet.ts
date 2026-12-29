import { Component, DestroyRef, inject, input, output, signal } from '@angular/core';
import { VaultEntry } from '../../domain/vault-content';
import { CopyButton } from '../../shared/copy-button';
import { Dialog } from '../../shared/dialog';
import { Icon } from '../../shared/icon';

const revealDuration = 10_000;

/** Fiche d'une entrée. C'est le seul endroit où un mot de passe enregistré peut s'afficher. */
@Component({
  selector: 'vault-entry-sheet',
  imports: [Dialog, Icon, CopyButton],
  templateUrl: './entry-sheet.html',
})
export class EntrySheet {
  readonly entry = input.required<VaultEntry>();
  readonly closed = output();
  readonly edited = output();
  readonly removed = output();

  /** Longueur fixe, pour ne pas révéler celle du mot de passe. */
  protected readonly mask = '••••••••••••';
  protected readonly revealed = signal(false);
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    inject(DestroyRef).onDestroy(() => clearTimeout(this.timer));
  }

  protected toggle() {
    clearTimeout(this.timer);
    this.revealed.update((revealed) => !revealed);
    if (this.revealed()) this.timer = setTimeout(() => this.revealed.set(false), revealDuration);
  }

  protected formatDate(date: string) {
    return new Date(date).toLocaleDateString('fr-FR', { dateStyle: 'long' });
  }
}
