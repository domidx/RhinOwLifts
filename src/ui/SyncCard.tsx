import { useState } from 'preact/hooks';
import { strings } from '../config/strings';
import type { FirstSignIn } from '../sync/engine';
import { syncService } from '../services';
import { useSync } from '../sync/syncService';
import { ConfirmDialog, Dialog } from './components';

const t = strings.sync;

export function whenText(iso: string | undefined): string {
  if (!iso) return t.never;
  const d = new Date(iso);
  return t.lastSynced(d.toLocaleString('en-GB', { dateStyle: 'medium', timeStyle: 'short' }));
}

/** First sign-in with data on both sides, and the sign-out choice. */
export function SyncDialogs(p: { signingOut: boolean; onSignOutClose: () => void }) {
  const v = useSync(syncService);
  const [confirm, setConfirm] = useState<'cloud' | 'device'>();
  if (confirm) {
    const c = confirm === 'cloud';
    return (
      <ConfirmDialog
        title={c ? t.confirmCloudTitle : t.confirmDeviceTitle}
        message={c ? t.confirmCloudText : t.confirmDeviceText}
        confirmLabel={c ? t.useCloud : t.useDevice}
        onCancel={() => setConfirm(undefined)}
        onConfirm={() => {
          setConfirm(undefined);
          void syncService.choose(confirm satisfies FirstSignIn);
        }}
      />
    );
  }
  if (v.status.state === 'choose') {
    return (
      <Dialog title={t.firstTitle} onClose={() => void syncService.cancelChoice()}>
        <p>{t.firstText(v.status.local, v.status.remote)}</p>
        <div class="stack">
          <button type="button" class="button" onClick={() => void syncService.choose('merge')}>
            {t.merge}
          </button>
          <button type="button" class="button secondary" onClick={() => setConfirm('cloud')}>
            {t.useCloud}
          </button>
          <button type="button" class="button secondary" onClick={() => setConfirm('device')}>
            {t.useDevice}
          </button>
          <button type="button" class="button secondary" onClick={() => void syncService.cancelChoice()}>
            {strings.common.cancel}
          </button>
        </div>
      </Dialog>
    );
  }
  if (p.signingOut) {
    return (
      <Dialog title={t.signOutTitle} onClose={p.onSignOutClose}>
        <p>{t.signOutText}</p>
        <div class="stack">
          <button
            type="button"
            class="button"
            onClick={() => {
              p.onSignOutClose();
              void syncService.signOut(true);
            }}
          >
            {t.keepLocal}
          </button>
          <button
            type="button"
            class="button danger"
            onClick={() => {
              p.onSignOutClose();
              void syncService.signOut(false);
            }}
          >
            {t.clearLocal}
          </button>
          <button type="button" class="button secondary" onClick={p.onSignOutClose}>
            {strings.common.cancel}
          </button>
        </div>
      </Dialog>
    );
  }
  return null;
}

export function SyncCard() {
  const v = useSync(syncService);
  const [signingOut, setSigningOut] = useState(false);
  const s = v.status;
  const signedIn = v.account !== undefined;
  const busy = s.state === 'signing-in' || s.state === 'syncing' || s.state === 'choose';
  return (
    <section class="card" aria-labelledby="set-sync">
      <h2 id="set-sync">{t.title}</h2>
      {!v.configured ? (
        <p class="muted">{t.notConfigured}</p>
      ) : !signedIn ? (
        <>
          <p>{t.intro}</p>
          <button type="button" class="button" disabled={busy} onClick={() => void syncService.signIn()}>
            {s.state === 'signing-in' ? t.signingIn : t.signIn}
          </button>
          {s.state === 'error' && <p class="error" role="alert">{s.message}</p>}
        </>
      ) : (
        <>
          <p>{t.signedInAs(v.account!.email)}</p>
          <p class="muted">{whenText(v.lastSyncedAt)}</p>
          {s.state === 'needs-signin' && <p role="alert">{t.needsSignin}</p>}
          {s.state === 'error' && <p class="error" role="alert">{s.message}</p>}
          {v.problems.length > 0 && (
            <div class="muted">
              <p>{t.problemsTitle}</p>
              <ul>
                {v.problems.map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
            </div>
          )}
          <div class="row">
            {s.state === 'needs-signin' ? (
              <button type="button" class="button" onClick={() => void syncService.signIn()}>
                {t.reconnect}
              </button>
            ) : (
              <button type="button" class="button" disabled={busy} onClick={() => void syncService.syncNow()}>
                {t.syncNow}
              </button>
            )}
            <button type="button" class="button secondary" onClick={() => setSigningOut(true)}>
              {t.signOut}
            </button>
          </div>
        </>
      )}
      <SyncDialogs signingOut={signingOut} onSignOutClose={() => setSigningOut(false)} />
    </section>
  );
}

/** A small status next to the title, shown only when signed in. */
export function SyncPill() {
  const v = useSync(syncService);
  if (!v.account) return null;
  const p = t.pill;
  const text =
    v.status.state === 'syncing' || v.status.state === 'signing-in' || v.status.state === 'choose'
      ? p.syncing
      : v.status.state === 'synced'
        ? p.synced
        : v.status.state === 'offline'
          ? p.offline
          : v.status.state === 'needs-signin'
            ? p.needsSignin
            : v.status.state === 'error'
              ? p.error
              : undefined;
  if (!text) return null;
  const warn = v.status.state === 'needs-signin' || v.status.state === 'error';
  return (
    <a class={`badge sync-pill${warn ? ' warn' : ''}`} role="status" href="#/settings">
      {text}
    </a>
  );
}
