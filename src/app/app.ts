import { Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { AppInstall } from './core/app-install';
import { AppUpdate } from './core/app-update';

@Component({
  selector: 'vault-root',
  imports: [RouterOutlet],
  template: '<router-outlet />',
})
export class App {
  constructor() {
    // Le navigateur propose l'installation une seule fois, dès le chargement.
    inject(AppInstall);
    inject(AppUpdate);
  }
}
