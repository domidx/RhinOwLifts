// Pure views over the training logs for the History screens.
import { exerciseKey } from './names';
import { countsAsWork, totals } from './summary';
import type { Plan, Session, SetResult, TrainingLog } from './types';

const sortKey = (s: Session) => s.finishedAt ?? s.startedAt ?? `${s.date}T00:00:00.000Z`;
/** Newest first; the date a workout was done decides, then when it finished. */
const newestFirst = (a: Session, b: Session) => b.date.localeCompare(a.date) || sortKey(b).localeCompare(sortKey(a));
const oldestFirst = (a: Session, b: Session) => -newestFirst(a, b);

export interface SessionRow {
  sessionId: string;
  date: string;
  label: string;
  status: Session['status'];
  setsDone: number;
  setsPlanned: number;
  durationSec?: number;
}

export interface LogSessions {
  log: TrainingLog;
  rows: SessionRow[];
}

const label = (s: Session) => [s.weekLabel, s.dayLabel].filter(Boolean).join(' · ');

/** HIS-1: sessions newest first, grouped by training log (the most recently active log first). */
export function sessionsByLog(logs: TrainingLog[]): LogSessions[] {
  return logs
    .filter((log) => log.sessions.length > 0)
    .map((log) => ({
      log,
      rows: [...log.sessions].sort(newestFirst).map((s): SessionRow => {
        const t = totals(s, log.plan);
        return {
          sessionId: s.id,
          date: s.date,
          label: label(s),
          status: s.status,
          setsDone: t.setsDone,
          setsPlanned: t.setsPlanned,
          ...(t.durationSec === undefined ? {} : { durationSec: t.durationSec }),
        };
      }),
    }))
    .sort((a, b) => (b.rows[0]?.date ?? '').localeCompare(a.rows[0]?.date ?? ''));
}

// --- Exercises across plans ---

/** The heaviest weight of a result that counts: a done work set or a made attempt. */
export const heaviest = (sets: SetResult[]): number | undefined => {
  const weights = sets.filter(countsAsWork).flatMap((s) => (s.weightKg === undefined ? [] : [s.weightKg]));
  return weights.length ? Math.max(...weights) : undefined;
};

export interface ExerciseResult {
  logId: string;
  logName: string;
  sessionId: string;
  date: string;
  /** Position of the entry inside the session, to tell a personal-best set apart. */
  entryIndex: number;
  name: string;
  sets: SetResult[];
  perSide: boolean;
  heaviestKg?: number;
}

/** Completed sessions only: skipped, in-progress and superseded ones are ignored. */
function results(logs: TrainingLog[]): ExerciseResult[] {
  const out: ExerciseResult[] = [];
  for (const log of logs)
    for (const s of log.sessions) {
      if (s.status !== 'completed') continue;
      s.entries.forEach((e, entryIndex) => {
        if (e.skipped || !e.sets.some((x) => x.done)) return;
        const best = heaviest(e.sets);
        out.push({
          logId: log.id,
          logName: log.name,
          sessionId: s.id,
          date: s.date,
          entryIndex,
          name: e.name,
          sets: e.sets,
          perSide: planPerSide(log.plan, e.exerciseId),
          ...(best === undefined ? {} : { heaviestKg: best }),
        });
      });
    }
  return out;
}

const planPerSide = (plan: Plan, exerciseId: string) =>
  Object.prototype.hasOwnProperty.call(plan.exercises, exerciseId) && plan.exercises[exerciseId]?.perSide === true;

/** HIS-4: every completed result for one exercise (matched by normalised name), newest first. */
export const exerciseResults = (logs: TrainingLog[], key: string): ExerciseResult[] =>
  results(logs)
    .filter((r) => exerciseKey(r.name) === key)
    .sort((a, b) => b.date.localeCompare(a.date));

export interface ExerciseSummary {
  key: string;
  name: string;
  sessions: number;
  bestKg?: number;
  lastDate: string;
}

/** The exercises that have at least one completed result, most recently done first. */
export function exerciseIndex(logs: TrainingLog[]): ExerciseSummary[] {
  const map = new Map<string, ExerciseSummary>();
  for (const r of results(logs).sort((a, b) => a.date.localeCompare(b.date))) {
    const key = exerciseKey(r.name);
    const prev = map.get(key);
    const best = Math.max(prev?.bestKg ?? -Infinity, r.heaviestKg ?? -Infinity);
    map.set(key, {
      key,
      name: r.name,
      sessions: (prev?.sessions ?? 0) + 1,
      ...(Number.isFinite(best) ? { bestKg: best } : {}),
      lastDate: r.date,
    });
  }
  return [...map.values()].sort((a, b) => b.lastDate.localeCompare(a.lastDate) || a.name.localeCompare(b.name));
}

export interface ChartPoint {
  date: string;
  weightKg: number;
}

/** Heaviest completed set per day, oldest first, for the progress chart. */
export function chartPoints(rs: ExerciseResult[]): ChartPoint[] {
  const byDate = new Map<string, number>();
  for (const r of rs)
    if (r.heaviestKg !== undefined) byDate.set(r.date, Math.max(byDate.get(r.date) ?? -Infinity, r.heaviestKg));
  return [...byDate].map(([date, weightKg]) => ({ date, weightKg })).sort((a, b) => a.date.localeCompare(b.date));
}

/** A set in a session: where to find it. */
export const setId = (sessionId: string, entryIndex: number, setIndex: number) => `${sessionId}:${entryIndex}:${setIndex}`;

/**
 * HIS-5: the personal-best set of every exercise: the heaviest done work set or made attempt. When the
 * same weight was lifted more than once, the first time counts as the record.
 */
export function personalBestSets(logs: TrainingLog[]): Set<string> {
  const best = new Map<string, { kg: number; id: string }>();
  const sessions = logs.flatMap((l) => l.sessions.filter((s) => s.status === 'completed')).sort(oldestFirst);
  for (const s of sessions)
    s.entries.forEach((e, entryIndex) => {
      if (e.skipped) return;
      const key = exerciseKey(e.name);
      e.sets.forEach((set, setIndex) => {
        if (!countsAsWork(set) || set.weightKg === undefined) return;
        if (set.weightKg > (best.get(key)?.kg ?? -Infinity)) best.set(key, { kg: set.weightKg, id: setId(s.id, entryIndex, setIndex) });
      });
    });
  return new Set([...best.values()].map((b) => b.id));
}

export interface Max {
  name: string;
  weightKg: number;
}

/** HIS-6: the heaviest made attempt per lift in the test weeks of a log. */
export function currentMaxes(log: TrainingLog): Max[] {
  const testDays = new Set(log.plan.weeks.filter((w) => w.kind === 'test').flatMap((w) => w.days.map((d) => d.id)));
  const best = new Map<string, Max>();
  for (const s of log.sessions) {
    if (s.status !== 'completed' || !testDays.has(s.dayId)) continue;
    for (const e of s.entries)
      for (const set of e.sets) {
        if (set.type !== 'attempt' || set.outcome !== 'made' || !set.done || set.weightKg === undefined) continue;
        const key = exerciseKey(e.name);
        if (set.weightKg > (best.get(key)?.weightKg ?? -Infinity)) best.set(key, { name: e.name, weightKg: set.weightKg });
      }
  }
  return [...best.values()].sort((a, b) => a.name.localeCompare(b.name));
}
