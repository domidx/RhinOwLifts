import type { TrainingLog } from './types';

export const REMIND_AFTER_DAYS = 14;
export const SNOOZE_DAYS = 7;
const DAY_MS = 24 * 3600 * 1000;

export interface BackupState {
  /** When a backup was last exported or shared on this device. */
  lastBackupAt?: string;
  snoozedUntil?: string;
}

/**
 * Whether to suggest a backup: something was trained since the last one, and that last one (or, with
 * none yet, the first workout) is more than two weeks old. Only meaningful when nothing syncs.
 */
export function backupDue(logs: TrainingLog[], state: BackupState, now: string): boolean {
  const nowMs = Date.parse(now);
  if (state.snoozedUntil && Date.parse(state.snoozedUntil) > nowMs) return false;
  const finished = logs
    .flatMap((l) => l.sessions)
    .flatMap((s) => (s.status === 'completed' && s.finishedAt ? [Date.parse(s.finishedAt)] : []));
  if (!finished.length) return false;
  const last = state.lastBackupAt ? Date.parse(state.lastBackupAt) : undefined;
  if (last !== undefined && !finished.some((t) => t > last)) return false;
  const since = last ?? Math.min(...finished);
  return nowMs - since > REMIND_AFTER_DAYS * DAY_MS;
}
