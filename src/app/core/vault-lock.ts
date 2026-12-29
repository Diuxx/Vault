import { effect, inject, Injectable } from '@angular/core';
import { Router } from '@angular/router';
import { Notifications } from './notifications';
import { Settings } from './settings';
import { VaultSession } from './vault-session';

const activityEvents = ['pointerdown', 'keydown', 'wheel'] as const;

/** Verrouille à la demande, ou après un temps sans activité. */
@Injectable({ providedIn: 'root' })
export class VaultLock {
  private readonly session = inject(VaultSession);
  private readonly settings = inject(Settings);
  private readonly notifications = inject(Notifications);
  private readonly router = inject(Router);
  private timer: ReturnType<typeof setTimeout> | undefined;
  private deadline = Infinity;

  constructor() {
    for (const event of activityEvents) {
      window.addEventListener(event, () => this.handleActivity(), { capture: true, passive: true });
    }
    // En arrière-plan ou en veille, les minuteries s'arrêtent : vérifier l'heure au retour.
    document.addEventListener('visibilitychange', () => this.lockIfExpired());
    window.addEventListener('focus', () => this.lockIfExpired());
    effect(() => {
      this.settings.value().lockMinutes;
      if (this.session.unlocked()) this.restart();
      else this.stop();
    });
  }

  lock(message?: string) {
    this.stop();
    this.session.lock();
    // Un message peut nommer une entrée.
    this.notifications.clear();
    void this.router.navigateByUrl('/verrou');
    if (message) this.notifications.show(message);
  }

  private handleActivity() {
    // Le premier geste après une longue veille doit verrouiller, pas prolonger.
    if (this.session.unlocked() && !this.lockIfExpired()) this.restart();
  }

  private lockIfExpired() {
    if (Date.now() < this.deadline) return false;
    this.lock(`Verrouillé après ${this.settings.value().lockMinutes} min d’inactivité.`);
    return true;
  }

  private restart() {
    const delay = this.settings.value().lockMinutes * 60_000;
    clearTimeout(this.timer);
    this.deadline = Date.now() + delay;
    this.timer = setTimeout(() => this.lockIfExpired(), delay);
  }

  private stop() {
    clearTimeout(this.timer);
    this.deadline = Infinity;
  }
}
