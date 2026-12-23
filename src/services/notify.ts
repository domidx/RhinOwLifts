import { strings } from '../config/strings';

export type NotifyPermission = 'granted' | 'denied' | 'default' | 'unsupported';

declare global {
  interface Window {
    /** Test hook: receives the notification instead of the browser. */
    __rhinowliftsNotify?: (title: string, body: string) => void;
  }
}

const supported = () => typeof Notification !== 'undefined';

/**
 * PWA-7. A web app cannot be woken by the system without a push server, so the alert is a timer set
 * when the app goes to the background. It fires while the browser keeps the page alive.
 */
export function createNotifier() {
  let timer: number | undefined;

  const show = async () => {
    const { title, body } = strings.notification;
    if (window.__rhinowliftsNotify) return window.__rhinowliftsNotify(title, body);
    if (!supported() || Notification.permission !== 'granted') return;
    const options = { body, tag: 'rest-over', icon: './icons/icon-192.png', requireInteraction: false };
    try {
      const reg = await navigator.serviceWorker?.getRegistration();
      if (reg) return await reg.showNotification(title, options);
    } catch {
      /* fall back to the page API */
    }
    try {
      new Notification(title, options);
    } catch {
      /* not allowed here */
    }
  };

  return {
    permission: (): NotifyPermission => (supported() ? Notification.permission : 'unsupported'),
    /** Call from a tap. */
    async request(): Promise<NotifyPermission> {
      if (window.__rhinowliftsNotify) return 'granted';
      if (!supported()) return 'unsupported';
      if (Notification.permission !== 'default') return Notification.permission;
      try {
        return await Notification.requestPermission();
      } catch {
        return 'denied';
      }
    },
    /** Notifies at the given time (ms since epoch), or at once if it has passed. */
    scheduleAt(atMs: number): void {
      this.cancel();
      const ok = window.__rhinowliftsNotify || (supported() && Notification.permission === 'granted');
      if (!ok) return;
      const wait = atMs - Date.now();
      if (wait < -60_000) return; // the rest ended long ago
      timer = window.setTimeout(() => void show(), Math.max(0, wait));
    },
    cancel(): void {
      window.clearTimeout(timer);
      timer = undefined;
    },
  };
}

export const notifier = createNotifier();
