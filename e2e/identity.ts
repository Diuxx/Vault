import { BrowserContext } from '@playwright/test';

/** Imite les routes de Nicolabz Identity que Vault utilise, avec un seul fichier partagé. */
export class FakeIdentity {
  user = {
    id: 1,
    name: 'Camille Exemple',
    email: 'camille@example.org',
    picture: null as string | null,
  };
  document: { version: number; data: any } = { version: 0, data: null };
  driveExpired = false;
  writes = 0;
  /** Appelé à la réception d'un envoi, avant de le traiter. */
  beforeWrite?: () => Promise<void>;

  /** Branche un appareil. `signedIn` dit s'il a déjà une session. */
  async connect(context: BrowserContext, signedIn = false) {
    const device = { signedIn };
    await context.route('http://localhost:3000/**', async (route) => {
      const request = route.request();
      const url = new URL(request.url());
      const reply = (status: number, body: object) =>
        route.fulfill({
          status,
          json: body,
          headers: {
            'Access-Control-Allow-Origin': 'http://localhost:4180',
            'Access-Control-Allow-Credentials': 'true',
          },
        });
      const refuse = (status: number, code: string) => reply(status, { error: { code, message: code } });

      if (url.pathname.startsWith('/auth/')) {
        device.signedIn = true;
        this.driveExpired = false;
        const back = new URL(url.searchParams.get('return_to')!);
        back.searchParams.set('auth', 'connected');
        return route.fulfill({ status: 302, headers: { Location: back.href } });
      }
      if (url.pathname === '/api/session') {
        const user = device.signedIn ? this.user : null;
        return reply(200, { authenticated: device.signedIn, user, driveConnected: device.signedIn });
      }
      if (url.pathname === '/api/logout') {
        device.signedIn = false;
        return reply(200, { ok: true });
      }
      if (!device.signedIn) return refuse(401, 'UNAUTHENTICATED');
      if (url.pathname !== '/api/sync/vault') return refuse(404, 'UNKNOWN_APP');
      if (this.driveExpired) return refuse(409, 'DRIVE_RECONNECT_REQUIRED');
      if (request.method() === 'PUT') {
        await this.beforeWrite?.();
        const { version, data } = request.postDataJSON();
        if (version !== this.document.version) return refuse(409, 'SYNC_CONFLICT');
        this.document = { version: version + 1, data };
        this.writes++;
      }
      return reply(200, { appId: 'vault', updatedAt: null, ...this.document });
    });
    return device;
  }
}
