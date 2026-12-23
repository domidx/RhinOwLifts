// HIS-7: a month calendar of done, skipped and still planned days across all logs.
import { addDays, weekdayIndex } from './dates';
import { dayStatus, findDay } from './schedule';
import type { TrainingLog } from './types';

export type CalendarKind = 'completed' | 'skipped' | 'in-progress' | 'planned';

export interface CalendarItem {
  kind: CalendarKind;
  label: string;
  logId: string;
  logName: string;
  dayId: string;
  sessionId?: string;
}

/** `2027-01` for a date. */
export const monthOf = (date: string) => date.slice(0, 7);

export function shiftMonth(month: string, by: number): string {
  const [y, m] = month.split('-').map(Number) as [number, number];
  const index = y * 12 + (m - 1) + by;
  return `${Math.floor(index / 12)}-${String((index % 12) + 1).padStart(2, '0')}`;
}

/** Every date shown for a month, Monday first, padded to whole weeks. */
export function monthGrid(month: string): string[] {
  const first = `${month}-01`;
  const start = addDays(first, -((weekdayIndex(first) + 6) % 7));
  const next = `${shiftMonth(month, 1)}-01`;
  const out: string[] = [];
  for (let d = start; d < next || out.length % 7 !== 0; d = addDays(d, 1)) out.push(d);
  return out;
}

/** Items by date. Replaced sessions are left out; planned days only count for active logs. */
export function calendarItems(logs: TrainingLog[]): Map<string, CalendarItem[]> {
  const out = new Map<string, CalendarItem[]>();
  const add = (date: string, item: CalendarItem) => out.set(date, [...(out.get(date) ?? []), item]);
  for (const log of logs) {
    const label = (dayId: string) => findDay(log, dayId)?.day.label ?? '';
    for (const s of log.sessions) {
      if (s.status === 'superseded') continue;
      add(s.date, { kind: s.status, label: label(s.dayId), logId: log.id, logName: log.name, dayId: s.dayId, sessionId: s.id });
    }
    if (log.status !== 'active') continue;
    for (const item of log.schedule) {
      if (dayStatus(log, item.dayId) === 'planned') {
        add(item.date, { kind: 'planned', label: label(item.dayId), logId: log.id, logName: log.name, dayId: item.dayId });
      }
    }
  }
  return out;
}
