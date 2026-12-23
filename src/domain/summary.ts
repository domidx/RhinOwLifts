import { exerciseKey } from './names';
import type { LastWeights } from './runner';
import type { EntryResult, Plan, Session, SetResult, TrainingLog } from './types';

const sum = (reps: number | number[] | undefined) =>
  reps === undefined ? 0 : Array.isArray(reps) ? reps.reduce((a, b) => a + b, 0) : reps;

/** A set that counts towards volume and bests: a done work set, or an attempt that was made. Warm-ups never count. */
export const countsAsWork = (s: SetResult): boolean =>
  s.done && !s.skipped && s.type !== 'warmup' && (s.type !== 'attempt' || s.outcome === 'made');

export function setVolume(s: SetResult, perSide: boolean): number {
  if (!countsAsWork(s) || s.weightKg === undefined) return 0;
  return s.weightKg * sum(s.reps) * (perSide ? 2 : 1);
}

export interface Totals {
  setsDone: number;
  setsPlanned: number;
  volumeKg: number;
  durationSec?: number;
}

/** Planned excludes skipped exercises and optional sets not done, but includes extra sets once done. */
export function totals(session: Session, plan?: Plan): Totals {
  let setsDone = 0;
  let setsPlanned = 0;
  let volumeKg = 0;
  for (const entry of session.entries) {
    const perSide = plan?.exercises[entry.exerciseId]?.perSide === true;
    for (const set of entry.sets) {
      if (set.done) setsDone += 1;
      if (set.done || (!entry.skipped && !set.skipped && !set.optional && !set.extra)) setsPlanned += 1;
      volumeKg += setVolume(set, perSide);
    }
  }
  const start = session.startedAt ? Date.parse(session.startedAt) : NaN;
  const end = session.finishedAt ? Date.parse(session.finishedAt) : NaN;
  return {
    setsDone,
    setsPlanned,
    volumeKg,
    ...(Number.isFinite(start) && Number.isFinite(end) ? { durationSec: Math.max(0, Math.round((end - start) / 1000)) } : {}),
  };
}

const best = (entry: EntryResult): number | undefined => {
  const weights = entry.sets.filter(countsAsWork).flatMap((s) => (s.weightKg === undefined ? [] : [s.weightKg]));
  return weights.length ? Math.max(...weights) : undefined;
};

/** Heaviest weight per normalised exercise name across completed sessions, ignoring superseded ones. */
export function bestsByExercise(logs: TrainingLog[], exceptSessionId?: string): Map<string, number> {
  const map = new Map<string, number>();
  for (const log of logs)
    for (const s of log.sessions) {
      if (s.id === exceptSessionId || s.status !== 'completed') continue;
      for (const e of s.entries) {
        const b = best(e);
        if (b !== undefined && b > (map.get(exerciseKey(e.name)) ?? -Infinity)) map.set(exerciseKey(e.name), b);
      }
    }
  return map;
}

/** Exercises where this session beat every earlier one. The first time an exercise is done is not a record. */
export function personalBests(session: Session, logs: TrainingLog[]): { name: string; weightKg: number }[] {
  const earlier = bestsByExercise(logs, session.id);
  const result: { name: string; weightKg: number }[] = [];
  for (const e of session.entries) {
    const b = best(e);
    const before = earlier.get(exerciseKey(e.name));
    if (b !== undefined && before !== undefined && b > before) result.push({ name: e.name, weightKg: b });
  }
  return result;
}

/** The weight last used per exercise name, from the completed sessions, latest workout date last. */
export function lastWeights(logs: TrainingLog[], exceptSessionId?: string): LastWeights {
  const sessions = logs
    .flatMap((l) => l.sessions)
    .filter((s) => s.status === 'completed' && s.id !== exceptSessionId)
    .sort((a, b) => a.date.localeCompare(b.date) || (a.finishedAt ?? '').localeCompare(b.finishedAt ?? ''));
  const map = new Map<string, number>();
  for (const s of sessions)
    for (const e of s.entries) {
      const w = e.sets.filter((x) => x.done && x.type !== 'warmup' && x.weightKg !== undefined).at(-1)?.weightKg;
      if (w !== undefined) map.set(exerciseKey(e.name), w);
    }
  return map;
}
