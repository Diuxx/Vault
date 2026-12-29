import { Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { Header } from './header';

@Component({
  selector: 'vault-shell',
  imports: [RouterOutlet, Header],
  template: `
    <div class="nz-app-shell">
      <div class="nz-app-decoration" aria-hidden="true">
        <div class="nz-spectrum"><div class="nz-spectrum__shape"></div></div>
      </div>
      <header vaultHeader class="nz-header"></header>
      <main class="nz-main"><router-outlet /></main>
      <footer class="nz-footer"><span>Vault, version de développement</span></footer>
    </div>
  `,
})
export class Shell {}
