import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { Notifications } from '../../core/notifications';
import { SyncStatus } from '../../core/sync-status';
import { VaultSession } from '../../core/vault-session';
import { availableFilters, EntryFilter, findEntries } from '../../domain/entry-search';
import { deleteEntry, restoreEntry, VaultContent, VaultEntry } from '../../domain/vault-content';
import { describeError } from '../../domain/vault-error';
import { CopyButton } from '../../shared/copy-button';
import { Icon } from '../../shared/icon';
import { toneClass } from './category-tone';
import { EntryForm } from './entry-form';
import { EntrySheet } from './entry-sheet';
import { RecoveryDialog } from './recovery-dialog';

@Component({
  selector: 'vault-vault-page',
  imports: [RouterLink, Icon, CopyButton, EntrySheet, EntryForm, RecoveryDialog],
  templateUrl: './vault-page.component.html',
})
export class VaultPage {
  private readonly session = inject(VaultSession);
  private readonly notifications = inject(Notifications);
  protected readonly status = inject(SyncStatus);
  protected readonly toneClass = toneClass;

  protected readonly entries = computed(() => this.session.content().entries);
  protected readonly recovery = computed(() => this.session.content().recovery);
  protected readonly query = signal('');
  protected readonly chosenFilter = signal<EntryFilter>('Tout');
  protected readonly filters = computed(() => availableFilters(this.entries()));
  /** La catégorie choisie disparaît avec sa dernière entrée : revenir alors à « Tout ». */
  protected readonly filter = computed(() =>
    this.filters().includes(this.chosenFilter()) ? this.chosenFilter() : 'Tout',
  );
  protected readonly found = computed(() => findEntries(this.entries(), this.query(), this.filter()));
  protected readonly summary = computed(() => {
    const count = this.entries().length;
    return `${count} entrée${count > 1 ? 's' : ''}.`;
  });

  /** Fenêtre ouverte. Un formulaire sans `id` crée une entrée. */
  protected readonly view = signal<{ kind: 'sheet' | 'form' | 'recovery'; id?: string } | null>(null);
  protected readonly selected = computed(() =>
    this.entries().find((entry) => entry.id === this.view()?.id),
  );

  protected clearSearch() {
    this.query.set('');
    this.chosenFilter.set('Tout');
  }

  protected async remove(entry: VaultEntry) {
    const removed = await this.update((content) => deleteEntry(content, entry.id, now()));
    if (!removed) return;
    this.view.set(null);
    this.notifications.show(`${entry.title} supprimé.`, {
      duration: 8000,
      action: {
        label: 'Annuler',
        onClick: () => void this.update((content) => restoreEntry(content, entry, now())),
      },
    });
  }

  private async update(change: (content: VaultContent) => VaultContent) {
    try {
      await this.session.update(change);
      return true;
    } catch (error) {
      this.notifications.show(describeError(error), { variant: 'error', duration: 0 });
      return false;
    }
  }
}

function now() {
  return new Date().toISOString();
}
