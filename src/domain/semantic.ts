// Rules JSON Schema cannot express (Appendix A and C).
import { strings } from '../config/strings';
import type { Issue } from './errors';
import type { Plan, TrainingLog } from './types';

const t = strings.validation;

export function checkPlan(plan: Plan, prefix = ''): Issue[] {
  const issues: Issue[] = [];
  const add = (path: string, message: string) => issues.push({ path: prefix + path, message });
  const range = (value: unknown, path: string) => {
    if (typeof value !== 'object' || value === null || Array.isArray(value)) return;
    const { min, max } = value as { min: number; max: number };
    if (min > max) add(path, t.minOverMax);
  };
  const ids = new Set<string>();
  const unique = (id: string | undefined, path: string) => {
    if (!id) return;
    if (ids.has(id)) add(path, t.duplicateId);
    ids.add(id);
  };

  unique(plan.id, 'id');
  range(plan.defaults?.restSec, 'defaults.restSec');
  for (const [key, exercise] of Object.entries(plan.exercises)) {
    range(exercise.defaultRestSec, `exercises.${key}.defaultRestSec`);
  }

  const weekLength = plan.weekLengthDays ?? 7;
  plan.weeks.forEach((week, w) => {
    const wp = `weeks[${w}]`;
    unique(week.id, `${wp}.id`);
    if (week.days.length > weekLength) add(`${wp}.days`, t.tooManyDays(week.days.length, weekLength));
    week.days.forEach((day, d) => {
      const dp = `${wp}.days[${d}]`;
      unique(day.id, `${dp}.id`);
      if (day.rest === true) return;
      day.exercises.forEach((entry, e) => {
        const ep = `${dp}.exercises[${e}]`;
        unique(entry.id, `${ep}.id`);
        const exercise = Object.prototype.hasOwnProperty.call(plan.exercises, entry.exercise)
          ? plan.exercises[entry.exercise]
          : undefined;
        if (!exercise) add(`${ep}.exercise`, t.unknownExercise(entry.exercise));
        entry.sets.forEach((set, s) => {
          const sp = `${ep}.sets[${s}]`;
          range(set.count, `${sp}.count`);
          range(set.weightKg, `${sp}.weightKg`);
          range(set.restSec, `${sp}.restSec`);
          if (!Array.isArray(set.reps)) range(set.reps, `${sp}.reps`);
          else if (exercise && exercise.parts?.length !== set.reps.length) {
            add(`${sp}.reps`, t.complexMismatch);
          }
        });
      });
    });
  });
  return issues;
}

export function checkLog(log: TrainingLog): Issue[] {
  const issues = checkPlan(log.plan, 'plan.');
  const trainingDayIds = new Set<string>();
  log.plan.weeks.forEach((week, w) => {
    if (!week.id) issues.push({ path: `plan.weeks[${w}].id`, message: t.required('id') });
    week.days.forEach((day, d) => {
      const path = `plan.weeks[${w}].days[${d}]`;
      if (!day.id) issues.push({ path: `${path}.id`, message: t.required('id') });
      if (day.rest === true) return;
      trainingDayIds.add(day.id);
      day.exercises.forEach((entry, e) => {
        if (!entry.id) {
          issues.push({ path: `${path}.exercises[${e}].id`, message: t.required('id') });
        }
      });
    });
  });
  log.schedule.forEach((item, i) => {
    if (!trainingDayIds.has(item.dayId)) {
      issues.push({ path: `schedule[${i}].dayId`, message: t.unknownDay });
    }
  });
  return issues;
}
