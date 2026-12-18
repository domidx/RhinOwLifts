import { strings } from '../config/strings';
import { describeErrors, type Issue } from './errors';
import { validatePlan } from './generated/validators';
import { hasKey } from './planEdit';
import { checkPlan } from './semantic';
import type { Plan } from './types';

/** Full validation of a plan being edited: schema first, then the rules a schema cannot express. */
export function validatePlanDraft(plan: Plan): Issue[] {
  if (!validatePlan(plan)) return describeErrors(validatePlan.errors ?? []);
  return checkPlan(plan);
}

const FIELDS: Record<string, string> = {
  name: 'Name',
  label: 'Name',
  reps: 'Reps',
  count: 'Number of sets',
  weightKg: 'Weight',
  restSec: 'Rest',
  defaultRestSec: 'Default rest',
  weekLengthDays: 'Days in a week',
  parts: 'Parts',
  exercise: 'Exercise',
  exercises: 'Exercises',
  days: 'Days',
  sets: 'Set groups',
  id: 'Id',
};

/** `weeks[0].days[1].sets[0].reps` becomes "Week 1 › Day 2 › Set group 1 › Reps". */
export function locationLabel(plan: Plan, path: string): string {
  const tokens = path.match(/[A-Za-z_][\w-]*|\d+/g) ?? [];
  const isIndex = (t: string | undefined): t is string => t !== undefined && /^\d+$/.test(t);
  const out: string[] = [];
  let week: Plan['weeks'][number] | undefined;
  let day: Plan['weeks'][number]['days'][number] | undefined;
  for (let i = 0; i < tokens.length; i += 1) {
    const t = tokens[i]!;
    const next = tokens[i + 1];
    if (t === 'weeks' && isIndex(next)) {
      week = plan.weeks[Number(next)];
      out.push(week?.label || `Week ${Number(next) + 1}`);
      i += 1;
    } else if (t === 'days' && isIndex(next)) {
      day = week?.days[Number(next)];
      out.push(day === undefined ? `Day ${Number(next) + 1}` : day.rest === true ? strings.common.restDay : day.label);
      i += 1;
    } else if (t === 'exercises' && isIndex(next)) {
      const key = (day && day.rest !== true ? day.exercises[Number(next)]?.exercise : undefined) ?? '';
      out.push((hasKey(plan.exercises, key) && plan.exercises[key]?.name) || `Exercise ${Number(next) + 1}`);
      i += 1;
    } else if (t === 'exercises' && next !== undefined && !isIndex(next)) {
      out.push((hasKey(plan.exercises, next) && plan.exercises[next]?.name) || next);
      i += 1;
    } else if (t === 'sets' && isIndex(next)) {
      out.push(strings.editor.setGroup(Number(next) + 1));
      i += 1;
    } else {
      out.push(FIELDS[t] ?? t);
    }
  }
  return out.join(' › ');
}

export function planWarnings(plan: Plan): string[] {
  const w = strings.warnings;
  const warnings: string[] = [];
  if (plan.weeks.length === 0) warnings.push(w.noWeeks);
  for (const week of plan.weeks) {
    if (!week.days.some((d) => d.rest !== true)) warnings.push(w.restWeek(week.label));
  }
  const used = new Set(
    plan.weeks.flatMap((wk) => wk.days.flatMap((d) => (d.rest === true ? [] : d.exercises.map((e) => e.exercise)))),
  );
  for (const [key, exercise] of Object.entries(plan.exercises)) {
    if (!used.has(key)) warnings.push(w.unusedExercise(exercise.name));
  }
  return warnings;
}
