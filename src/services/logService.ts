import { refreshFromPlan } from '../domain/refresh';
import { diffDays } from '../domain/dates';
import { applyPrep, prepareDay, type PrepDraft } from '../domain/prep';
import { lastWeights } from '../domain/summary';
import { copyLog, createLog, currentSession, dayStatus, findDay, plannedDaysUpTo, progress, replacedBy, shiftRemaining } from '../domain/schedule';
import { completedSession, finishAsPlanned, skipSession, startSession } from '../domain/session';
import type { Plan, Session, TrainingDay, TrainingLog } from '../domain/types';
import type { StorageProvider } from '../storage/StorageProvider';
import type { ImportMode } from './planService';

export interface LogSummary {
  id: string;
  name: string;
  planName?: string;
  status: TrainingLog['status'];
  done: number;
  total: number;
  startDate: string;
}

export const summariseLog = (log: TrainingLog): LogSummary => ({
  id: log.id,
  name: log.name,
  planName: log.planName,
  status: log.status,
  startDate: log.startDate,
  ...progress(log),
});

export function createLogService(storage: StorageProvider) {
  const stamp = (log: TrainingLog): TrainingLog => ({ ...log, updatedAt: new Date().toISOString() });

  /** Read, change and write one log in a single transaction. Every change to a log goes through here. */
  async function change<T>(logId: string, fn: (log: TrainingLog) => { log: TrainingLog; result: T }): Promise<T> {
    let result: T;
    await storage.updateLog(logId, (log) => {
      const out = fn(log);
      result = out.result;
      return stamp(out.log);
    });
    return result!;
  }

  return {
    get: (id: string) => storage.getLog(id),
    list: () => storage.listLogs(),
    async create(planId: string, name: string, startDate: string): Promise<TrainingLog> {
      const plan = await storage.getPlan(planId);
      if (!plan) throw new Error('Plan not found');
      const log = createLog(plan, name.trim() || plan.name, startDate);
      await storage.saveLog(log);
      return log;
    },
    rename: (id: string, name: string) => change(id, (log) => ({ log: { ...log, name }, result: undefined })),
    setStatus: (id: string, status: TrainingLog['status']) =>
      change(id, (log) => ({ log: { ...log, status }, result: undefined })),
    remove: (id: string) => storage.deleteLog(id),
    /** LOG-7. Returns how many days changed, or undefined when the plan no longer exists. */
    async refreshFromPlan(id: string): Promise<number | undefined> {
      const log = await storage.getLog(id);
      const plan = log && (await storage.getPlan(log.planId));
      if (!plan) return undefined;
      return change(id, (current) => {
        const r = refreshFromPlan(current, plan);
        return { log: r.log, result: r.changed };
      });
    },
    shift: (id: string, days: number) =>
      change(id, (log) => ({ log: shiftRemaining(log, days), result: undefined })),

    /**
     * Starts a day on `date`. With `shift`, the remaining days move by the number of days between the
     * planned and the actual date; the day just started keeps its planned date.
     */
    async startDay(id: string, dayId: string, date: string, shift: boolean, draft?: PrepDraft): Promise<Session> {
      // Earlier sessions, for the numbers a range starts with.
      const logs = await storage.listLogs();
      return change(id, (log) => {
        if (dayStatus(log, dayId) !== 'planned') throw new Error('Day already started');
        const day = findDay(log, dayId)?.day;
        if (!day) throw new Error('Unknown day');
        const session = applyPrep(startSession(log, dayId, date), prepareDay(logs, log, day, lastWeights(logs), draft));
        const planned = log.schedule.find((i) => i.dayId === dayId)?.date ?? date;
        const withSession = { ...log, sessions: [...log.sessions, session] };
        return { log: shift ? shiftRemaining(withSession, diffDays(date, planned)) : withSession, result: session };
      });
    },

    skipDay: (id: string, dayId: string, date: string, note?: string): Promise<Session> =>
      change(id, (log) => {
        if (dayStatus(log, dayId) !== 'planned') throw new Error('Day already started');
        const session = skipSession(log, dayId, date, note?.trim());
        return { log: { ...log, sessions: [...log.sessions, session] }, result: session };
      }),

    /**
     * Records a day as done without running it. A planned day gets a finished session; an in-progress
     * one is finished with its pending sets marked done as planned. `date` is the day it was done.
     */
    markDone: (id: string, dayId: string, date: string): Promise<Session> =>
      change(id, (log) => {
        const status = dayStatus(log, dayId);
        if (status === 'planned') {
          const session = completedSession(log, dayId, date);
          return { log: { ...log, sessions: [...log.sessions, session] }, result: session };
        }
        const open = status === 'in-progress' ? currentSession(log, dayId) : undefined;
        if (!open) throw new Error('Day cannot be marked done');
        const session = { ...finishAsPlanned(open), date };
        return { log: { ...log, sessions: log.sessions.map((s) => (s.id === open.id ? session : s)) }, result: session };
      }),

    /** Catching up: every planned day dated on or before `upTo` is recorded as done on its planned date. */
    markDoneUpTo: (id: string, upTo: string): Promise<number> =>
      change(id, (log) => {
        const due = plannedDaysUpTo(log, upTo);
        const created = due.map((d) => completedSession(log, d.dayId, d.date));
        return { log: { ...log, sessions: [...log.sessions, ...created] }, result: created.length };
      }),

    /**
     * Throws away an in-progress session, for example one started by mistake. If it was a redo, the
     * result it replaced counts again.
     */
    discardSession: (id: string, sessionId: string) =>
      change(id, (log) => {
        const earlier = replacedBy(log, sessionId);
        const now = new Date().toISOString();
        // A skipped session has no entries; that tells the two apart.
        const restored = earlier && { ...earlier, status: earlier.entries.length ? ('completed' as const) : ('skipped' as const), updatedAt: now };
        return {
          log: {
            ...log,
            sessions: log.sessions
              .filter((s) => s.id !== sessionId || s.status !== 'in-progress')
              .map((s) => (restored && s.id === restored.id ? restored : s)),
            deletedSessions: [...(log.deletedSessions ?? []), { id: sessionId, deletedAt: now }],
          },
          result: undefined,
        };
      }),

    /** Deletes a session of any status; the log keeps a record of it so that sync cannot bring it back. */
    removeSession: (id: string, sessionId: string) =>
      change(id, (log) => ({
        log: {
          ...log,
          sessions: log.sessions.filter((s) => s.id !== sessionId),
          deletedSessions: [...(log.deletedSessions ?? []), { id: sessionId, deletedAt: new Date().toISOString() }],
        },
        result: undefined,
      })),

    /**
     * LOG-6: replaces one upcoming day in the log's own copy of the plan, with any exercises it uses.
     * A day that has been started is left alone.
     */
    updateDay: (id: string, weekId: string, dayId: string, day: TrainingDay, exercises: Plan['exercises']) =>
      change(id, (log) => {
        if (dayStatus(log, dayId) !== 'planned') return { log, result: false };
        return {
          log: {
            ...log,
            plan: {
              ...log.plan,
              exercises: { ...log.plan.exercises, ...exercises },
              weeks: log.plan.weeks.map((w) =>
                w.id !== weekId ? w : { ...w, days: w.days.map((d) => (d.id === dayId ? day : d)) },
              ),
            },
          },
          result: true,
        };
      }),

    /** Stores the latest state of one session. */
    saveSession: (id: string, session: Session) =>
      change(id, (log) => ({
        log: { ...log, sessions: log.sessions.map((s) => (s.id === session.id ? session : s)) },
        result: undefined,
      })),

    /**
     * Runs a finished or skipped day again. The earlier session stays in the log as superseded, so it
     * is not lost, and a new in-progress session takes its place.
     */
    redoDay: (id: string, dayId: string, date: string): Promise<Session> =>
      change(id, (log) => {
        const previous = currentSession(log, dayId);
        if (!previous || previous.status === 'in-progress') throw new Error('Nothing to redo');
        const session = startSession(log, dayId, date);
        const sessions = log.sessions.map((s) => (s.id === previous.id ? { ...s, status: 'superseded' as const, updatedAt: session.updatedAt } : s));
        return { log: { ...log, sessions: [...sessions, session] }, result: session };
      }),

    /** Takes a skipped day back to planned. The skipped session is recorded as deleted for sync. */
    unskipDay: (id: string, dayId: string) =>
      change(id, (log) => {
        const skipped = currentSession(log, dayId);
        if (skipped?.status !== 'skipped') return { log, result: undefined };
        return {
          log: {
            ...log,
            sessions: log.sessions.filter((s) => s.id !== skipped.id),
            deletedSessions: [...(log.deletedSessions ?? []), { id: skipped.id, deletedAt: new Date().toISOString() }],
          },
          result: undefined,
        };
      }),

    async findSession(sessionId: string): Promise<{ log: TrainingLog; session: Session } | undefined> {
      for (const log of await storage.listLogs()) {
        const session = log.sessions.find((s) => s.id === sessionId);
        if (session) return { log, session };
      }
      return undefined;
    },

    async importLog(log: TrainingLog, mode: ImportMode): Promise<TrainingLog> {
      const saved = mode === 'copy' ? copyLog(log) : log;
      await storage.saveLog(saved);
      return saved;
    },
  };
}
