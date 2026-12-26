// The numbers a day starts with: what the plan fixes, and for ranges what was done last time on the
// same day. The user can change any of them before starting.
import { exerciseKey } from './names';
import { hasKey } from './planEdit';
import { defaultReps, defaultWeight, type LastWeights } from './runner';
import { findDay } from './schedule';
import type { Plan, Session, SetGroup, SetResult, TrainingDay, TrainingLog } from './types';

export interface PrepValues {
  sets: number;
  reps: number | number[];
  weightKg?: number;
}

/** What the user changed, keyed by `rowKey`. Fields left alone keep following the defaults. */
export type PrepDraft = Record<string, Partial<PrepValues>>;

export const rowKey = (entryId: string, group: number) => `${entryId}.${group}`;

export interface PrepRow {
  key: string;
  group: SetGroup;
  values: PrepValues;
}

export interface PrepEntry {
  name: string;
  /** The session the range defaults came from. */
  last?: { dayLabel: string; date: string; sets: SetResult[] };
  rows: PrepRow[];
}

const isRange = (v: unknown) => typeof v === 'object' && v !== null && !Array.isArray(v);
const norm = (label: string | undefined) => (label ?? '').trim().toLowerCase();
const nameOf = (plan: Plan, key: string) => (hasKey(plan.exercises, key) && plan.exercises[key]?.name) || key;

/** Where a day stands among the training days of its week. */
function slot(log: TrainingLog, dayId: string): number {
  const found = findDay(log, dayId);
  return found ? found.week.days.filter((d) => d.rest !== true).findIndex((d) => d.id === dayId) : -1;
}

/**
 * Finished sessions of the same day, newest first: days with the same name, or, when the plan names
 * its days differently each week, the day in the same place in the week.
 */
function sameDaySessions(logs: TrainingLog[], log: TrainingLog, dayId: string): Session[] {
  const label = norm(findDay(log, dayId)?.day.label);
  const at = slot(log, dayId);
  const done = logs
    .filter((l) => l.planId === log.planId)
    .flatMap((l) => l.sessions.filter((s) => s.status === 'completed').map((s) => ({ l, s })))
    .sort((a, b) => b.s.date.localeCompare(a.s.date) || (b.s.finishedAt ?? '').localeCompare(a.s.finishedAt ?? ''));
  const named = done.filter(({ s }) => norm(s.dayLabel) === label);
  return (named.length ? named : done.filter(({ l, s }) => slot(l, s.dayId) === at)).map(({ s }) => s);
}

/** Consecutive sets with the same prescription, which is what one set group produced. */
function runs(sets: SetResult[]): SetResult[][] {
  const out: SetResult[][] = [];
  let previous: string | undefined;
  for (const set of sets) {
    const id = JSON.stringify([set.planned?.reps, set.planned?.weightKg]);
    if (id === previous) out.at(-1)?.push(set);
    else out.push([set]);
    previous = id;
  }
  return out;
}

const maxSets = (group: SetGroup) => (typeof group.count === 'object' ? group.count.max : (group.count ?? 1));
const minSets = (group: SetGroup) => (typeof group.count === 'object' ? group.count.min : (group.count ?? 1));
const ranged = (group: SetGroup) => isRange(group.count) || isRange(group.reps) || isRange(group.weightKg);
const sameShape = (a: number | number[], b: number | number[]) =>
  Array.isArray(a) ? Array.isArray(b) && a.length === b.length : !Array.isArray(b);

export function prepareDay(
  logs: TrainingLog[],
  log: TrainingLog,
  day: TrainingDay,
  weights: LastWeights,
  draft: PrepDraft = {},
): PrepEntry[] {
  const sessions = sameDaySessions(logs, log, day.id);
  const seen = new Map<string, number>();
  return day.exercises.map((entry) => {
    const name = nameOf(log.plan, entry.exercise);
    const key = exerciseKey(name);
    // The same exercise twice in one day is matched in order.
    const nth = seen.get(key) ?? 0;
    seen.set(key, nth + 1);
    let last: PrepEntry['last'];
    for (const s of sessions) {
      const sets = s.entries.filter((e) => exerciseKey(e.name) === key)[nth]?.sets.filter((x) => x.done);
      if (sets?.length) {
        last = { dayLabel: s.dayLabel ?? '', date: s.date, sets };
        break;
      }
    }
    const rangedSeen = new Map<string, number>();
    const rows = entry.sets.map((group, g): PrepRow => {
      const type = group.type ?? 'work';
      // The first set done last time under the matching prescription.
      let before: SetResult[] | undefined;
      if (last && (ranged(group) || group.weightKg === undefined)) {
        const all = runs(last.sets.filter((s) => s.type === type));
        const alike = all.filter((r) => {
          const p = r[0]?.planned;
          return isRange(p?.reps) || isRange(p?.weightKg);
        });
        const from = alike.length ? alike : all;
        const index = rangedSeen.get(type) ?? 0;
        rangedSeen.set(type, index + 1);
        before = from[Math.min(index, from.length - 1)];
      }
      const first = before?.[0];
      const planReps = defaultReps(group.reps);
      const reps = isRange(group.reps) && first?.reps !== undefined && sameShape(first.reps, planReps) ? first.reps : planReps;
      const planWeight = defaultWeight(group);
      const weightKg =
        group.weightKg === undefined
          ? (first?.weightKg ?? weights.get(key))
          : isRange(group.weightKg)
            ? (first?.weightKg ?? planWeight)
            : planWeight;
      const sets = isRange(group.count) && before ? before.length : minSets(group);
      const rk = rowKey(entry.id, g);
      return {
        key: rk,
        group,
        values: { sets, reps, ...(weightKg === undefined ? {} : { weightKg }), ...draft[rk] },
      };
    });
    return { name, ...(last ? { last } : {}), rows };
  });
}

/**
 * Puts the chosen numbers on a new session's sets. The plan's prescription stays beside them. With a
 * range of sets, those beyond the chosen number stay available as optional ones.
 */
export function applyPrep(session: Session, prepared: PrepEntry[]): Session {
  return {
    ...session,
    entries: session.entries.map((entry, i) => {
      const rows = prepared[i]?.rows;
      if (!rows) return entry;
      let at = 0;
      return {
        ...entry,
        sets: rows.flatMap(({ group, values }) => {
          const max = maxSets(group);
          const template = entry.sets[at] as SetResult;
          at += max;
          const length = isRange(group.count) ? Math.max(values.sets, max) : values.sets;
          return Array.from({ length }, (_, k): SetResult => {
            const { optional: _o, ...set } = template;
            return {
              ...set,
              ...(group.optional || k >= values.sets ? { optional: true } : {}),
              ...(k >= max ? { extra: true } : {}),
              reps: values.reps,
              ...(values.weightKg === undefined ? {} : { weightKg: values.weightKg }),
            };
          });
        }),
      };
    }),
  };
}
