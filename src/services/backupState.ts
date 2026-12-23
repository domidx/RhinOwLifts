// When this device last made a backup. Kept beside the storage notice: it describes this device only.
import { SNOOZE_DAYS, type BackupState } from '../domain/backupReminder';

const KEY = 'rhinowlifts.backup';

export function readBackupState(): BackupState {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? '{}') as BackupState | null;
    return raw ?? {};
  } catch {
    return {};
  }
}

function write(patch: BackupState) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...readBackupState(), ...patch }));
  } catch {
    // The reminder simply shows again.
  }
}

export const recordBackup = () => write({ lastBackupAt: new Date().toISOString() });
export const snoozeBackupReminder = () =>
  write({ snoozedUntil: new Date(Date.now() + SNOOZE_DAYS * 24 * 3600 * 1000).toISOString() });
