import { describe, expect, it } from 'vitest';
import sample from '../../src/domain/schemas/sample-plan.json';
import { formatIssue } from '../../src/domain/errors';
import { MAX_BYTES, parseFile } from '../../src/domain/importFile';
import { assignPlanIds } from '../../src/domain/ids';
import type { Plan, TrainingDay, TrainingLog } from '../../src/domain/types';

let n = 0;
const make = () => `id-${++n}`;
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Any = any;
const copy = (): Any => structuredClone(sample);
const parse = (value: unknown) => parseFile(JSON.stringify(value), make);
const errorsOf = (value: unknown) => {
  const result = parse(value);
  expect(result.ok).toBe(false);
  return result.ok ? [] : result.issues.map(formatIssue);
};
const samplePlan = (): Plan => {
  const result = parse(sample);
  if (!result.ok || result.type !== 'training-plan') throw new Error('sample must import');
  return result.value;
};

describe('sample plan', () => {
  it('imports with 3 weeks, 7 training days and every id filled in', () => {
    const plan = samplePlan();
    expect(plan.weeks).toHaveLength(3);
    const days = plan.weeks.flatMap((w) => w.days);
    expect(days.filter((d) => d.rest !== true)).toHaveLength(7);
    expect(plan.weeks.every((w) => w.id) && days.every((d) => d.id)).toBe(true);
    expect((days[0] as TrainingDay).exercises.every((e) => e.id)).toBe(true);
    expect(plan.id).toBe(sample.id);
  });

  it('survives export and re-import unchanged', () => {
    const plan = samplePlan();
    const again = parse(plan);
    expect(again.ok && again.value).toEqual(plan);
  });

  it('gets new ids when regenerated, and is otherwise identical', () => {
    const plan = samplePlan();
    const other = assignPlanIds(plan, make, true);
    expect(other.id).not.toBe(plan.id);
    expect(other.weeks[0]!.days[0]!.id).not.toBe(plan.weeks[0]!.days[0]!.id);
    const strip = (p: Plan) => JSON.stringify(p, (k, v) => (k === 'id' ? undefined : (v as unknown)));
    expect(strip(other)).toBe(strip(plan));
  });
});

describe('rejected files', () => {
  it('names the path of a wrong reps value', () => {
    const bad = copy();
    bad.weeks[0].days[0].exercises[1].sets[0].reps = 'five';
    expect(errorsOf(bad)).toEqual([
      'weeks[0].days[0].exercises[1].sets[0].reps: expected an integer, a range or an array of integers',
    ]);
  });

  it('explains count and range errors once each', () => {
    const bad = copy();
    bad.weeks[0].days[0].exercises[0].sets[0].count = 0;
    bad.weeks[0].days[0].exercises[0].sets[0].weightKg = -5;
    expect(errorsOf(bad)).toEqual([
      'weeks[0].days[0].exercises[0].sets[0].count: expected a whole number of at least 1, or { min, max }',
      'weeks[0].days[0].exercises[0].sets[0].weightKg: expected a number of at least 0, or { min, max }',
    ]);
  });

  it('reports only the errors of the intended kind of day', () => {
    const training = copy();
    delete training.weeks[0].days[0].label;
    expect(errorsOf(training)).toEqual(['weeks[0].days[0]: missing "label"']);
    const rest = copy();
    rest.weeks[0].days[1].extra = 1;
    expect(errorsOf(rest)).toEqual(['weeks[0].days[1]: unexpected field "extra"']);
  });

  it.each([
    ['min over max', (p: Any) => (p.defaults.restSec = { min: 200, max: 100 }), 'defaults.restSec: min is greater than max'],
    ['unknown exercise', (p: Any) => (p.weeks[0].days[0].exercises[0].exercise = 'toString'), 'no exercise "toString"'],
    ['complex length', (p: Any) => (p.weeks[0].days[2].exercises[0].sets[0].reps = [1, 1, 1]), 'one number per exercise part'],
    ['too many days', (p: Any) => (p.weekLengthDays = 3), 'weeks[0].days: 5 days, but a week has only 3'],
    ['duplicate id', (p: Any) => { p.weeks[0].id = 'x'; p.weeks[1].id = 'x'; }, 'weeks[1].id: duplicate id'],
  ])('checks %s', (_name, change, expected) => {
    const bad = copy();
    change(bad);
    expect(errorsOf(bad).join('\n')).toContain(expected);
  });

  it.each([
    ['newer schema', { ...sample, schemaVersion: 99 }, 'Update the app'],
    ['missing version', { ...sample, schemaVersion: undefined }, 'schemaVersion'],
    ['unknown type', { ...sample, type: 'recipe' }, 'Unknown file type'],
    ['backup without a version', { type: 'backup' }, 'schemaVersion'],
    ['array', [1], 'not a RhinOwLifts file'],
  ])('refuses %s', (_name, value, expected) => {
    expect(errorsOf(value)[0]).toContain(expected);
  });

  it('refuses broken JSON and oversized files', () => {
    expect(parseFile('{').ok).toBe(false);
    const big = JSON.stringify({ ...sample, description: 'x'.repeat(MAX_BYTES['training-plan']) });
    const result = parseFile(big);
    expect(!result.ok && result.issues[0]!.message).toContain('5 MB');
    expect(parseFile('x'.repeat(MAX_BYTES.other + 1)).ok).toBe(false);
  });
});

describe('training log', () => {
  const log = (): TrainingLog => {
    const plan = samplePlan();
    return {
      schemaVersion: 1,
      type: 'training-log',
      id: 'log-1',
      name: 'Morning strength',
      planId: plan.id,
      startDate: '2027-01-04',
      status: 'active',
      updatedAt: '2027-01-04T08:00:00Z',
      plan,
      schedule: [{ dayId: plan.weeks[0]!.days[0]!.id, date: '2027-01-04' }],
      sessions: [],
    };
  };

  it('accepts a valid log', () => {
    expect(parse(log()).ok).toBe(true);
  });

  it('requires nested ids in the plan copy and known days in the schedule', () => {
    const bad: Any = log();
    delete bad.plan.weeks[0].id;
    delete bad.plan.weeks[1].days[0].id;
    delete bad.plan.weeks[1].days[2].exercises[0].id;
    bad.schedule[0].dayId = 'nope';
    expect(errorsOf(bad)).toEqual([
      'plan.weeks[0].id: missing "id"',
      'plan.weeks[1].days[0].id: missing "id"',
      'plan.weeks[1].days[2].exercises[0].id: missing "id"',
      'schedule[0].dayId: does not match a training day in the plan',
    ]);
  });

  it('reports schema errors in a log with their path', () => {
    const bad: Any = log();
    bad.startDate = '4 January';
    bad.status = 'paused';
    expect(errorsOf(bad)).toEqual([
      'startDate: has an invalid format',
      'status: expected one of: active, completed, abandoned',
    ]);
  });
});
