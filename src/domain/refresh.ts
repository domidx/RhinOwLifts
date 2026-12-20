// LOG-7: replace the log's copy of every day that has no session with the plan's current version.
import type { Plan, TrainingLog } from './types';

export interface Refresh {
  log: TrainingLog;
  /** Days replaced. */
  changed: number;
}

/** Days are matched by id. Days added to or removed from the plan are not handled. */
export function refreshFromPlan(log: TrainingLog, plan: Plan): Refresh {
  const started = new Set(log.sessions.map((s) => s.dayId));
  const current = new Map(plan.weeks.flatMap((w) => w.days.map((d) => [d.id, d] as const)));
  const usedExercises = new Set<string>();
  let changed = 0;
  const weeks = log.plan.weeks.map((week) => ({
    ...week,
    days: week.days.map((day) => {
      const fresh = current.get(day.id);
      if (started.has(day.id) || fresh === undefined || day.rest === true || fresh.rest === true) return day;
      if (JSON.stringify(fresh) === JSON.stringify(day)) return day;
      changed += 1;
      for (const e of fresh.exercises) usedExercises.add(e.exercise);
      return fresh;
    }),
  }));
  if (changed === 0) return { log, changed };
  // Finished sessions keep their own exercise names, so updating the library entries is safe.
  const exercises = { ...log.plan.exercises };
  for (const id of usedExercises) {
    const fresh = plan.exercises[id];
    if (fresh) exercises[id] = fresh;
  }
  return { log: { ...log, plan: { ...log.plan, weeks, exercises } }, changed };
}
