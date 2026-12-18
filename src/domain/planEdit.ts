// Pure plan-editing operations. The UI calls these and never builds plan data itself.
import { strings } from '../config/strings';
import { assignPlanIds, newId, type IdFactory } from './ids';
import { SCHEMA_VERSION } from './types';
import type {
  Day,
  Exercise,
  ExerciseEntry,
  Plan,
  Range,
  RestDay,
  SetGroup,
  TrainingDay,
  Week,
} from './types';

export function moveItem<T>(items: readonly T[], from: number, to: number): T[] {
  const copy = [...items];
  if (from === to || from < 0 || to < 0 || from >= copy.length || to >= copy.length) return copy;
  const [item] = copy.splice(from, 1);
  copy.splice(to, 0, item as T);
  return copy;
}
export const removeAt = <T>(items: readonly T[], index: number): T[] =>
  items.filter((_, i) => i !== index);
export const replaceAt = <T>(items: readonly T[], index: number, value: T): T[] =>
  items.map((item, i) => (i === index ? value : item));

/** Drops undefined values and empty strings so stored data stays minimal. */
export function compact<T extends object>(value: T): T {
  return Object.fromEntries(
    Object.entries(value).filter(([, v]) => v !== undefined && v !== ''),
  ) as T;
}

export const hasKey = (obj: object, key: string) => Object.prototype.hasOwnProperty.call(obj, key);

export function blankPlan(make: IdFactory = newId, now = new Date().toISOString()): Plan {
  return {
    schemaVersion: SCHEMA_VERSION,
    type: 'training-plan',
    id: make(),
    name: strings.plansUi.newName,
    updatedAt: now,
    weekLengthDays: 7,
    exercises: {},
    weeks: [],
  };
}

export function duplicatePlan(plan: Plan, make: IdFactory = newId, now = new Date().toISOString()): Plan {
  const copy = assignPlanIds(structuredClone(plan), make, true);
  return { ...copy, name: plan.name + strings.common.copySuffix, updatedAt: now };
}

export const newWeek = (number: number, make: IdFactory = newId): Week => ({
  id: make(),
  label: `Week ${number}`,
  kind: 'normal',
  days: [],
});
export const newTrainingDay = (label: string, make: IdFactory = newId): TrainingDay => ({
  id: make(),
  label,
  exercises: [],
});
export const newRestDay = (make: IdFactory = newId): RestDay => ({ id: make(), rest: true });

export const trainingDayCount = (week: Week) => week.days.filter((d) => d.rest !== true).length;

export function cloneDay(day: Day, make: IdFactory = newId): Day {
  if (day.rest === true) return { ...day, id: make() };
  return {
    ...structuredClone(day),
    id: make(),
    exercises: day.exercises.map((e) => ({ ...structuredClone(e), id: make() })),
  };
}

export function cloneWeek(week: Week, make: IdFactory = newId): Week {
  return {
    ...structuredClone(week),
    id: make(),
    label: week.label + strings.common.copySuffix,
    days: week.days.map((d) => cloneDay(d, make)),
  };
}

export interface Adjustment {
  mode: 'kg' | 'percent';
  amount: number;
  step: number;
}

const roundTo = (value: number, step: number) =>
  step > 0 ? Number((Math.round(value / step) * step).toFixed(4)) : value;

/** Applies a change to every weight in the week, rounded to the step. */
export function adjustWeights(week: Week, { mode, amount, step }: Adjustment): Week {
  const adjust = (w: number) =>
    Math.max(0, roundTo(mode === 'kg' ? w + amount : w * (1 + amount / 100), step));
  const range = (r: Range): Range =>
    typeof r === 'number' ? adjust(r) : { min: adjust(r.min), max: adjust(r.max) };
  return {
    ...week,
    days: week.days.map((day) =>
      day.rest === true
        ? day
        : {
            ...day,
            exercises: day.exercises.map((entry) => ({
              ...entry,
              sets: entry.sets.map((s) =>
                s.weightKg === undefined ? s : { ...s, weightKg: range(s.weightKg) },
              ),
            })),
          },
    ),
  };
}

/** Pads with rest days when placing a day beyond the current end of the week. */
export function placeDay(week: Week, index: number, day: Day, make: IdFactory = newId): Week {
  const days = [...week.days];
  while (days.length < index) days.push(newRestDay(make));
  days[index] = day;
  return { ...week, days };
}

export function insertDay(week: Week, index: number, day: Day): Week {
  const days = [...week.days];
  days.splice(index, 0, day);
  return { ...week, days };
}

export const moveDay = (week: Week, index: number, to: number): Week => ({
  ...week,
  days: moveItem(week.days, index, to),
});

export function uniqueExerciseKey(exercises: Record<string, Exercise>, name: string): string {
  const base =
    name
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^A-Za-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .toLowerCase() || 'exercise';
  let key = base;
  for (let n = 2; hasKey(exercises, key); n += 1) key = `${base}-${n}`;
  return key;
}

export function addExercise(plan: Plan, name: string): { plan: Plan; key: string } {
  const key = uniqueExerciseKey(plan.exercises, name);
  return { key, plan: { ...plan, exercises: { ...plan.exercises, [key]: { name } } } };
}

export function exerciseUsage(plan: Plan, key: string): number {
  let n = 0;
  for (const week of plan.weeks) {
    for (const day of week.days) {
      if (day.rest !== true) n += day.exercises.filter((e) => e.exercise === key).length;
    }
  }
  return n;
}

/** Keeps a set group's reps consistent with the exercise: one number per part, or a single value. */
export function retargetReps(group: SetGroup, exercise: Exercise | undefined): SetGroup {
  const parts = exercise?.parts?.length ?? 0;
  if (parts >= 2) {
    return Array.isArray(group.reps) && group.reps.length === parts
      ? group
      : { ...group, reps: Array<number>(parts).fill(1) };
  }
  return Array.isArray(group.reps) ? { ...group, reps: group.reps[0] ?? 1 } : group;
}

export const defaultSetGroup = (exercise?: Exercise): SetGroup =>
  retargetReps({ type: 'work', count: 3, reps: 5 }, exercise);

export const newEntry = (key: string, exercise?: Exercise, make: IdFactory = newId): ExerciseEntry => ({
  id: make(),
  exercise: key,
  sets: [defaultSetGroup(exercise)],
});

export const mapWeek = (plan: Plan, weekId: string, fn: (w: Week) => Week): Plan => ({
  ...plan,
  weeks: plan.weeks.map((w) => (w.id === weekId ? fn(w) : w)),
});

export const mapTrainingDay = (
  plan: Plan,
  weekId: string,
  dayId: string,
  fn: (d: TrainingDay) => TrainingDay,
): Plan =>
  mapWeek(plan, weekId, (w) => ({
    ...w,
    days: w.days.map((d) => (d.id === dayId && d.rest !== true ? fn(d) : d)),
  }));

export const mapEntry = (
  plan: Plan,
  weekId: string,
  dayId: string,
  entryId: string,
  fn: (e: ExerciseEntry) => ExerciseEntry,
): Plan =>
  mapTrainingDay(plan, weekId, dayId, (d) => ({
    ...d,
    exercises: d.exercises.map((e) => (e.id === entryId ? fn(e) : e)),
  }));

export function findTrainingDay(week: Week | undefined, dayId: string): TrainingDay | undefined {
  const day = week?.days.find((d) => d.id === dayId);
  return day && day.rest !== true ? day : undefined;
}
