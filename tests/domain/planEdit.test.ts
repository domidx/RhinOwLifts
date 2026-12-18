import { describe, expect, it } from 'vitest';
import { exportFileName, planFile, serialize } from '../../src/domain/exportFile';
import { formatRange, formatSetGroup, formatSets } from '../../src/domain/format';
import { parseFile } from '../../src/domain/importFile';
import * as edit from '../../src/domain/planEdit';
import { locationLabel, planWarnings, validatePlanDraft } from '../../src/domain/validate';
import sample from '../../src/domain/schemas/sample-plan.json';
import type { Plan, TrainingDay } from '../../src/domain/types';

let n = 0;
const make = () => `gen-${++n}`;
const load = (): Plan => {
  const r = parseFile(JSON.stringify(sample), make);
  if (!r.ok || r.type !== 'training-plan') throw new Error('sample');
  return r.value;
};
const day = (p: Plan, w: number, d: number) => p.weeks[w]!.days[d] as TrainingDay;

describe('set notation', () => {
  const ex = sample.exercises;
  it.each([
    [{ count: 5, reps: 5, weightKg: 102.5 }, undefined, '5 × 5 @ 102.5 kg'],
    [{ count: { min: 3, max: 4 }, reps: 5, weightKg: 87.5 }, undefined, '3–4 × 5 @ 87.5 kg'],
    [{ count: 3, reps: { min: 8, max: 12 } }, undefined, '3 × 8–12'],
    [{ count: 5, reps: [1, 1], weightKg: 65 }, ex['clean-jerk'], '5 × (1+1) @ 65 kg'],
    [{ count: 3, reps: { min: 8, max: 12 } }, ex['db-row'], '3 × 8–12 each side'],
    [{ reps: 1, weightKg: { min: 147.5, max: 150 } }, undefined, '1 × 1 @ 147.5–150 kg'],
    [{ reps: Number.NaN }, undefined, '1 × ?'],
  ])('%j', (group, exercise, text) => {
    expect(formatSetGroup(group as never, exercise)).toBe(text);
  });
  it('joins groups and collapses equal ranges', () => {
    expect(formatSets([{ reps: 3 }, { reps: 2 }])).toBe('1 × 3, 1 × 2');
    expect(formatRange({ min: 4, max: 4 })).toBe('4');
  });
});

describe('plan editing', () => {
  it('moves, removes and replaces without mutating', () => {
    const a = [1, 2, 3];
    expect(edit.moveItem(a, 0, 2)).toEqual([2, 3, 1]);
    expect(edit.moveItem(a, 0, 9)).toEqual(a);
    expect(edit.removeAt(a, 1)).toEqual([1, 3]);
    expect(edit.replaceAt(a, 1, 9)).toEqual([1, 9, 3]);
    expect(a).toEqual([1, 2, 3]);
    expect(edit.compact({ a: 1, b: undefined, c: '' })).toEqual({ a: 1 });
  });

  it('builds a blank plan that is valid, and a copy with all-new ids', () => {
    const blank = edit.blankPlan(make, '2027-01-01T00:00:00Z');
    expect(validatePlanDraft(blank)).toEqual([]);
    const copy = edit.duplicatePlan(load(), make, '2027-01-01T00:00:00Z');
    expect(copy.name).toBe('Sample 3-day strength plan (copy)');
    expect(copy.id).not.toBe(sample.id);
    expect(validatePlanDraft(copy)).toEqual([]);
  });

  it('clones a week with fresh ids that still validates', () => {
    const plan = load();
    const copy = edit.cloneWeek(plan.weeks[0]!, make);
    const ids = JSON.stringify(copy).match(/"id":"[^"]+"/g)!;
    expect(new Set(ids).size).toBe(ids.length);
    expect(JSON.stringify(plan.weeks[0]).includes(copy.id)).toBe(false);
    expect(validatePlanDraft({ ...plan, weeks: [...plan.weeks, copy] })).toEqual([]);
  });

  it('adjusts weights by kilograms and percent, rounded to the step', () => {
    const week = load().weeks[0]!;
    const kg = edit.adjustWeights(week, { mode: 'kg', amount: 2.5, step: 2.5 });
    const squat = (day({ weeks: [kg] } as never, 0, 0)).exercises[1]!.sets[0]!;
    expect(squat.weightKg).toBe(105);
    const pct = edit.adjustWeights(week, { mode: 'percent', amount: 5, step: 2.5 });
    expect(day({ weeks: [pct] } as never, 0, 0).exercises[1]!.sets[0]!.weightKg).toBe(107.5);
    const down = edit.adjustWeights(week, { mode: 'kg', amount: -1000, step: 2.5 });
    expect(day({ weeks: [down] } as never, 0, 0).exercises[1]!.sets[0]!.weightKg).toBe(0);
    const ranged = edit.adjustWeights(
      { ...week, days: [{ id: 'd', label: 'x', exercises: [{ id: 'e', exercise: 'a', sets: [{ reps: 1, weightKg: { min: 100, max: 102.5 } }, { reps: 1 }] }] }] },
      { mode: 'kg', amount: 5, step: 2.5 },
    );
    expect((ranged.days[0] as TrainingDay).exercises[0]!.sets).toEqual([{ reps: 1, weightKg: { min: 105, max: 107.5 } }, { reps: 1 }]);
  });

  it('places days, padding with rest days, and reorders', () => {
    const week = edit.newWeek(1, make);
    const placed = edit.placeDay(week, 2, edit.newTrainingDay('Day 1', make), make);
    expect(placed.days.map((d) => d.rest === true)).toEqual([true, true, false]);
    expect(edit.trainingDayCount(placed)).toBe(1);
    expect(edit.moveDay(placed, 2, 0).days[0]!.rest).toBeUndefined();
    expect(edit.insertDay(placed, 1, edit.newRestDay(make)).days).toHaveLength(4);
    expect(edit.cloneDay(edit.newRestDay(make), make).rest).toBe(true);
  });

  it('creates unique library keys and counts usage', () => {
    const plan = load();
    expect(edit.uniqueExerciseKey(plan.exercises, 'Back squat')).toBe('back-squat-2');
    expect(edit.uniqueExerciseKey(plan.exercises, 'Zürich!!')).toBe('zurich');
    expect(edit.uniqueExerciseKey({}, '???')).toBe('exercise');
    expect(edit.uniqueExerciseKey(plan.exercises, 'constructor')).toBe('constructor');
    expect(edit.exerciseUsage(plan, 'back-squat')).toBe(4);
    const added = edit.addExercise(plan, 'Pull-up');
    expect(added.plan.exercises[added.key]).toEqual({ name: 'Pull-up' });
  });

  it('retargets reps when the exercise changes', () => {
    const complex = sample.exercises['clean-jerk'];
    expect(edit.retargetReps({ reps: 5 }, complex).reps).toEqual([1, 1]);
    expect(edit.retargetReps({ reps: [2, 1] }, complex).reps).toEqual([2, 1]);
    expect(edit.retargetReps({ reps: [2, 1] }, { name: 'x' }).reps).toBe(2);
    expect(edit.retargetReps({ reps: 5 }, { name: 'x' }).reps).toBe(5);
    expect(edit.defaultSetGroup(complex).reps).toEqual([1, 1]);
  });

  it('maps into nested levels', () => {
    const plan = load();
    const w = plan.weeks[0]!;
    const d = w.days[0] as TrainingDay;
    const e = d.exercises[0]!;
    const next = edit.mapEntry(plan, w.id, d.id, e.id, (x) => ({ ...x, note: 'hi' }));
    expect(day(next, 0, 0).exercises[0]!.note).toBe('hi');
    expect(edit.findTrainingDay(next.weeks[0], d.id)).toBeDefined();
    expect(edit.findTrainingDay(next.weeks[0], w.days[1]!.id)).toBeUndefined();
    expect(edit.newEntry('snatch', undefined, make).sets).toHaveLength(1);
  });
});

describe('validation helpers', () => {
  it('rejects NaN and reports readable locations', () => {
    const plan = load();
    const bad = structuredClone(plan);
    day(bad, 0, 0).exercises[1]!.sets[0]!.reps = Number.NaN;
    day(bad, 0, 2).exercises = [];
    const issues = validatePlanDraft(bad).map((i) => `${locationLabel(bad, i.path)}: ${i.message}`);
    expect(issues).toEqual([
      'Week 1 › Day 1 › Back squat › Set group 1 › Reps: expected an integer, a range or an array of integers',
      'Week 1 › Day 2 › Exercises: needs at least 1 item',
    ]);
  });

  it('labels library and plan-level paths', () => {
    const plan = load();
    expect(locationLabel(plan, 'exercises.snatch.defaultRestSec')).toBe('Snatch › Default rest');
    expect(locationLabel(plan, 'name')).toBe('Name');
    expect(locationLabel(plan, 'weeks[1].days[1]')).toBe('Week 2 (deload) › Rest');
    expect(locationLabel(plan, 'weeks[9].days[9].exercises[9]')).toBe('Week 10 › Day 10 › Exercise 10');
  });

  it('warns about rest weeks, unused exercises and empty plans', () => {
    const plan = load();
    expect(planWarnings(plan)).toEqual([]);
    const odd = { ...plan, weeks: [{ ...plan.weeks[0]!, days: [] }], exercises: { ...plan.exercises, spare: { name: 'Spare' } } };
    expect(planWarnings(odd)).toEqual([
      'Week 1 has no training days (a rest week).',
      'The exercise "Snatch" is not used.',
      'The exercise "Back squat" is not used.',
      'The exercise "Clean & jerk" is not used.',
      'The exercise "Front squat" is not used.',
      'The exercise "Ring rows" is not used.',
      'The exercise "One-arm dumbbell row" is not used.',
      'The exercise "Spare" is not used.',
    ]);
    expect(planWarnings({ ...plan, weeks: [] })[0]).toBe('The plan has no weeks.');
  });
});

describe('export', () => {
  it('names files safely', () => {
    expect(exportFileName('Morning strength', 'plan')).toBe('Morning strength.plan.json');
    expect(exportFileName('A&B: "Plan" #1 (v2)', 'log')).toBe('AB Plan 1 v2.log.json');
    expect(exportFileName('Größe 力量', 'plan')).toBe('Größe 力量.plan.json');
    expect(exportFileName('///', 'log')).toBe('log.log.json');
  });

  it('round-trips a plan exactly', () => {
    const plan = load();
    const { name, text } = planFile(plan);
    expect(name).toBe('Sample 3-day strength plan.plan.json');
    expect(text.endsWith('\n')).toBe(true);
    const again = parseFile(text);
    expect(again.ok && again.value).toEqual(plan);
    expect(serialize({ a: 1 })).toBe('{\n  "a": 1\n}\n');
  });
});
