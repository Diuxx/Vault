import { Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { VaultSession } from '../../core/vault-session';
import { Icon } from '../../shared/icon';
import { ThemeToggle } from '../../shared/theme-toggle';
import { CreateForm } from './create-form';
import { UnlockForm } from './unlock-form';

@Component({
  selector: 'vault-gate-page',
  imports: [Icon, ThemeToggle, CreateForm, UnlockForm],
  templateUrl: './gate-page.component.html',
})
export class GatePage {
  private readonly router = inject(Router);
  protected readonly state = signal<'loading' | 'missing' | 'locked' | 'failed'>('loading');

  constructor() {
    inject(VaultSession)
      .exists()
      .then((exists) => this.state.set(exists ? 'locked' : 'missing'))
      .catch((error) => {
        console.error(error);
        this.state.set('failed');
      });
  }

  protected enter() {
    void this.router.navigateByUrl('/coffre');
  }
}
