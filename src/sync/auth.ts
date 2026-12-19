// Google sign-in with Google Identity Services (the token model). There is no backend: the access
// token lives in memory only and lasts about an hour; a silent request gets a new one, and when that
// is not possible the app asks the person to tap "Reconnect".
import { DRIVE_SCOPE, GOOGLE_SCOPES } from '../config/google';

export interface AuthUser {
  email: string;
  name?: string;
}

/** Signing in again by hand is needed: the silent refresh did not work. */
export class AuthRequired extends Error {
  constructor(readonly reason = 'interaction_required') {
    super('Sign-in needed');
    this.name = 'AuthRequired';
  }
}

export type AuthFailure = 'denied' | 'scope' | 'cancelled' | 'popup' | 'network';

export class AuthError extends Error {
  constructor(
    readonly failure: AuthFailure,
    message: string,
  ) {
    super(message);
    this.name = 'AuthError';
  }
}

interface TokenResponse {
  access_token?: string;
  expires_in?: number | string;
  error?: string;
  error_description?: string;
  scope?: string;
}
interface TokenClient {
  requestAccessToken(config?: { prompt?: string; hint?: string }): void;
}
export interface Gis {
  accounts: {
    oauth2: {
      initTokenClient(config: {
        client_id: string;
        scope: string;
        callback: (response: TokenResponse) => void;
        error_callback?: (error: { type: string; message?: string }) => void;
      }): TokenClient;
      revoke(token: string, done?: () => void): void;
    };
  };
}

declare global {
  interface Window {
    google?: Gis;
  }
}

const GIS_URL = 'https://accounts.google.com/gsi/client';
const ACCOUNT_KEY = 'rhinowlifts.account';
/** A token is renewed when less than this is left. */
const MARGIN_MS = 60_000;
const SILENT_TIMEOUT_MS = 15_000;

/** Loads Google's script on first use, so the app makes no request to Google until sign-in is wanted. */
export function loadGis(): Promise<Gis> {
  if (window.google?.accounts?.oauth2) return Promise.resolve(window.google);
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = GIS_URL;
    script.async = true;
    script.onload = () => (window.google?.accounts?.oauth2 ? resolve(window.google) : reject(new AuthError('network', 'Google sign-in did not load.')));
    script.onerror = () => {
      script.remove();
      reject(new AuthError('network', 'Could not reach Google.'));
    };
    document.head.append(script);
  });
}

export interface AuthDeps {
  loadGis?: () => Promise<Gis>;
  fetch?: typeof fetch;
  now?: () => number;
  storage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
}

export class GoogleAuth {
  private token: { value: string; expiresAt: number } | undefined;
  private refreshing: Promise<string> | undefined;
  private user: AuthUser | undefined;
  private readonly load: () => Promise<Gis>;
  private readonly doFetch: typeof fetch;
  private readonly now: () => number;
  private readonly storage: AuthDeps['storage'];

  constructor(
    private readonly clientId: string,
    deps: AuthDeps = {},
  ) {
    this.load = deps.loadGis ?? loadGis;
    this.doFetch = deps.fetch ?? ((input, init) => fetch(input, init));
    this.now = deps.now ?? Date.now;
    this.storage = deps.storage ?? safeStorage();
    this.user = this.remembered();
  }

  get configured(): boolean {
    return this.clientId !== '';
  }

  /** The account that signed in on this device before. Only a hint: nothing secret is kept. */
  remembered(): AuthUser | undefined {
    try {
      const raw = this.storage?.getItem(ACCOUNT_KEY);
      const v = raw ? (JSON.parse(raw) as AuthUser) : undefined;
      return v && typeof v.email === 'string' ? v : undefined;
    } catch {
      return undefined;
    }
  }

  private remember(user: AuthUser | undefined) {
    this.user = user;
    try {
      if (user) this.storage?.setItem(ACCOUNT_KEY, JSON.stringify(user));
      else this.storage?.removeItem(ACCOUNT_KEY);
    } catch {
      /* storage blocked: the person signs in again next time */
    }
  }

  private async request(prompt: '' | 'none', hint?: string): Promise<TokenResponse> {
    const gis = await this.load();
    return new Promise<TokenResponse>((resolve, reject) => {
      const timer =
        prompt === 'none' ? window.setTimeout(() => reject(new AuthRequired('timeout')), SILENT_TIMEOUT_MS) : undefined;
      const done = <T,>(fn: (v: T) => void) => (v: T) => {
        window.clearTimeout(timer);
        fn(v);
      };
      const client = gis.accounts.oauth2.initTokenClient({
        client_id: this.clientId,
        scope: GOOGLE_SCOPES,
        callback: done((r: TokenResponse) => {
          if (r.error) reject(prompt === 'none' ? new AuthRequired(r.error) : failure(r.error));
          else resolve(r);
        }),
        error_callback: done((e: { type: string }) => reject(prompt === 'none' ? new AuthRequired(e.type) : failure(e.type))),
      });
      client.requestAccessToken({ prompt, ...(hint ? { hint } : {}) });
    });
  }

  private accept(r: TokenResponse): string {
    if (!r.access_token) throw new AuthRequired('no_token');
    if (r.scope && !r.scope.split(' ').includes(DRIVE_SCOPE))
      throw new AuthError('scope', 'Google Drive access was not allowed. Sign in again and tick the Drive permission.');
    this.token = { value: r.access_token, expiresAt: this.now() + (Number(r.expires_in) || 3600) * 1000 };
    return r.access_token;
  }

  /** Signing in by hand. Call it from a tap, so the browser lets the Google window open. */
  async signIn(): Promise<AuthUser> {
    this.accept(await this.request('', this.user?.email));
    const user = await this.fetchUser();
    this.remember(user);
    return user;
  }

  /** Gets a token again for the account remembered on this device, without any window. */
  async restore(): Promise<AuthUser> {
    const hint = this.user?.email;
    if (!hint) throw new AuthRequired('no_account');
    this.accept(await this.request('none', hint));
    return this.user!;
  }

  /** A token that is good for at least another minute; a new one is requested silently when needed. */
  accessToken(): Promise<string> {
    if (this.token && this.token.expiresAt - this.now() > MARGIN_MS) return Promise.resolve(this.token.value);
    this.refreshing ??= this.request('none', this.user?.email)
      .then((r) => this.accept(r))
      .finally(() => {
        this.refreshing = undefined;
      });
    return this.refreshing;
  }

  /** Forgets a token the server refused, so the next request gets a fresh one. */
  invalidate(): void {
    this.token = undefined;
  }

  async signOut(): Promise<void> {
    const token = this.token?.value;
    this.token = undefined;
    this.remember(undefined);
    if (!token) return;
    try {
      const gis = await this.load();
      await new Promise<void>((resolve) => {
        const timer = window.setTimeout(resolve, 3000);
        gis.accounts.oauth2.revoke(token, () => {
          window.clearTimeout(timer);
          resolve();
        });
      });
    } catch {
      /* offline: the token expires on its own within the hour */
    }
  }

  private async fetchUser(): Promise<AuthUser> {
    const token = this.token?.value ?? '';
    let res: Response;
    try {
      res = await this.doFetch('https://www.googleapis.com/oauth2/v3/userinfo', { headers: { Authorization: `Bearer ${token}` } });
    } catch {
      throw new AuthError('network', 'Could not reach Google.');
    }
    if (!res.ok) throw new AuthError('network', 'Could not read the Google account.');
    const body = (await res.json()) as { email?: string; name?: string };
    if (!body.email) throw new AuthError('network', 'Could not read the Google account.');
    return { email: body.email, ...(body.name ? { name: body.name } : {}) };
  }
}

function failure(type: string): AuthError {
  switch (type) {
    case 'access_denied':
      return new AuthError('denied', 'Sign-in was not allowed.');
    case 'popup_closed':
      return new AuthError('cancelled', 'Sign-in was cancelled.');
    case 'popup_failed_to_open':
      return new AuthError('popup', 'The Google window was blocked. Allow pop-ups for this site and try again.');
    default:
      return new AuthError('network', 'Google sign-in did not work. Check the connection and try again.');
  }
}

function safeStorage(): AuthDeps['storage'] {
  try {
    return window.localStorage;
  } catch {
    return undefined;
  }
}
