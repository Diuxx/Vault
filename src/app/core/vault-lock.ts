import { effect, inject, Injectable, signal } from '@angular/core';
import { Router } from '@angular/router';
import { Notifications } from './notifications';
import { Settings } from './settings';
import { VaultSession } from './vault-session';
import { VaultSync } from './vault-sync';

export const activityEvents = ['pointerdown', 'keydown', 'wheel'] as const;

/** Verrouille à la demande, ou après un temps sans activité. */
@Injectable({ providedIn: 'root' })
export class VaultLock {
  private readonly session = inject(VaultSession);
  private readonly sync = inject(VaultSync);
  private readonly settings = inject(Settings);
  private readonly notifications = inject(Notifications);
  private readonly router = inject(Router);
  private timer: ReturnType<typeof setTimeout> | undefined;
  private deadline = Infinity;

  /** Vrai si le verrouillage demandé attend l'envoi de changements qu'il ferait perdre. */
  readonly waiting = signal(false);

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
    effect(() => {
      if (this.waiting() && !this.sync.unsaved()) this.lock();
    });
  }

  /** Verrouille tout de suite, ou demande d'abord si des changements seraient perdus. */
  requestLock() {
    if (!this.sync.unsaved()) return this.lock();
    this.waiting.set(true);
    void this.sync.sync();
  }

  lock(message?: string) {
    this.stop();
    this.waiting.set(false);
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
    const lost = this.sync.unsaved() ? ' Des changements non envoyés à Drive ont été perdus.' : '';
    this.lock(`Verrouillé après ${this.settings.value().lockMinutes} min d’inactivité.${lost}`);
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
