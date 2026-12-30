import { DestroyRef, inject, Injectable, signal } from '@angular/core';
import { Notifications } from '../../core/notifications';
import { activityEvents } from '../../core/vault-lock';
import { VaultSession } from '../../core/vault-session';

const delay = 60_000;

/**
 * Montre les éléments protégés après le mot de passe maître, puis les masque au bout d'une minute sans
 * activité. Fourni par la page : quitter le menu Warez masque tout.
 */
@Injectable()
export class LinkGuard {
  readonly visible = signal(false);
  /** Secondes avant de masquer. */
  readonly remaining = signal(0);
  private readonly session = inject(VaultSession);
  private readonly notifications = inject(Notifications);
  private timer: ReturnType<typeof setInterval> | undefined;
  private deadline = 0;
  private attempt = 0;

  constructor() {
    const extend = () => this.extend();
    const check = () => this.check();
    for (const event of activityEvents) {
      window.addEventListener(event, extend, { capture: true, passive: true });
    }
    // En arrière-plan, les minuteries s'arrêtent : vérifier l'heure au retour.
    document.addEventListener('visibilitychange', check);
    window.addEventListener('focus', check);
    inject(DestroyRef).onDestroy(() => {
      for (const event of activityEvents) window.removeEventListener(event, extend, { capture: true });
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('focus', check);
      this.cancel();
      if (this.visible()) this.hide();
    });
  }

  /** Échoue si le mot de passe est incorrect. Renvoie false si la demande a été annulée entre-temps. */
  async reveal(password: string) {
    const attempt = ++this.attempt;
    await this.session.checkMasterPassword(password);
    if (attempt !== this.attempt) return false;
    this.deadline = Date.now() + delay;
    this.visible.set(true);
    this.check();
    clearInterval(this.timer);
    this.timer = setInterval(() => this.check(), 1000);
    return true;
  }

  /** Abandonne une vérification en cours. */
  cancel() {
    this.attempt++;
  }

  hide() {
    clearInterval(this.timer);
    this.visible.set(false);
    // Un message peut nommer un élément protégé.
    this.notifications.clear();
  }

  private extend() {
    // Le premier geste après une longue veille doit masquer, pas prolonger.
    if (!this.visible() || this.check()) return;
    this.deadline = Date.now() + delay;
    this.check();
  }

  /** Renvoie true si le délai est passé. */
  private check() {
    if (!this.visible()) return false;
    this.remaining.set(Math.ceil((this.deadline - Date.now()) / 1000));
    if (this.remaining() > 0) return false;
    this.hide();
    this.notifications.show('Éléments protégés masqués après une minute sans activité.');
    return true;
  }
}
