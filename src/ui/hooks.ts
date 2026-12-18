import { useCallback, useEffect, useState } from 'preact/hooks';
import { pwa } from '../services/pwaService';

export function useRoute(): string {
  const read = () => window.location.hash.replace(/^#\/?/, '');
  const [route, setRoute] = useState(read);
  useEffect(() => {
    const onChange = () => setRoute(read());
    window.addEventListener('hashchange', onChange);
    return () => window.removeEventListener('hashchange', onChange);
  }, []);
  return route;
}

export function useOnline(): boolean {
  const [online, setOnline] = useState(navigator.onLine);
  useEffect(() => {
    const onChange = () => setOnline(navigator.onLine);
    window.addEventListener('online', onChange);
    window.addEventListener('offline', onChange);
    return () => {
      window.removeEventListener('online', onChange);
      window.removeEventListener('offline', onChange);
    };
  }, []);
  return online;
}

export function usePwa() {
  const [state, setState] = useState(pwa.get);
  useEffect(() => pwa.subscribe(setState), []);
  return state;
}

/** Loads once on mount; `failed` covers blocked or full storage. */
export function useLoad<T>(load: () => Promise<T>) {
  const [data, setData] = useState<T>();
  const [failed, setFailed] = useState(false);
  const reload = useCallback(() => {
    load().then(setData, () => setFailed(true));
  }, [load]);
  useEffect(reload, [reload]);
  return { data, failed, reload };
}
