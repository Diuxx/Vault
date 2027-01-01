import { Component, inject, signal } from '@angular/core';
import { Router } from '@angular/router';
import { describeIdentityError } from '../../core/identity-api';
import { VaultSession } from '../../core/vault-session';
import { exportTypes, readExport } from '../../core/vault-export';
import { VaultSync } from '../../core/vault-sync';
import { VaultEnvelope } from '../../domain/vault-envelope';
import { describeError } from '../../domain/vault-error';
import { FilePicker } from '../../shared/file-picker';
import { ThemeToggle } from '../../shared/theme-toggle';
import { UpdateBanner } from '../../shared/update-banner';
import { CreateForm } from './create-form';
import { RecoverForm } from './recover-form';
import { UnlockForm } from './unlock-form';

@Component({
  selector: 'vault-gate-page',
  imports: [ThemeToggle, CreateForm, RecoverForm, UnlockForm, FilePicker, UpdateBanner],
  templateUrl: './gate-page.component.html',
})
export class GatePage {
  private readonly router = inject(Router);
  private readonly session = inject(VaultSession);
  protected readonly sync = inject(VaultSync);
  /** « remote » : l'appareil ne garde pas de copie, le coffre est à récupérer dans Drive. */
  protected readonly state = signal<
    'loading' | 'welcome' | 'remote' | 'missing' | 'locked' | 'replace' | 'restore' | 'failed'
  >('loading');
  protected readonly exportTypes = exportTypes;
  protected readonly backup = signal<VaultEnvelope | undefined>(undefined);
  /** Vrai si la clé de secours remplace le mot de passe maître oublié. */
  protected readonly recovering = signal(false);
  protected readonly keepCopy = signal(true);
  protected readonly error = signal('');
  protected readonly busy = signal(false);

  constructor() {
    void this.start();
  }

  protected connect() {
    return this.useAccount(() => this.sync.link(this.keepCopy()));
  }

  protected async openExport(file: File) {
    this.error.set('');
    try {
      this.backup.set(await readExport(file));
      this.state.set('restore');
    } catch (error) {
      this.error.set(describeError(error));
    }
  }

  protected cancelRestore() {
    this.recovering.set(false);
    this.state.set('welcome');
  }

  /** Un coffre relié sera aussi effacé de Drive : se connecter avant de remplir le formulaire. */
  protected async startOver() {
    this.error.set('');
    this.busy.set(true);
    try {
      if (!this.sync.linked() || (await this.sync.link())) this.state.set('replace');
      else if (this.sync.state() === 'other-account') {
        this.error.set('Ce coffre est relié à un autre compte Google. Rien n’a été effacé.');
      }
    } catch (error) {
      this.error.set(describeIdentityError(error));
    } finally {
      this.busy.set(false);
    }
  }

  protected enter() {
    void this.router.navigateByUrl('/coffre');
  }

  private async start() {
    try {
      const remote = await this.sync.needsDownload();
      if (await this.session.exists()) this.state.set('locked');
      else this.state.set(remote ? 'remote' : 'welcome');
    } catch (error) {
      console.error(error);
      return this.state.set('failed');
    }
    await this.useAccount(async () => {
      const linked = await this.sync.resumeLinking();
      return linked || (this.state() === 'remote' && (await this.sync.link(true, false)));
    });
    // Retire de l'adresse ce que Nicolabz Identity y a ajouté au retour.
    if (location.search && this.router.url.startsWith('/verrou')) {
      void this.router.navigateByUrl('/verrou', { replaceUrl: true });
    }
  }

  /** Relie le compte, puis récupère son coffre si cet appareil n'en a pas. */
  private async useAccount(link: () => Promise<boolean>) {
    this.error.set('');
    this.busy.set(true);
    try {
      if (!(await link()) || !['welcome', 'remote'].includes(this.state())) return;
      this.state.set((await this.sync.download()) ? 'locked' : 'missing');
    } catch (error) {
      this.error.set(describeIdentityError(error));
    } finally {
      this.busy.set(false);
    }
  }
}
