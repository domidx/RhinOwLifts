// Keeps the local data and Google Drive in step, in the background, and tells the UI how it is going.
import { useEffect, useState } from 'preact/hooks';
import type { EntityRef } from '../domain/sync';
import { DriveError, DriveProvider, type RemoteStore } from '../storage/DriveProvider';
import type { SyncStore } from '../storage/StorageProvider';
import { AuthError, AuthRequired, type AuthUser, type GoogleAuth } from './auth';
import { SyncEngine, type FirstSignIn, type SyncReport } from './engine';

export type SyncStatus =
  | { state: 'off' }
  | { state: 'signing-in' }
  | { state: 'choose'; local: number; remote: number }
  | { state: 'syncing' }
  | { state: 'synced' }
  | { state: 'offline' }
  | { state: 'needs-signin' }
  | { state: 'error'; message: string };

export interface SyncView {
  configured: boolean;
  account?: AuthUser;
  status: SyncStatus;
  /** ISO time of the last successful sync. */
  lastSyncedAt?: string;
  problems: string[];
  /** Raised whenever sync changed local data, so screens can reload. */
  dataVersion: number;
}

export interface SyncDeps {
  local: SyncStore;
  auth: GoogleAuth;
  /** What the person is editing right now; sync leaves it alone. */
  busy: () => EntityRef | undefined;
  /** Called after sync changed or cleared local data. */
  refresh: () => void | Promise<void>;
  makeRemote?: (auth: GoogleAuth) => RemoteStore;
  debounceMs?: number;
}

const INITIALISED = 'initialisedFor';
const LAST_SYNCED = 'lastSyncedAt';
const BACKOFF_START = 5_000;
const BACKOFF_MAX = 300_000;

export function createSyncService(deps: SyncDeps) {
  const { local, auth } = deps;
  const remote = deps.makeRemote?.(auth) ?? new DriveProvider(() => auth.accessToken(), undefined, () => auth.invalidate());
  const engine = new SyncEngine(local, remote, {
    isBusy: (ref) => {
      const b = deps.busy();
      return b !== undefined && b.kind === ref.kind && b.id === ref.id;
    },
  });
  let view: SyncView = {
    configured: auth.configured,
    ...(auth.remembered() ? { account: auth.remembered()! } : {}),
    status: { state: 'off' },
    problems: [],
    dataVersion: 0,
  };
  const listeners = new Set<(v: SyncView) => void>();
  const set = (patch: Partial<SyncView>) => {
    view = { ...view, ...patch };
    listeners.forEach((l) => l(view));
  };
  let timer: number | undefined;
  let backoff = BACKOFF_START;
  let started = false;

  const active = () => view.account !== undefined && ['synced', 'syncing', 'error', 'offline'].includes(view.status.state);
  const clearTimer = () => {
    window.clearTimeout(timer);
    timer = undefined;
  };
  const later = (ms: number) => {
    clearTimer();
    timer = window.setTimeout(() => void run('normal'), ms);
  };

  /** Resolves true when the sync finished. */
  async function run(mode: FirstSignIn | 'normal'): Promise<boolean> {
    clearTimer();
    if (!view.account) return false;
    if (!navigator.onLine) {
      set({ status: { state: 'offline' } });
      return false;
    }
    set({ status: { state: 'syncing' } });
    try {
      const report: SyncReport = await engine.sync(mode);
      const at = new Date().toISOString();
      await local.setState(LAST_SYNCED, at);
      backoff = BACKOFF_START;
      set({ status: { state: 'synced' }, lastSyncedAt: at, problems: report.problems });
      if (report.retryInMs !== undefined) later(report.retryInMs);
      return true;
    } catch (e) {
      fail(e);
      return false;
    }
  }

  function fail(e: unknown) {
    if (e instanceof AuthRequired || (e instanceof DriveError && e.kind === 'auth')) {
      set({ status: { state: 'needs-signin' } });
    } else if (e instanceof AuthError) {
      set({ status: { state: 'error', message: e.message } });
    } else if (e instanceof DriveError && e.kind === 'network') {
      set({ status: { state: 'offline' } });
      later(backoff);
      backoff = Math.min(backoff * 2, BACKOFF_MAX);
    } else if (e instanceof DriveError) {
      set({ status: { state: 'error', message: e.message } });
      if (e.kind === 'rate' || e.kind === 'server') {
        later(backoff);
        backoff = Math.min(backoff * 2, BACKOFF_MAX);
      }
    } else {
      set({ status: { state: 'error', message: 'Sync stopped because of an unexpected problem.' } });
    }
  }

  /** After a token is in hand: ask about the first sign-in if both sides have data, otherwise sync. */
  async function begin(): Promise<void> {
    const email = view.account?.email;
    if (!email) return;
    set({ status: { state: 'syncing' } });
    try {
      if ((await local.getState<string>(INITIALISED)) === email) return void (await run('normal'));
      const { local: l, remote: r } = await engine.peek();
      if (l > 0 && r > 0) {
        set({ status: { state: 'choose', local: l, remote: r } });
        return;
      }
      await local.setState(INITIALISED, email);
      await run('merge');
    } catch (e) {
      fail(e);
    }
  }

  local.onRemoteApplied(() => {
    set({ dataVersion: view.dataVersion + 1 });
    void deps.refresh();
  });
  let changeTimer: number | undefined;
  local.onLocalChange(() => {
    if (!active()) return;
    window.clearTimeout(changeTimer);
    changeTimer = window.setTimeout(() => void run('normal'), deps.debounceMs ?? 5_000);
  });
  let lastWake = 0;
  const wake = () => {
    if (!active() || Date.now() - lastWake < 10_000) return;
    lastWake = Date.now();
    void run('normal');
  };
  window.addEventListener('online', () => {
    backoff = BACKOFF_START;
    if (view.account && view.status.state === 'offline') void run('normal');
  });
  window.addEventListener('offline', () => {
    if (active()) set({ status: { state: 'offline' } });
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') wake();
  });

  return {
    get: () => view,
    subscribe(fn: (v: SyncView) => void) {
      listeners.add(fn);
      return () => void listeners.delete(fn);
    },

    /** At app start: pick up where the last session left off, without opening any window. */
    async start(): Promise<void> {
      if (started || !auth.configured) return;
      started = true;
      const lastSyncedAt = await local.getState<string>(LAST_SYNCED);
      if (lastSyncedAt) set({ lastSyncedAt });
      if (!view.account) return;
      if (!navigator.onLine) {
        set({ status: { state: 'offline' } });
        return;
      }
      set({ status: { state: 'syncing' } });
      try {
        await auth.restore();
      } catch (e) {
        fail(e);
        return;
      }
      await begin();
    },

    /** Must be called from a tap. Also used for "Reconnect". */
    async signIn(): Promise<void> {
      if (!auth.configured) return;
      set({ status: { state: 'signing-in' } });
      try {
        const account = await auth.signIn();
        set({ account });
      } catch (e) {
        if (e instanceof AuthError && e.failure !== 'cancelled') set({ status: { state: 'error', message: e.message } });
        else set({ status: view.account ? { state: 'needs-signin' } : { state: 'off' } });
        return;
      }
      await begin();
    },

    async syncNow(): Promise<void> {
      await run('normal');
    },

    /** The answer to the first sign-in question. */
    async choose(mode: FirstSignIn): Promise<void> {
      const email = view.account?.email;
      if (!email) return;
      // Recorded only after success, so that a failed first sync asks the question again next time.
      if (await run(mode)) await local.setState(INITIALISED, email);
    },

    /** Declines the first sign-in: the account stays signed out. */
    async cancelChoice(): Promise<void> {
      await this.signOut(true);
    },

    async signOut(keepLocal: boolean): Promise<void> {
      clearTimer();
      window.clearTimeout(changeTimer);
      await auth.signOut();
      if (keepLocal) await local.clearSyncData();
      else await local.clearAll();
      await local.setState(INITIALISED, undefined);
      await local.setState(LAST_SYNCED, undefined);
      const { account: _gone, lastSyncedAt: _at, ...rest } = view;
      view = { ...rest, status: { state: 'off' }, problems: [], dataVersion: view.dataVersion + 1 };
      listeners.forEach((l) => l(view));
      await deps.refresh();
    },
  };
}

export type SyncService = ReturnType<typeof createSyncService>;

export function useSync(service: SyncService): SyncView {
  const [v, setV] = useState(service.get);
  useEffect(() => {
    setV(service.get());
    return service.subscribe(setV);
  }, [service]);
  return v;
}
