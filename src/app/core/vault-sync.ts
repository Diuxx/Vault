import { computed, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { FileMark, markOf, parseEnvelope, VaultEnvelope } from '../domain/vault-envelope';
import { VaultError } from '../domain/vault-error';
import { describeIdentityError, IdentityApi, IdentityError, IdentityUser } from './identity-api';
import { Notifications } from './notifications';
import { isSameMark } from './reconcile';
import { VaultSession } from './vault-session';
import { SyncRecord, VaultStorage } from './vault-storage';

export type SyncState =
  /** Coffre jamais relié à un compte. */
  | 'off'
  | 'syncing'
  | 'synced'
  | 'unreachable'
  | 'signed-out'
  | 'drive-refused'
  | 'other-account'
  | 'other-password'
  | 'failed';

const retryDelay = 60_000;
/** Au verrou, une faute de frappe ne doit pas faire attendre longtemps le réseau. */
const quickTimeout = 8_000;
const linkingKey = 'vault-linking';
const driveRefusals = ['DRIVE_NOT_CONNECTED', 'DRIVE_RECONNECT_REQUIRED', 'DRIVE_ACCESS_DENIED'];
/** Garde le fichier chiffré de l'appareil et celui de Google Drive au même contenu. */
@Injectable({ providedIn: 'root' })
export class VaultSync {
  private readonly api = inject(IdentityApi);
  private readonly session = inject(VaultSession);
  private readonly storage = inject(VaultStorage);
  private readonly notifications = inject(Notifications);
  private readonly record = signal<SyncRecord | null>(null);
  private running: Promise<void> | null = null;
  private retry: ReturnType<typeof setTimeout> | undefined;

  readonly state = signal<SyncState>('off');
  readonly failure = signal('');
  readonly user = signal<IdentityUser | null>(null);
  readonly linked = computed(() => this.record() !== null);
  /** Faux si le coffre ne doit pas rester sur cet appareil après le verrouillage. */
  readonly localCopy = signal(true);
  // Après les signaux que la lecture remplit.
  private readonly loaded = this.load();
  readonly syncedAt = computed(() => this.record()?.syncedAt ?? null);
  /** Vrai si l'appareil a des changements que Drive n'a pas confirmés. */
  readonly pending = computed(() => {
    const envelope = this.session.envelope();
    const record = this.record();
    return envelope !== null && record !== null && !isSameMark(markOf(envelope), record.base);
  });
  /** Vrai si verrouiller maintenant perdrait des changements. */
  readonly unsaved = computed(() => this.pending() && !this.localCopy());

  constructor() {
    let wasUnlocked = false;
    effect(() => {
      // Lire le fichier, et pas seulement `pending`, relance l'envoi à chaque changement en attente.
      const unlocked = this.session.envelope() !== null;
      const needed = unlocked && (!wasUnlocked || this.pending());
      wasUnlocked = unlocked;
      if (needed) untracked(() => void this.sync());
    });
    window.addEventListener('online', () => void this.sync());
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') void this.sync();
    });
    window.addEventListener('beforeunload', (event) => {
      if (this.unsaved()) event.preventDefault();
    });
  }

  /** Synchronise. Une demande faite pendant une synchronisation en cours attend sa fin. */
  sync(): Promise<void> {
    this.running ??= this.run().finally(() => {
      this.running = null;
    });
    return this.running;
  }

  /** Ouvre le coffre de Drive avec son propre mot de passe maître. Échoue s'il est incorrect. */
  async syncWithPassword(password: string) {
    await this.running;
    const attempt = this.exchange(password);
    // Une synchronisation demandée entre-temps attend celle-ci au lieu de la doubler.
    this.running = attempt
      .catch(() => {})
      .finally(() => {
        this.running = null;
      });
    try {
      await attempt;
    } catch (error) {
      if (!(error instanceof VaultError) || error.code !== 'wrong-password') return this.report(error);
      this.state.set('other-password');
      throw error;
    }
  }

  /**
   * Relie l'appareil au compte connecté. Sinon, part vers la connexion Google et renvoie false :
   * `resumeLinking` termine au retour. `keepCopy` ne compte que si
   * l'appareil n'a pas encore de coffre.
   */
  async link(keepCopy = true, canRedirect = true) {
    await this.loaded;
    const { authenticated, user, driveConnected } = await this.api.session();
    if (!authenticated || !user || !driveConnected) {
      if (!canRedirect) return false;
      sessionStorage.setItem(linkingKey, keepCopy ? 'copy' : 'no-copy');
      this.api.redirect(authenticated ? 'drive' : 'google');
      return false;
    }
    this.user.set(user);
    const known = this.record();
    const blank = (await this.storage.read()) === undefined;
    // Sans coffre sur l'appareil, changer de compte ne mélange rien.
    if (known && known.userId !== user.id && !blank) {
      this.state.set('other-account');
      return false;
    }
    if (blank && !keepCopy) {
      await this.storage.setLocalCopy(false, null);
      this.localCopy.set(false);
    }
    if (known?.userId !== user.id) await this.save({ userId: user.id, base: null, syncedAt: null });
    void this.sync();
    return true;
  }

  /** Au retour de Google, termine le lien demandé avant le départ. */
  async resumeLinking() {
    const choice = sessionStorage.getItem(linkingKey);
    if (!choice) return false;
    sessionStorage.removeItem(linkingKey);
    return this.link(choice === 'copy', false);
  }

  reconnect() {
    // Quitter la page perdrait les changements : se connecter dans un autre onglet.
    this.api.redirect(this.state() === 'drive-refused' ? 'drive' : 'google', this.unsaved());
  }

  /**
   * Garde ou efface la copie du coffre ouvert sur cet appareil. Elle n'est effacée qu'une fois la
   * dernière version confirmée dans Drive. Renvoie false si ce n'est pas le cas.
   */
  async keepLocalCopy(keep: boolean) {
    await this.loaded;
    if (!keep) {
      await this.sync();
      if (this.state() !== 'synced' || this.pending()) return false;
    }
    const envelope = this.session.envelope();
    if (!envelope) throw new VaultError('locked');
    // Échoue si le coffre a changé depuis la confirmation de Drive.
    await this.storage.setLocalCopy(keep, envelope);
    this.localCopy.set(keep);
    if (keep) void navigator.storage?.persist?.();
    return true;
  }

  async logout() {
    await this.api.logout();
    this.user.set(null);
    if (this.record()) this.state.set('signed-out');
  }

  /** Vrai si cet appareil ne garde pas de copie : son coffre doit alors venir de Drive. */
  async needsDownload() {
    // Un autre onglet a pu changer ce choix.
    this.localCopy.set(await this.storage.hasLocalCopy());
    return !this.localCopy();
  }

  /** Récupère le coffre de Drive sur un appareil qui n'en a pas. Renvoie false s'il n'existe pas. */
  async download() {
    // Un envoi encore en cours au verrouillage changerait la base sous le fichier relu ici.
    await this.running;
    const { data } = await this.api.read();
    if (data === null) return false;
    const envelope = parseEnvelope(data);
    await this.storage.replace(null, envelope);
    await this.confirm(envelope);
    return true;
  }

  /**
   * Le mot de passe maître a pu changer sur un autre appareil. Si celui-ci n'a rien à envoyer, essaie
   * d'ouvrir le coffre de Drive à la place du sien. Renvoie false si ce n'est pas possible.
   */
  async unlockFromDrive(password: string) {
    await this.loaded;
    const record = this.record();
    if (!record) return false;
    try {
      const stored = parseEnvelope(await this.storage.read());
      if (!isSameMark(markOf(stored), record.base)) return false;
      const { user } = await this.api.session(quickTimeout);
      if (user?.id !== record.userId) return false;
      const remote = parseEnvelope((await this.api.read(quickTimeout)).data);
      if (markOf(remote).key === markOf(stored).key) return false;
      await this.session.unlockWith(password, remote, stored);
      await this.confirm(remote);
      return true;
    } catch {
      return false;
    }
  }

  /**
   * Remplace le coffre oublié par un coffre vide, sur l'appareil puis dans Drive s'il y est relié.
   * Lit Drive d'abord : sans réponse, rien n'est effacé.
   */
  async startOver(password: string) {
    await this.loaded;
    await this.running;
    const record = this.record();
    if (!record) return this.session.startOver(password, async () => {});
    const { user } = await this.api.session();
    if (user?.id !== record.userId) throw new IdentityError('UNAUTHENTICATED');
    const { data } = await this.api.read();
    const base = data === null ? null : markOf(parseEnvelope(data));
    // Prendre le fichier de Drive comme base autorise la synchronisation à le remplacer, sauf si un
    // autre appareil écrit entre-temps. L'enregistrer avant le remplacement y enverrait l'ancien coffre.
    await this.session.startOver(password, () => this.save({ ...record, base, syncedAt: null }));
  }

  /**
   * Remplace la clé de secours. Renvoie false, sans rien changer, si Drive n'a pas confirmé la dernière
   * version : un changement venu d'un autre appareil pourrait ensuite ramener l'ancienne clé.
   */
  async replaceRecoveryKey(password: string) {
    await this.loaded;
    if (this.linked()) {
      await this.sync();
      if (this.state() !== 'synced' || this.pending()) return false;
    }
    await this.session.replaceRecoveryKey(password);
    return true;
  }

  private async load() {
    try {
      this.localCopy.set(await this.storage.hasLocalCopy());
      this.record.set((await this.storage.readSync()) ?? null);
    } catch (error) {
      // Le verrou signale déjà un stockage inaccessible.
      console.error(error);
    }
  }

  private async run() {
    try {
      // Un changement a pu arriver pendant l'envoi : recommencer jusqu'à ce que tout soit parti.
      do await this.exchange();
      while (this.state() === 'synced' && this.pending());
    } catch (error) {
      this.report(error);
    }
  }

  private async exchange(password?: string) {
    await this.loaded;
    clearTimeout(this.retry);
    const record = this.record();
    if (!record || !this.session.unlocked()) return;
    this.state.set('syncing');
    const { user } = await this.api.session();
    this.user.set(user);
    if (!user) return this.state.set('signed-out');
    if (user.id !== record.userId) return this.state.set('other-account');
    const sent = await this.exchangeFile(record.base, password);
    await this.confirm(sent);
    this.state.set('synced');
  }

  /** Renvoie le fichier désormais commun à l'appareil et à Drive. */
  private async exchangeFile(base: FileMark | null, password?: string): Promise<VaultEnvelope> {
    for (let attempt = 1; ; attempt++) {
      const remote = await this.api.read();
      const { envelope, push, merged } = await this.compare(remote.data, base, password);
      try {
        if (push) await this.api.write(remote.version, envelope);
        if (merged) this.notifications.show('Modifications de tes appareils réunies.');
        return envelope;
      } catch (error) {
        // Un autre appareil a écrit entre la lecture et l'envoi : relire et réunir de nouveau.
        const conflict = error instanceof IdentityError && error.code === 'SYNC_CONFLICT';
        if (!conflict || attempt === 3) throw error;
      }
    }
  }

  private async compare(file: unknown, base: FileMark | null, password?: string) {
    if (file === null) {
      const envelope = this.session.envelope();
      if (!envelope) throw new VaultError('locked');
      return { envelope, push: true, merged: false };
    }
    const { vault, push, merged } = await this.session.reconcile(file, base, password);
    return { envelope: vault.envelope, push, merged };
  }

  private confirm(envelope: VaultEnvelope) {
    const record = this.record();
    if (!record) throw new Error('Appareil non relié.');
    return this.save({ ...record, base: markOf(envelope), syncedAt: new Date().toISOString() });
  }

  private async save(record: SyncRecord) {
    await this.storage.writeSync(record);
    this.record.set(record);
  }

  private report(error: unknown) {
    const code = error instanceof IdentityError || error instanceof VaultError ? error.code : '';
    if (code === 'locked') return;
    if (code === 'UNAUTHENTICATED') return this.state.set('signed-out');
    if (driveRefusals.includes(code)) return this.state.set('drive-refused');
    if (code === 'other-password') return this.state.set('other-password');
    if (code === 'NETWORK_ERROR') this.state.set('unreachable');
    else {
      if (!code) console.error(error);
      this.failure.set(describeIdentityError(error));
      this.state.set('failed');
    }
    this.retry = setTimeout(() => void this.sync(), retryDelay);
  }
}
