import { Component, computed, inject, input } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { VaultSession } from '../../core/vault-session';
import { LinkTree } from '../../domain/links';
import { LinkFolder } from '../../domain/vault-content';
import { LinkGuard } from './link-guard';

/** Choix d'un dossier, en retrait selon son niveau. */
@Component({
  selector: 'vault-folder-picker',
  imports: [ReactiveFormsModule],
  template: `
    <label for="folder">Ranger dans</label>
    <select id="folder" [formControl]="control()">
      <option [ngValue]="null">Warez, sans dossier</option>
      @for (choice of choices(); track choice.folder.id) {
        <option [ngValue]="choice.folder.id">
          {{ indent(choice.depth) }}{{ choice.folder.name
          }}{{ choice.folder.locked ? ' (protégé)' : '' }}
        </option>
      }
    </select>
  `,
})
export class FolderPicker {
  readonly control = input.required<FormControl<string | null>>();
  /** Dossier à déplacer : il ne peut pas aller dans son propre contenu. */
  readonly excluded = input<LinkFolder>();
  private readonly guard = inject(LinkGuard);
  private readonly session = inject(VaultSession);
  private readonly tree = computed(() => new LinkTree(this.session.content()));
  protected readonly choices = computed(() =>
    this.tree().choices(this.guard.visible(), this.excluded()),
  );

  protected indent(depth: number) {
    return '\u2003'.repeat(depth);
  }
}
