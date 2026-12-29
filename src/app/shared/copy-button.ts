import { Component, inject, input, signal } from '@angular/core';
import { SecretClipboard } from '../core/secret-clipboard';
import { Icon } from './icon';

@Component({
  selector: 'button[vaultCopy]',
  imports: [Icon],
  host: { type: 'button', '[class.copied]': 'copied()', '(click)': 'copy()' },
  template: `
    <svg [vaultIcon]="copied() ? 'check' : 'copy'"></svg>
    @if (label()) {
      {{ copied() ? 'Copié' : label() }}
    }
  `,
})
export class CopyButton {
  /** Valeur à copier. Elle ne doit jamais entrer dans le gabarit. */
  readonly value = input.required<string>({ alias: 'vaultCopy' });
  /** Ce qui est copié, pour le message : « Mot de passe », « Identifiant »… */
  readonly name = input.required<string>();
  readonly label = input('');
  readonly secret = input(false);
  protected readonly copied = signal(false);
  private readonly clipboard = inject(SecretClipboard);

  protected async copy() {
    const done = this.secret()
      ? await this.clipboard.copySecret(this.value(), this.name())
      : await this.clipboard.copy(this.value(), this.name());
    if (!done) return;
    this.copied.set(true);
    setTimeout(() => this.copied.set(false), 1800);
  }
}
