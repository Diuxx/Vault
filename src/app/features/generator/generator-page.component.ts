import { Component, computed, inject, signal } from '@angular/core';
import { Settings } from '../../core/settings';
import {
  generatePassword,
  GeneratorOptions,
  lengthLimits,
  strength,
} from '../../domain/password-generator';
import { CopyButton } from '../../shared/copy-button';
import { Icon } from '../../shared/icon';

@Component({
  selector: 'vault-generator-page',
  imports: [Icon, CopyButton],
  templateUrl: './generator-page.component.html',
})
export class GeneratorPage {
  private readonly settings = inject(Settings);
  protected readonly limits = lengthLimits;
  protected readonly choices = [
    { name: 'uppercase', label: 'Majuscules' },
    { name: 'digits', label: 'Chiffres' },
    { name: 'symbols', label: 'Symboles' },
  ] as const;
  protected readonly options = computed(() => this.settings.value().generator);
  protected readonly password = signal(generatePassword(this.options()));
  protected readonly strengthLabel = computed(() => {
    const bits = strength(this.options());
    const level =
      bits < 60 ? 'Trop court pour un compte important' : bits < 90 ? 'Solide' : 'Très solide';
    return `${level} (${bits} bits)`;
  });

  protected renew() {
    this.password.set(generatePassword(this.options()));
  }

  protected toggle(name: 'uppercase' | 'digits' | 'symbols', enabled: boolean) {
    this.change({ [name]: enabled });
  }

  protected change(changes: Partial<GeneratorOptions>) {
    this.settings.change({ generator: { ...this.options(), ...changes } });
    this.renew();
  }
}
