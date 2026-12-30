import { Component, inject, input } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { VaultSession } from '../../core/vault-session';
import { LinkTree } from '../../domain/links';

/** Bascule de protection, qui signale un dossier déjà protégé. */
@Component({
  selector: 'vault-protection-field',
  imports: [ReactiveFormsModule],
  host: { class: 'link-protection' },
  template: `
    <label class="nz-switch">
      <input type="checkbox" role="switch" [formControl]="control()" /> {{ label() }}
    </label>
    <p class="hint">{{ source() ?? hint() }}</p>
  `,
})
export class ProtectionField {
  readonly control = input.required<FormControl<boolean>>();
  readonly folder = input.required<FormControl<string | null>>();
  readonly label = input.required<string>();
  readonly hint = input.required<string>();
  private readonly session = inject(VaultSession);

  /** Lu à chaque rendu : la valeur d'un champ de formulaire n'est pas un signal. */
  protected source() {
    const tree = new LinkTree(this.session.content());
    const parent = tree.folder(this.folder().value);
    const locked = parent && [...tree.path(parent), parent].find((folder) => folder.locked);
    return locked ? `Déjà protégé par le dossier « ${locked.name} ».` : null;
  }
}
