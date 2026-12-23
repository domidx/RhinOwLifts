import { newId, type IdFactory } from './ids';
import { findDay } from './schedule';
import { resolveRest } from './rest';
import type { EntryResult, Plan, Range, Session, SetGroup, SetResult, TrainingLog } from './types';
import { hasKey } from './planEdit';
import { defaultReps, defaultWeight } from './runner';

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

/**
 * A day recorded as done without running it: every set that is not optional is marked done with the
 * planned reps and weight (a range uses its top reps and lowest weight, as the runner does). A day made
 * only of optional sets counts them all. Nothing is invented for sets that have no planned weight.
 */
export function completedSession(
  log: TrainingLog,
  dayId: string,
  date: string,
  make: IdFactory = newId,
  now = new Date().toISOString(),
): Session {
  const entries = entriesFor(log.plan, dayId);
  const any = entries.some((e) => e.sets.some((s) => s.optional !== true));
  return {
    ...base(log, dayId, date, make, now),
    status: 'completed',
    finishedAt: now,
    entries: entries.map((entry) => ({
      ...entry,
      sets: entry.sets.map((set) => {
        if (any && set.optional === true) return set;
        const weight = defaultWeight(set.planned);
        return {
          ...set,
          reps: defaultReps(set.planned?.reps),
          ...(weight === undefined ? {} : { weightKg: weight }),
          done: true,
          ...(set.type === 'attempt' ? { outcome: 'made' as const } : {}),
        };
      }),
    })),
  };
}

/** An unfinished session turned into a finished one: pending sets are marked done as planned. */
export function finishAsPlanned(session: Session, now = new Date().toISOString()): Session {
  const { runner: _runner, ...rest } = session;
  return {
    ...rest,
    status: 'completed',
    finishedAt: now,
    updatedAt: now,
    entries: session.entries.map((entry) => ({
      ...entry,
      sets: entry.sets.map((set) => {
        if (set.done || set.skipped || entry.skipped || set.optional === true) return set;
        const weight = defaultWeight(set.planned);
        return {
          ...set,
          reps: set.reps ?? defaultReps(set.planned?.reps),
          ...(set.weightKg === undefined && weight !== undefined ? { weightKg: weight } : {}),
          done: true,
          ...(set.type === 'attempt' ? { outcome: 'made' as const } : {}),
        };
      }),
    })),
  };
}
