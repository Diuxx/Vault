import { afterNextRender, Component, ElementRef, inject, viewChild } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { menu } from '../app.menu';
import { VaultLock } from '../core/vault-lock';
import { Icon } from '../shared/icon';
import { ThemeToggle } from '../shared/theme-toggle';

@Component({
  selector: 'header[vaultHeader]',
  imports: [RouterLink, RouterLinkActive, Icon, ThemeToggle],
  templateUrl: './header.html',
})
export class Header {
  protected readonly menu = menu;
  protected readonly vaultLock = inject(VaultLock);
  private readonly profile = viewChild.required<ElementRef<HTMLDetailsElement>>('profile');

  constructor() {
    afterNextRender(() => window.nicolabzComponents.initializeDropdown(this.profile().nativeElement));
  }
}
