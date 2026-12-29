import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { VaultSession } from './vault-session';

export const requireUnlocked: CanActivateFn = () =>
  inject(VaultSession).unlocked() || inject(Router).parseUrl('/verrou');

export const requireLocked: CanActivateFn = () =>
  !inject(VaultSession).unlocked() || inject(Router).parseUrl('/coffre');
