import { useCallback, useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { validatePlanDraft } from '../../domain/validate';
import type { Plan } from '../../domain/types';
import { planService } from '../../services';

export type SaveState = 'saved' | 'saving' | 'invalid' | 'error';
export type Update = (fn: (plan: Plan) => Plan, options?: { undo?: boolean }) => void;

const SAVE_DELAY_MS = 400;

/**
 * Holds the plan being edited. Valid changes autosave shortly after the last edit and when leaving;
 * an invalid draft stays in memory and is never written (PLN-7, PLN-11).
 */
export function usePlanDraft(planId: string) {
  const [plan, setPlan] = useState<Plan>();
  const [status, setStatus] = useState<'loading' | 'ready' | 'missing' | 'failed'>('loading');
  const [saveState, setSaveState] = useState<SaveState>('saved');
  const [undoPlan, setUndoPlan] = useState<Plan>();
  const [logCount, setLogCount] = useState(0);
  const latest = useRef<Plan>();
  const dirty = useRef(false);
  const timer = useRef<number>();

  useEffect(() => {
    let cancelled = false;
    setStatus('loading');
    Promise.all([planService.get(planId), planService.countLogs(planId)]).then(
      ([loaded, logs]) => {
        if (cancelled) return;
        latest.current = loaded;
        dirty.current = false;
        setPlan(loaded);
        setLogCount(logs);
        setStatus(loaded ? 'ready' : 'missing');
      },
      () => !cancelled && setStatus('failed'),
    );
    return () => {
      cancelled = true;
    };
  }, [planId]);

  const issues = useMemo(() => (plan ? validatePlanDraft(plan) : []), [plan]);

  const flush = useCallback(async () => {
    window.clearTimeout(timer.current);
    const current = latest.current;
    if (!current || !dirty.current || validatePlanDraft(current).length > 0) return;
    dirty.current = false;
    setSaveState('saving');
    try {
      await planService.save(current);
      setSaveState(dirty.current ? 'saving' : 'saved');
    } catch {
      dirty.current = true;
      setSaveState('error');
    }
  }, []);

  useEffect(() => {
    if (!dirty.current) return;
    if (issues.length > 0) {
      window.clearTimeout(timer.current);
      setSaveState('invalid');
      return;
    }
    setSaveState('saving');
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => void flush(), SAVE_DELAY_MS);
  }, [plan, issues, flush]);

  // Leaving the editor must never lose work.
  useEffect(() => () => void flush(), [flush]);
  useEffect(() => {
    const onHide = () => void flush();
    document.addEventListener('visibilitychange', onHide);
    window.addEventListener('pagehide', onHide);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      window.removeEventListener('pagehide', onHide);
    };
  }, [flush]);

  const update: Update = useCallback((fn, options) => {
    const previous = latest.current;
    if (!previous) return;
    const next = fn(previous);
    latest.current = next;
    dirty.current = true;
    setSaveState('saving');
    setUndoPlan(options?.undo ? previous : undefined);
    setPlan(next);
  }, []);

  const undo = useCallback(() => {
    if (!undoPlan) return;
    latest.current = undoPlan;
    dirty.current = true;
    setPlan(undoPlan);
    setUndoPlan(undefined);
  }, [undoPlan]);

  return { plan, status, saveState, issues, update, undo, canUndo: undoPlan !== undefined, logCount };
}
