// Numbers changed on Today but not yet started. Kept on this device only, so they survive leaving the tab.
import type { PrepDraft } from '../domain/prep';

const key = (logId: string, dayId: string) => `rhinowlifts.prep.${logId}.${dayId}`;

export function readPrepDraft(logId: string, dayId: string): PrepDraft {
  try {
    return (JSON.parse(localStorage.getItem(key(logId, dayId)) ?? '{}') as PrepDraft | null) ?? {};
  } catch {
    return {};
  }
}

export function savePrepDraft(logId: string, dayId: string, draft: PrepDraft) {
  try {
    if (Object.keys(draft).length) localStorage.setItem(key(logId, dayId), JSON.stringify(draft));
    else localStorage.removeItem(key(logId, dayId));
  } catch {
    // The changes still apply while the screen stays open.
  }
}
