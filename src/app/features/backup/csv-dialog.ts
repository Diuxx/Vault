import { Component, computed, inject, input, OnInit, output, signal } from '@angular/core';
import { Notifications } from '../../core/notifications';
import { VaultSession } from '../../core/vault-session';
import { CsvError, CsvImport, importEntries, readCsvExport } from '../../domain/csv-import';
import { describeError } from '../../domain/vault-error';
import { Dialog } from '../../shared/dialog';

const maximumSize = 5 * 1024 * 1024;

/** Montre ce qu'un export CSV va ajouter, sans jamais afficher un mot de passe. */
@Component({
  selector: 'vault-csv-dialog',
  imports: [Dialog],
  templateUrl: './csv-dialog.html',
})
export class CsvDialog implements OnInit {
  readonly file = input.required<File>();
  readonly closed = output();
  protected readonly found = signal<CsvImport | null>(null);
  protected readonly error = signal('');
  protected readonly busy = signal(false);
  protected readonly count = computed(() => this.found()?.drafts.length ?? 0);
  private readonly session = inject(VaultSession);
  private readonly notifications = inject(Notifications);

  async ngOnInit() {
    try {
      if (this.file().size > maximumSize) throw new CsvError('Ce fichier dépasse 5 Mio.');
      this.found.set(readCsvExport(await this.file().text(), this.session.content()));
    } catch (error) {
      this.error.set(error instanceof CsvError ? error.message : describeError(error));
    }
  }

  protected async import() {
    const found = this.found();
    if (!found || this.busy()) return;
    this.busy.set(true);
    try {
      await this.session.update((content) =>
        importEntries(content, found.drafts, new Date().toISOString()),
      );
      const plural = this.count() > 1 ? 's' : '';
      this.notifications.show(
        `${this.count()} entrée${plural} importée${plural}. Supprime maintenant le fichier CSV, corbeille comprise.`,
        { variant: 'success', duration: 0 },
      );
      this.closed.emit();
    } catch (error) {
      this.error.set(describeError(error));
    } finally {
      this.busy.set(false);
    }
  }
}
