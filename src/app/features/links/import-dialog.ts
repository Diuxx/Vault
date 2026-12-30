import { Component, computed, inject, input, OnInit, output, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { Notifications } from '../../core/notifications';
import { VaultSession } from '../../core/vault-session';
import {
  BookmarkError,
  BookmarkImport,
  importBookmarks,
  readBookmarks,
} from '../../domain/bookmark-import';
import { plural } from '../../domain/plural';
import { describeError } from '../../domain/vault-error';
import { Dialog } from '../../shared/dialog';
import { FilePicker } from '../../shared/file-picker';
import { Icon } from '../../shared/icon';
import { FolderPicker } from './folder-picker';

/** Les icônes des sites, incluses dans l'export, peuvent le rendre lourd. */
const maximumSize = 20 * 1024 * 1024;

@Component({
  selector: 'vault-bookmark-dialog',
  imports: [Dialog, Icon, FilePicker, FolderPicker, ReactiveFormsModule],
  templateUrl: './import-dialog.html',
})
export class ImportDialog implements OnInit {
  /** Dossier proposé pour ranger l'import. */
  readonly folderId = input<string | null>(null);
  readonly closed = output();
  protected readonly plural = plural;
  protected readonly found = signal<BookmarkImport | null>(null);
  protected readonly chosen = signal<ReadonlySet<number>>(new Set());
  protected readonly loose = signal(true);
  protected readonly destination = new FormControl<string | null>(null);
  protected readonly locked = new FormControl(false, { nonNullable: true });
  protected readonly error = signal('');
  protected readonly busy = signal(false);
  protected readonly count = computed(() => {
    const found = this.found();
    if (!found) return 0;
    const inside = found.folders.filter((_, index) => this.chosen().has(index));
    const loose = this.loose() ? found.loose.length : 0;
    return inside.reduce((sum, folder) => sum + folder.bookmarks.length, loose);
  });
  private readonly session = inject(VaultSession);
  private readonly notifications = inject(Notifications);

  ngOnInit() {
    this.destination.setValue(this.folderId());
  }

  protected async open(file: File) {
    this.error.set('');
    try {
      if (file.size > maximumSize) throw new BookmarkError('Ce fichier dépasse 20 Mio.');
      const found = readBookmarks(await file.text(), this.session.content());
      this.found.set(found);
      this.chosen.set(new Set(found.folders.keys()));
    } catch (error) {
      this.showError(error);
    }
  }

  /** Un dossier emporte ses sous-dossiers, et un sous-dossier a besoin de ses parents. */
  protected toggle(index: number) {
    const folders = this.found()!.folders;
    const chosen = new Set(this.chosen());
    if (chosen.has(index)) {
      chosen.delete(index);
      folders.forEach(({ parent }, child) => {
        if (parent !== null && !chosen.has(parent)) chosen.delete(child);
      });
    } else {
      chosen.add(index);
      for (let up = folders[index].parent; up !== null; up = folders[up].parent) chosen.add(up);
    }
    this.chosen.set(chosen);
  }

  protected async import() {
    const found = this.found();
    if (!found || this.busy()) return;
    this.busy.set(true);
    this.error.set('');
    const choice = {
      folders: this.chosen(),
      loose: this.loose(),
      destination: this.destination.value,
      locked: this.locked.value,
    };
    try {
      await this.session.update((content) =>
        importBookmarks(content, found, choice, new Date().toISOString()),
      );
      this.notifications.show(
        `${plural(this.count(), 'lien')} importé${this.count() > 1 ? 's' : ''}. Supprime maintenant le fichier de favoris, corbeille comprise.`,
        { variant: 'success', duration: 0 },
      );
      this.closed.emit();
    } catch (error) {
      this.showError(error);
    } finally {
      this.busy.set(false);
    }
  }

  private showError(error: unknown) {
    this.error.set(error instanceof BookmarkError ? error.message : describeError(error));
  }
}
