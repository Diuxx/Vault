import { Component, computed, inject, input, output } from '@angular/core';
import { VaultSession } from '../../core/vault-session';
import { LinkTree } from '../../domain/links';
import { VaultLink } from '../../domain/vault-content';
import { CopyButton } from '../../shared/copy-button';
import { Dialog } from '../../shared/dialog';
import { Icon } from '../../shared/icon';

@Component({
  selector: 'vault-link-sheet',
  imports: [Dialog, Icon, CopyButton],
  template: `
    <vault-dialog [title]="link().title" (closed)="closed.emit()">
      <dl class="entry-fields">
        <div>
          <dt>Adresse</dt>
          <dd>{{ link().url }}</dd>
          <button
            class="nz-button nz-button-ghost nz-icon-button"
            [vaultCopy]="link().url"
            name="Lien"
            aria-label="Copier l’adresse"
          ></button>
        </div>
        <div>
          <dt>Dossier</dt>
          <dd>{{ place() }}</dd>
        </div>
        @if (link().note) {
          <div>
            <dt>Note</dt>
            <dd class="entry-notes">{{ link().note }}</dd>
          </div>
        }
        <div>
          <dt>Protection</dt>
          <dd>{{ protection() }}</dd>
        </div>
      </dl>
      <a
        class="nz-button nz-button-primary nz-control-lg entry-main-action"
        target="_blank"
        rel="noopener noreferrer"
        [href]="link().url"
      >
        <svg vaultIcon="external-link"></svg> Ouvrir le lien
      </a>
      <div class="nz-dialog-actions">
        <button class="nz-button nz-button-danger" type="button" (click)="removed.emit()">
          <svg vaultIcon="trash-2"></svg> Supprimer
        </button>
        <button class="nz-button nz-button-secondary" type="button" (click)="edited.emit()">
          <svg vaultIcon="pencil"></svg> Modifier
        </button>
      </div>
    </vault-dialog>
  `,
})
export class LinkSheet {
  readonly link = input.required<VaultLink>();
  readonly closed = output();
  readonly edited = output();
  readonly removed = output();
  private readonly session = inject(VaultSession);
  private readonly path = computed(() => new LinkTree(this.session.content()).path(this.link()));
  protected readonly place = computed(() =>
    ['Warez', ...this.path().map((folder) => folder.name)].join(' › '),
  );
  protected readonly protection = computed(() => {
    const folder = this.path().find((one) => one.locked);
    if (folder) return `Par le dossier « ${folder.name} »`;
    return this.link().locked ? 'Mot de passe maître' : 'Aucune';
  });
}
