import type { Plan } from './types';

export type IdFactory = () => string;

export const newId: IdFactory = () => crypto.randomUUID();

/** Assigns missing (and, when `regenerate` is set, all) plan, week, day and entry ids. */
export function assignPlanIds(plan: Plan, make: IdFactory = newId, regenerate = false): Plan {
  const id = (current: string | undefined) => (!regenerate && current ? current : make());
  return {
    ...plan,
    id: id(plan.id),
    weeks: plan.weeks.map((week) => ({
      ...week,
      id: id(week.id),
      days: week.days.map((day) =>
        day.rest === true
          ? { ...day, id: id(day.id) }
          : {
              ...day,
              id: id(day.id),
              exercises: day.exercises.map((entry) => ({ ...entry, id: id(entry.id) })),
            },
      ),
    })),
  };
}
