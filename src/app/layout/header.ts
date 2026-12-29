import { afterNextRender, Component, ElementRef, inject, viewChild } from '@angular/core';
import { Router, RouterLink, RouterLinkActive } from '@angular/router';
import { menu } from '../app.menu';
import { VaultSession } from '../core/vault-session';
import { Icon } from '../shared/icon';
import { ThemeToggle } from '../shared/theme-toggle';

@Component({
  selector: 'header[vaultHeader]',
  imports: [RouterLink, RouterLinkActive, Icon, ThemeToggle],
  templateUrl: './header.html',
})
export class Header {
  protected readonly menu = menu;
  private readonly session = inject(VaultSession);
  private readonly router = inject(Router);
  private readonly profile = viewChild.required<ElementRef<HTMLDetailsElement>>('profile');

  constructor() {
    afterNextRender(() => window.nicolabzComponents.initializeDropdown(this.profile().nativeElement));
  }

  protected lock() {
    this.session.lock();
    void this.router.navigateByUrl('/verrou');
  }
}
