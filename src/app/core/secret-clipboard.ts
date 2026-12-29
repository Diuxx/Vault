import { inject, Injectable } from '@angular/core';
import { Notifications } from './notifications';
import { Settings } from './settings';

/** Copie sans rien écrire dans la page, puis tente de vider le presse-papiers. */
@Injectable({ providedIn: 'root' })
export class SecretClipboard {
  private readonly notifications = inject(Notifications);
  private readonly settings = inject(Settings);
  private timer: ReturnType<typeof setTimeout> | undefined;
  private waitingForFocus = false;

  constructor() {
    window.addEventListener('focus', () => {
      if (this.waitingForFocus) void this.clear();
    });
  }

  async copy(text: string, name: string) {
    if (!(await write(text))) return this.reportRefusal();
    this.cancelClearing();
    this.notifications.show(`${name} copié.`);
    return true;
  }

  async copySecret(text: string, name: string) {
    if (!(await write(text))) return this.reportRefusal();
    this.cancelClearing();
    const seconds = this.settings.value().clipboardSeconds;
    this.timer = setTimeout(() => void this.clear(), seconds * 1000);
    this.notifications.show(`${name} copié. Effacement dans ${seconds} s.`, {
      action: { label: 'Vider', onClick: () => void this.clear() },
    });
    return true;
  }

  private async clear() {
    this.cancelClearing();
    // Le navigateur refuse d'écrire quand une autre fenêtre est active : reprendre au retour.
    if (!document.hasFocus()) {
      this.waitingForFocus = true;
      return;
    }
    if (await write('')) {
      this.notifications.show('Presse-papiers vidé.', { variant: 'success' });
      return;
    }
    this.notifications.show('Le navigateur demande ton accord pour vider le presse-papiers.', {
      variant: 'warning',
      duration: 0,
      action: { label: 'Vider', onClick: () => void this.clear() },
    });
  }

  private cancelClearing() {
    clearTimeout(this.timer);
    this.waitingForFocus = false;
  }

  private reportRefusal() {
    this.notifications.show('Copie refusée par le navigateur.', { variant: 'error' });
    return false;
  }
}

async function write(text: string) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}
