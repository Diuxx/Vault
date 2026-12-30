import { afterNextRender, Component, computed, ElementRef, inject, viewChild } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';
import { menu } from '../app.menu';
import { describeIdentityError } from '../core/identity-api';
import { Notifications } from '../core/notifications';
import { SyncStatus } from '../core/sync-status';
import { VaultLock } from '../core/vault-lock';
import { VaultSync } from '../core/vault-sync';
import { Icon } from '../shared/icon';
import { ThemeToggle } from '../shared/theme-toggle';

@Component({
  selector: 'header[vaultHeader]',
  imports: [RouterLink, RouterLinkActive, Icon, ThemeToggle],
  templateUrl: './header.html',
})
export class Header {
  protected readonly menu = menu;
  protected readonly sync = inject(VaultSync);
  protected readonly status = inject(SyncStatus);
  private readonly notifications = inject(Notifications);
  protected readonly vaultLock = inject(VaultLock);
  private readonly profile = viewChild.required<ElementRef<HTMLDetailsElement>>('profile');

  protected readonly initial = computed(() => {
    const user = this.sync.user();
    return Array.from(user?.name || user?.email || '')[0]?.toUpperCase();
  });
  protected readonly picture = computed(() => {
    const url = this.sync.user()?.picture;
    return url?.startsWith('https://') ? url : null;
  });

  constructor() {
    afterNextRender(() => window.nicolabzComponents.initializeDropdown(this.profile().nativeElement));
  }

  protected async logout() {
    try {
      await this.sync.logout();
      this.notifications.show('Déconnecté de Google, aussi dans tes autres applications Nicolabz.');
    } catch (error) {
      this.notifications.show(describeIdentityError(error), { variant: 'error' });
    }
  }
}
