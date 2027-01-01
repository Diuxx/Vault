import { Injectable } from '@angular/core';
import { VaultEnvelope } from '../domain/vault-envelope';
import { describeError } from '../domain/vault-error';

const appId = 'vault';
const defaultTimeout = 30_000;
// En local, utiliser localhost pour les deux services : le cookie de session en dépend.
const baseUrl =
  location.hostname === 'localhost' ? 'http://localhost:3000' : 'https://auth.nicolabz.dev';

export interface IdentityUser {
  readonly id: number;
  readonly name: string | null;
  readonly email: string;
  readonly picture: string | null;
}

export interface IdentitySession {
  readonly authenticated: boolean;
  readonly user: IdentityUser | null;
  readonly driveConnected: boolean;
}

export interface RemoteDocument {
  readonly version: number;
  /** Non vérifié. Null si Drive n'a pas encore de coffre. */
  readonly data: unknown;
}

const messages: Record<string, string> = {
  NETWORK_ERROR: 'La connexion à Nicolabz Identity a échoué. Vérifie le réseau, puis réessaie.',
  UNAUTHENTICATED: 'La connexion à Google a expiré. Recharge la page, puis recommence.',
  PAYLOAD_TOO_LARGE: 'Le coffre dépasse 1 Mio, la limite d’envoi. Raccourcis des notes.',
  UNKNOWN_APP: 'Vault n’est pas déclaré dans Nicolabz Identity.',
  ORIGIN_FORBIDDEN: 'L’adresse de Vault n’est pas déclarée dans Nicolabz Identity.',
};

export class IdentityError extends Error {
  constructor(readonly code: string) {
    super(messages[code] ?? `Google Drive n’a pas répondu correctement (${code}).`);
    this.name = 'IdentityError';
  }
}

export function describeIdentityError(error: unknown) {
  return error instanceof IdentityError ? error.message : describeError(error);
}

/** Client de Nicolabz Identity, qui gère la connexion Google et le stockage dans Drive. */
@Injectable({ providedIn: 'root' })
export class IdentityApi {
  session(timeout = defaultTimeout) {
    return this.request<IdentitySession>('/api/session', timeout);
  }

  logout() {
    return this.request('/api/logout', defaultTimeout, { method: 'POST' });
  }

  read(timeout = defaultTimeout) {
    return this.request<RemoteDocument>(`/api/sync/${appId}`, timeout);
  }

  /** Échoue avec SYNC_CONFLICT si `version` n'est plus la version de Drive. */
  write(version: number, data: VaultEnvelope) {
    return this.request<RemoteDocument>(`/api/sync/${appId}`, defaultTimeout, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ version, data }),
    });
  }

  /** Quitte Vault pour la page de connexion, ou d'autorisation de Drive, qui revient ensuite ici. */
  redirect(step: 'google' | 'drive', newTab = false) {
    const url = new URL(`/auth/${step}/start`, baseUrl);
    url.searchParams.set('app', appId);
    url.searchParams.set('return_to', `${location.origin}/verrou`);
    if (newTab) window.open(url, '_blank', 'noopener');
    else location.assign(url);
  }

  private async request<T>(path: string, timeout: number, options: RequestInit = {}): Promise<T> {
    let response: Response;
    let body: any;
    try {
      response = await fetch(new URL(path, baseUrl), {
        credentials: 'include',
        cache: 'no-store',
        signal: AbortSignal.timeout(timeout),
        ...options,
      });
      body = await response.json();
    } catch {
      throw new IdentityError('NETWORK_ERROR');
    }
    if (!response.ok) throw new IdentityError(body?.error?.code ?? `HTTP_${response.status}`);
    return body;
  }
}
