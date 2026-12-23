import { useEffect, useState } from 'preact/hooks';
import { DEFAULT_SETTINGS } from '../domain/settings';
import type { Settings } from '../domain/types';
import type { StorageProvider } from '../storage/StorageProvider';

export function createSettingsService(storage: StorageProvider) {
  let current: Settings = DEFAULT_SETTINGS;
  let loaded: Promise<Settings> | undefined;
  const listeners = new Set<(s: Settings) => void>();
  const emit = () => listeners.forEach((l) => l(current));

  /** `data-theme` is only set for an explicit choice; "system" follows the device. */
  const applyTheme = (s: Settings) => {
    if (s.theme === 'system') delete document.documentElement.dataset.theme;
    else document.documentElement.dataset.theme = s.theme;
  };

  return {
    get: () => current,
    load(): Promise<Settings> {
      loaded ??= storage.getSettings().then((s) => {
        current = s;
        applyTheme(s);
        emit();
        return s;
      });
      return loaded;
    },
    /** Reads the stored settings again, after sync changed them. */
    async reload(): Promise<void> {
      current = await storage.getSettings();
      applyTheme(current);
      emit();
    },
    async update(patch: Partial<Omit<Settings, 'updatedAt'>>): Promise<void> {
      current = { ...current, ...patch, updatedAt: new Date().toISOString() };
      applyTheme(current);
      emit();
      await storage.saveSettings(current);
    },
    subscribe(fn: (s: Settings) => void) {
      listeners.add(fn);
      return () => void listeners.delete(fn);
    },
  };
}

export type SettingsService = ReturnType<typeof createSettingsService>;

export function useSettings(service: SettingsService): Settings {
  const [s, setS] = useState(service.get);
  useEffect(() => {
    const unsubscribe = service.subscribe(setS);
    // The load may have finished between the first render and this subscription.
    setS(service.get());
    void service.load();
    return unsubscribe;
  }, [service]);
  return s;
}
