// Service worker updates and installation. The app never reloads unless the user asks.
import { registerSW } from 'virtual:pwa-register';

interface InstallPromptEvent extends Event {
  prompt(): Promise<void>;
}

export interface PwaState {
  updateReady: boolean;
  canInstall: boolean;
}

let state: PwaState = { updateReady: false, canInstall: false };
let prompt: InstallPromptEvent | undefined;
const listeners = new Set<(s: PwaState) => void>();
const set = (patch: Partial<PwaState>) => {
  state = { ...state, ...patch };
  listeners.forEach((l) => l(state));
};

window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault();
  prompt = event as InstallPromptEvent;
  set({ canInstall: true });
});
window.addEventListener('appinstalled', () => set({ canInstall: false }));

const update = registerSW({
  onNeedRefresh: () => set({ updateReady: true }),
  onRegisteredSW: (_url, registration) => {
    // An installed app can stay open for days, so look for updates when it comes back.
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible' && navigator.onLine) {
        registration?.update().catch(() => undefined);
      }
    });
  },
});

export const pwa = {
  get: () => state,
  subscribe(listener: (s: PwaState) => void) {
    listeners.add(listener);
    listener(state);
    return () => void listeners.delete(listener);
  },
  applyUpdate: () => update(true),
  async install() {
    await prompt?.prompt();
    prompt = undefined;
    set({ canInstall: false });
  },
};

export const isStandalone = () =>
  window.matchMedia('(display-mode: standalone)').matches ||
  (navigator as { standalone?: boolean }).standalone === true;

export const isIos = () =>
  /iPad|iPhone|iPod/.test(navigator.userAgent) ||
  (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
