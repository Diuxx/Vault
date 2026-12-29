import { Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { VaultLock } from '../core/vault-lock';
import { UpdateBanner } from '../shared/update-banner';
import { Header } from './header';
import { LockDialog } from './lock-dialog';

@Component({
  selector: 'vault-shell',
  imports: [RouterOutlet, Header, LockDialog, UpdateBanner],
  template: `
    <div class="nz-app-shell">
      <div class="nz-app-decoration" aria-hidden="true">
        <div class="nz-spectrum"><div class="nz-spectrum__shape"></div></div>
      </div>
      <header vaultHeader class="nz-header"></header>
      <main class="nz-main">
        <vault-update-banner />
        <router-outlet />
      </main>
      <footer class="nz-footer"><span>Vault, version de développement</span></footer>
    </div>
    @if (vaultLock.waiting()) {
      <vault-lock-dialog />
    }
  `,
})
export class Shell {
  protected readonly vaultLock = inject(VaultLock);
}
