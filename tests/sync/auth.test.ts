import { beforeAll, describe, expect, it, vi } from 'vitest';
import { AuthError, AuthRequired, GoogleAuth, type Gis } from '../../src/sync/auth';

beforeAll(() => {
  vi.stubGlobal('window', { setTimeout, clearTimeout });
});

type Reply = { access_token?: string; error?: string; expires_in?: number; scope?: string } | { popup: string };

function fakeGis(replies: Reply[]) {
  const requests: { prompt?: string; hint?: string }[] = [];
  const revoked: string[] = [];
  const gis: Gis = {
    accounts: {
      oauth2: {
        initTokenClient: (c) => ({
          requestAccessToken: (cfg) => {
            requests.push(cfg ?? {});
            const r = replies.shift()!;
            if ('popup' in r) c.error_callback?.({ type: r.popup });
            else c.callback(r);
          },
        }),
        revoke: (t, done) => {
          revoked.push(t);
          done?.();
        },
      },
    },
  };
  return { gis, requests, revoked };
}

const mem = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
};
const userinfo = () => vi.fn(async () => new Response(JSON.stringify({ email: 'a@b.c', name: 'A' })));
const DRIVE = 'https://www.googleapis.com/auth/drive.appdata';

describe('GoogleAuth', () => {
  it('signs in, remembers the account and keeps the token in memory', async () => {
    const { gis } = fakeGis([{ access_token: 't1', expires_in: 3600, scope: `openid ${DRIVE}` }]);
    const storage = mem();
    const auth = new GoogleAuth('id', { loadGis: async () => gis, fetch: userinfo(), storage });
    expect(await auth.signIn()).toEqual({ email: 'a@b.c', name: 'A' });
    expect(await auth.accessToken()).toBe('t1');
    expect(new GoogleAuth('id', { storage }).remembered()?.email).toBe('a@b.c');
    expect(storage.getItem('rhinowlifts.account')).not.toContain('t1');
  });

  it('renews an expiring token silently with the account hint', async () => {
    const { gis, requests } = fakeGis([
      { access_token: 't1', expires_in: 3600, scope: DRIVE },
      { access_token: 't2', expires_in: 3600, scope: DRIVE },
    ]);
    let now = 0;
    const auth = new GoogleAuth('id', { loadGis: async () => gis, fetch: userinfo(), storage: mem(), now: () => now });
    await auth.signIn();
    now = 3_550_000;
    expect(await auth.accessToken()).toBe('t2');
    expect(requests[1]).toEqual({ prompt: 'none', hint: 'a@b.c' });
  });

  it('shares one silent request between callers', async () => {
    const { gis, requests } = fakeGis([{ access_token: 't1', expires_in: 1, scope: DRIVE }, { access_token: 't2', scope: DRIVE }]);
    const auth = new GoogleAuth('id', { loadGis: async () => gis, fetch: userinfo(), storage: mem() });
    await auth.signIn();
    const [a, b] = await Promise.all([auth.accessToken(), auth.accessToken()]);
    expect([a, b]).toEqual(['t2', 't2']);
    expect(requests).toHaveLength(2);
  });

  it('treats any silent failure as needing a new sign-in', async () => {
    const { gis } = fakeGis([{ error: 'interaction_required' }, { popup: 'unknown' }]);
    const storage = mem();
    storage.setItem('rhinowlifts.account', JSON.stringify({ email: 'a@b.c' }));
    const auth = new GoogleAuth('id', { loadGis: async () => gis, storage });
    await expect(auth.restore()).rejects.toBeInstanceOf(AuthRequired);
    await expect(auth.accessToken()).rejects.toBeInstanceOf(AuthRequired);
  });

  it('refuses a sign-in without the Drive permission', async () => {
    const { gis } = fakeGis([{ access_token: 't', scope: 'openid email' }]);
    const auth = new GoogleAuth('id', { loadGis: async () => gis, fetch: userinfo(), storage: mem() });
    await expect(auth.signIn()).rejects.toMatchObject({ failure: 'scope' });
  });

  it('names the reason when the window is closed, blocked or denied', async () => {
    const { gis } = fakeGis([{ popup: 'popup_closed' }, { popup: 'popup_failed_to_open' }, { error: 'access_denied' }]);
    const auth = new GoogleAuth('id', { loadGis: async () => gis, storage: mem() });
    const fail = async () => ((await auth.signIn().catch((e: unknown) => e)) as AuthError).failure;
    expect(await fail()).toBe('cancelled');
    expect(await fail()).toBe('popup');
    expect(await fail()).toBe('denied');
  });

  it('revokes the token and forgets the account on sign-out', async () => {
    const { gis, revoked } = fakeGis([{ access_token: 't1', scope: DRIVE }]);
    const storage = mem();
    const auth = new GoogleAuth('id', { loadGis: async () => gis, fetch: userinfo(), storage });
    await auth.signIn();
    await auth.signOut();
    expect(revoked).toEqual(['t1']);
    expect(auth.remembered()).toBeUndefined();
  });

  it('is not configured without a client id', () => {
    expect(new GoogleAuth('', { storage: mem() }).configured).toBe(false);
  });
});
