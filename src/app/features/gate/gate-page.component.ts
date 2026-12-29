import { Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { describeIdentityError } from '../../core/identity-api';
import { VaultSession } from '../../core/vault-session';
import { VaultSync } from '../../core/vault-sync';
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
  private readonly session = inject(VaultSession);
  private readonly sync = inject(VaultSync);
  protected readonly state = signal<'loading' | 'welcome' | 'missing' | 'locked' | 'failed'>('loading');
  protected readonly error = signal('');
  protected readonly busy = signal(false);

  constructor() {
    void this.start();
  }

  protected async connect() {
    this.busy.set(true);
    await this.useAccount(() => this.sync.link());
    this.busy.set(false);
  }

  protected enter() {
    void this.router.navigateByUrl('/coffre');
  }

  private async start() {
    try {
      this.state.set((await this.session.exists()) ? 'locked' : 'welcome');
    } catch (error) {
      console.error(error);
      return this.state.set('failed');
    }
    await this.useAccount(() => this.sync.resumeLinking());
    // Retire de l'adresse ce que Nicolabz Identity y a ajouté au retour.
    if (location.search && this.router.url.startsWith('/verrou')) {
      void this.router.navigateByUrl('/verrou', { replaceUrl: true });
    }
  }

  /** Relie le compte, puis récupère son coffre si cet appareil n'en a pas. */
  private async useAccount(link: () => Promise<boolean>) {
    this.error.set('');
    try {
      if (!(await link()) || this.state() !== 'welcome') return;
      this.state.set((await this.sync.download()) ? 'locked' : 'missing');
    } catch (error) {
      this.error.set(describeIdentityError(error));
    }
  }
}
