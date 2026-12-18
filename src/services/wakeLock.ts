interface Sentinel {
  release(): Promise<void>;
}

/** Keeps the screen on while a workout is open; asks again when the app returns to the front. */
export function keepAwake(): () => void {
  let sentinel: Sentinel | undefined;
  let stopped = false;
  const acquire = async () => {
    try {
      const wl = (navigator as unknown as { wakeLock?: { request(t: 'screen'): Promise<Sentinel> } }).wakeLock;
      if (!wl || stopped || document.visibilityState !== 'visible') return;
      sentinel = await wl.request('screen');
    } catch {
      /* not allowed, for example on low battery: the workout still works */
    }
  };
  const onVisible = () => {
    if (document.visibilityState === 'visible') void acquire();
  };
  document.addEventListener('visibilitychange', onVisible);
  void acquire();
  return () => {
    stopped = true;
    document.removeEventListener('visibilitychange', onVisible);
    void sentinel?.release().catch(() => undefined);
  };
}
