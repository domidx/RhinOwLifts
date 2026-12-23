// Training load per plan week: what the plan asks for beside what was done.
import { exerciseKey } from './names';
import { hasKey } from './planEdit';
import { currentSession, dayStatus, isFinished } from './schedule';
import { setsFromGroup } from './session';
import { defaultReps, defaultWeight } from './runner';
import { countsAsWork } from './summary';
import type { Plan, TrainingLog, Week, WeekKind } from './types';

export interface Load {
  /** Work sets and made attempts; warm-ups never count. */
  sets: number;
  reps: number;
  /** Weight × reps, doubled for one-sided exercises, as in the workout summary. */
  volumeKg: number;
  /** Average weight per repetition, over the sets that have a weight. */
  avgKg?: number;
}

export interface WeekLoad {
  label: string;
  kind: WeekKind;
  planned: Load;
  /** Absent until something of the week has been done. */
  done?: Load;
  /** Every training day of the week is completed or skipped. */
  complete: boolean;
}

interface Item {
  reps: number;
  weightKg?: number;
  perSide: boolean;
}

const total = (reps: number | number[]) => (Array.isArray(reps) ? reps.reduce((a, b) => a + b, 0) : reps);

function sum(items: Item[]): Load {
  let reps = 0;
  let volumeKg = 0;
  let weighted = 0;
  let weightedReps = 0;
  for (const i of items) {
    reps += i.reps;
    if (i.weightKg === undefined) continue;
    volumeKg += i.weightKg * i.reps * (i.perSide ? 2 : 1);
    weighted += i.weightKg * i.reps;
    weightedReps += i.reps;
  }
  return { sets: items.length, reps, volumeKg, ...(weightedReps > 0 ? { avgKg: weighted / weightedReps } : {}) };
}

const exerciseOf = (plan: Plan, key: string) => (hasKey(plan.exercises, key) ? plan.exercises[key] : undefined);

/** Required sets only, with the top of a reps range and the bottom of a weight range, as the runner fills them in. */
function plannedItems(plan: Plan, week: Week, only?: string): Item[] {
  return week.days.flatMap((day) =>
    day.rest === true
      ? []
      : day.exercises.flatMap((entry) => {
          const exercise = exerciseOf(plan, entry.exercise);
          if (only !== undefined && exerciseKey(exercise?.name || entry.exercise) !== only) return [];
          return entry.sets
            .flatMap((group) => setsFromGroup(group))
            .filter((s) => s.type !== 'warmup' && !s.optional)
            .map((s) => ({
              reps: total(defaultReps(s.planned?.reps)),
              weightKg: defaultWeight(s.planned),
              perSide: exercise?.perSide === true,
            }));
        }),
  );
}

function doneItems(log: TrainingLog, week: Week, only?: string): Item[] {
  return week.days.flatMap((day) => {
    const session = day.rest === true ? undefined : currentSession(log, day.id);
    return (session?.entries ?? []).flatMap((entry) => {
      if (only !== undefined && exerciseKey(entry.name) !== only) return [];
      const perSide = exerciseOf(log.plan, entry.exerciseId)?.perSide === true;
      return entry.sets
        .filter(countsAsWork)
        .map((s) => ({ reps: total(s.reps ?? 0), weightKg: s.weightKg, perSide }));
    });
  });
}

export function planLoad(plan: Plan, only?: string): WeekLoad[] {
  return plan.weeks.map((week) => ({
    label: week.label,
    kind: week.kind ?? 'normal',
    planned: sum(plannedItems(plan, week, only)),
    complete: false,
  }));
}

export function logLoad(log: TrainingLog, only?: string): WeekLoad[] {
  return planLoad(log.plan, only).map((planned, w) => {
    const week = log.plan.weeks[w] as Week;
    const days = week.days.filter((d) => d.rest !== true);
    const complete = days.length > 0 && days.every((d) => isFinished(dayStatus(log, d.id)));
    const items = doneItems(log, week, only);
    return { ...planned, complete, ...(complete || items.length ? { done: sum(items) } : {}) };
  });
}

/** The exercises of a plan, once each, in the order they first appear. */
export function loadExercises(plan: Plan): { key: string; name: string }[] {
  const found = new Map<string, string>();
  for (const week of plan.weeks)
    for (const day of week.days)
      if (day.rest !== true)
        for (const entry of day.exercises) {
          const name = exerciseOf(plan, entry.exercise)?.name || entry.exercise;
          if (!found.has(exerciseKey(name))) found.set(exerciseKey(name), name);
        }
  return [...found].map(([key, name]) => ({ key, name }));
}
