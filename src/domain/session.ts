import { newId, type IdFactory } from './ids';
import { findDay } from './schedule';
import { resolveRest } from './rest';
import type { EntryResult, Plan, Range, Session, SetGroup, SetResult, TrainingLog } from './types';
import { hasKey } from './planEdit';

/** One set per `count`; with a range, `min` required sets plus `max - min` optional extras. */
export function setsFromGroup(group: SetGroup, restSec?: Range): SetResult[] {
  const count = group.count ?? 1;
  const required = typeof count === 'number' ? count : count.min;
  const total = typeof count === 'number' ? count : count.max;
  return Array.from({ length: total }, (_, i) => ({
    type: group.type ?? 'work',
    ...(group.optional || i >= required ? { optional: true } : {}),
    planned: {
      reps: group.reps,
      ...(group.weightKg === undefined ? {} : { weightKg: group.weightKg }),
      ...(restSec === undefined ? {} : { restSec }),
    },
    done: false,
  }));
}

function entriesFor(plan: Plan, dayId: string): EntryResult[] {
  const days = plan.weeks.flatMap((w) => w.days).filter((d) => d.id === dayId && d.rest !== true);
  const day = days[0];
  if (!day || day.rest === true) return [];
  return day.exercises.map((entry) => {
    const exercise = hasKey(plan.exercises, entry.exercise) ? plan.exercises[entry.exercise] : undefined;
    return {
      exerciseId: entry.exercise,
      name: exercise?.name || entry.exercise,
      ...(entry.note ? { note: entry.note } : {}),
      sets: entry.sets.flatMap((group) =>
        setsFromGroup(group, resolveRest(group.restSec, exercise?.defaultRestSec, plan.defaults?.restSec)),
      ),
    };
  });
}

function base(log: TrainingLog, dayId: string, date: string, make: IdFactory, now: string) {
  const found = findDay(log, dayId);
  if (!found) throw new Error('Unknown day');
  return {
    id: make(),
    dayId,
    weekLabel: found.week.label,
    dayLabel: found.day.label,
    date,
    updatedAt: now,
  };
}

/** A new in-progress session, with its sets created from the day in the log's plan copy. */
export function startSession(
  log: TrainingLog,
  dayId: string,
  date: string,
  make: IdFactory = newId,
  now = new Date().toISOString(),
): Session {
  return {
    ...base(log, dayId, date, make, now),
    status: 'in-progress',
    startedAt: now,
    runner: { entryIndex: 0, setIndex: 0 },
    entries: entriesFor(log.plan, dayId),
  };
}

/** A skipped day has no entries and never moves other days. */
export function skipSession(
  log: TrainingLog,
  dayId: string,
  date: string,
  note: string | undefined,
  make: IdFactory = newId,
  now = new Date().toISOString(),
): Session {
  return {
    ...base(log, dayId, date, make, now),
    status: 'skipped',
    finishedAt: now,
    ...(note ? { note } : {}),
    entries: [],
  };
}
