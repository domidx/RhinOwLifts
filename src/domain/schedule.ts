import { addDays, diffDays } from './dates';
import { newId, type IdFactory } from './ids';
import { SCHEMA_VERSION } from './types';
import type { Plan, Session, TrainingDay, TrainingLog, Week } from './types';

export interface ScheduleItem {
  dayId: string;
  date: string;
}

/**
 * Entry k of week w falls on `startDate + w × weekLengthDays + k`. Rest entries and the implied rest
 * days after the last entry produce nothing, so rest days are simply the gaps between dates.
 */
export function buildSchedule(plan: Plan, startDate: string): ScheduleItem[] {
  const length = plan.weekLengthDays ?? 7;
  const items: ScheduleItem[] = [];
  plan.weeks.forEach((week, w) => {
    week.days.forEach((day, k) => {
      if (day.rest !== true) items.push({ dayId: day.id, date: addDays(startDate, w * length + k) });
    });
  });
  return items;
}

export function createLog(
  plan: Plan,
  name: string,
  startDate: string,
  make: IdFactory = newId,
  now = new Date().toISOString(),
): TrainingLog {
  return {
    schemaVersion: SCHEMA_VERSION,
    type: 'training-log',
    id: make(),
    name,
    planId: plan.id,
    planName: plan.name,
    startDate,
    status: 'active',
    createdAt: now,
    updatedAt: now,
    plan: structuredClone(plan),
    schedule: buildSchedule(plan, startDate),
    sessions: [],
  };
}

/** A second, independent copy of a log. Sessions get new ids too: screens find a session by its id alone. */
export function copyLog(log: TrainingLog, make: IdFactory = newId, now = new Date().toISOString()): TrainingLog {
  const { deletedSessions: _gone, ...rest } = log;
  return { ...rest, id: make(), updatedAt: now, sessions: log.sessions.map((s) => ({ ...s, id: make() })) };
}

/**
 * The result that a redo replaced: the latest superseded session of the same day. Undefined unless
 * `sessionId` is a redo that is still in progress.
 */
export function replacedBy(log: TrainingLog, sessionId: string): Session | undefined {
  const running = log.sessions.find((s) => s.id === sessionId && s.status === 'in-progress');
  if (!running) return undefined;
  return log.sessions
    .filter((s) => s.dayId === running.dayId && s.status === 'superseded')
    .sort((a, b) => a.updatedAt.localeCompare(b.updatedAt))
    .at(-1);
}

export type DayStatus = 'planned' | 'in-progress' | 'completed' | 'skipped';

/** The newest session that has not been superseded decides a day's status. */
export function currentSession(log: TrainingLog, dayId: string): Session | undefined {
  return [...log.sessions].reverse().find((s) => s.dayId === dayId && s.status !== 'superseded');
}

export function dayStatus(log: TrainingLog, dayId: string): DayStatus {
  const status = currentSession(log, dayId)?.status;
  return status === undefined || status === 'superseded' ? 'planned' : status;
}

export function findDay(log: TrainingLog, dayId: string): { week: Week; day: TrainingDay } | undefined {
  for (const week of log.plan.weeks) {
    for (const day of week.days) if (day.id === dayId && day.rest !== true) return { week, day };
  }
  return undefined;
}

export const isFinished = (status: DayStatus) => status === 'completed' || status === 'skipped';

export function progress(log: TrainingLog): { done: number; total: number } {
  return {
    total: log.schedule.length,
    done: log.schedule.filter((i) => isFinished(dayStatus(log, i.dayId))).length,
  };
}

/** A training week is complete when all of its training days are completed or skipped. */
export function weekComplete(log: TrainingLog, week: Week): boolean {
  const days = week.days.filter((d) => d.rest !== true);
  return days.length > 0 && days.every((d) => isFinished(dayStatus(log, d.id)));
}

/** Moves every day that has no session by `days` (negative is earlier). Dates never change on their own. */
export function shiftRemaining(log: TrainingLog, days: number): TrainingLog {
  if (days === 0) return log;
  return {
    ...log,
    schedule: log.schedule.map((item) =>
      dayStatus(log, item.dayId) === 'planned' ? { ...item, date: addDays(item.date, days) } : item,
    ),
  };
}

export type Timing = 'today' | 'overdue' | 'upcoming';

export function timing(date: string, today: string): { timing: Timing; daysLate: number } {
  const late = diffDays(today, date);
  return { timing: late === 0 ? 'today' : late > 0 ? 'overdue' : 'upcoming', daysLate: Math.max(late, 0) };
}

export type NextState =
  | { kind: 'done' }
  | { kind: 'due'; item: ScheduleItem; timing: Timing; daysLate: number }
  | { kind: 'rest'; item: ScheduleItem };

/**
 * What Today shows for a log: its next unfinished day. Before the log starts that day is upcoming;
 * afterwards a future date means today is a rest day.
 */
export function nextState(log: TrainingLog, today: string): NextState {
  const item = log.schedule.find((i) => dayStatus(log, i.dayId) === 'planned');
  if (!item) return { kind: 'done' };
  const t = timing(item.date, today);
  if (t.timing === 'upcoming' && diffDays(log.startDate, today) <= 0) return { kind: 'rest', item };
  return { kind: 'due', item, ...t };
}

export const nextDate = (state: NextState): string =>
  state.kind === 'done' ? '9999-12-31' : state.item.date;

/** Planned (not yet started) days dated on or before `date`, oldest first. */
export const plannedDaysUpTo = (log: TrainingLog, date: string): { dayId: string; date: string }[] =>
  log.schedule.filter((i) => i.date <= date && dayStatus(log, i.dayId) === 'planned').sort((a, b) => a.date.localeCompare(b.date));
