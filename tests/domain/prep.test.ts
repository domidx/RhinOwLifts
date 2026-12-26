import { describe, expect, it } from 'vitest';
import { applyPrep, prepareDay, rowKey } from '../../src/domain/prep';
import { createLog } from '../../src/domain/schedule';
import { startSession } from '../../src/domain/session';
import type { Plan, Session, TrainingDay, TrainingLog } from '../../src/domain/types';

const day = (id: string, label: string): TrainingDay => ({
  id,
  label,
  exercises: [
    { id: `${id}-sq`, exercise: 'sq', sets: [{ count: 2, reps: 3, weightKg: 100 }] },
    {
      id: `${id}-row`,
      exercise: 'row',
      sets: [{ count: { min: 3, max: 5 }, reps: { min: 8, max: 12 }, weightKg: { min: 40, max: 60 } }],
    },
  ],
});
const plan: Plan = {
  schemaVersion: 1,
  type: 'training-plan',
  id: 'p',
  name: 'P',
  updatedAt: '2027-01-01T00:00:00Z',
  exercises: { sq: { name: 'Squat' }, row: { name: 'Row' } },
  weeks: [1, 2].map((w) => ({
    id: `w${w}`,
    label: `Week ${w}`,
    days: [day(`mon${w}`, 'Monday'), day(`wed${w}`, 'Wednesday')],
  })),
};

/** Starts a day and records `count` row sets as done with these numbers. */
function trained(log: TrainingLog, dayId: string, date: string, count: number, reps: number, weightKg: number): Session {
  const s = startSession(log, dayId, date);
  s.status = 'completed';
  s.entries[1]!.sets = s.entries[1]!.sets.map((set, i) =>
    i < count ? { ...set, done: true, reps: i === 0 ? reps : reps - 1, weightKg: i === 0 ? weightKg : weightKg + 5 } : set,
  );
  return s;
}
const target = (log: TrainingLog) => log.plan.weeks[1]!.days[0] as TrainingDay;

describe('numbers a day starts with', () => {
  it('takes fixed prescriptions as they are and the usual defaults with no history', () => {
    const log = createLog(plan, 'L', '2027-01-04');
    const [squat, row] = prepareDay([log], log, target(log), new Map());
    expect(squat!.rows[0]!.values).toEqual({ sets: 2, reps: 3, weightKg: 100 });
    expect(row!.rows[0]!.values).toEqual({ sets: 3, reps: 12, weightKg: 40 });
    expect(row!.last).toBeUndefined();
  });

  it('fills ranges from the first set of the last session of the same day, not the latest session', () => {
    const log = createLog(plan, 'L', '2027-01-04');
    log.sessions.push(trained(log, 'mon1', '2027-01-04', 4, 10, 50), trained(log, 'wed1', '2027-01-06', 5, 8, 55));
    const [squat, row] = prepareDay([log], log, target(log), new Map());
    expect(row!.rows[0]!.values).toEqual({ sets: 4, reps: 10, weightKg: 50 });
    expect(row!.last).toMatchObject({ dayLabel: 'Monday', date: '2027-01-04' });
    expect(squat!.rows[0]!.values).toEqual({ sets: 2, reps: 3, weightKg: 100 });
  });

  it('puts the chosen numbers on the workout and keeps the prescription beside them', () => {
    const log = createLog(plan, 'L', '2027-01-04');
    const d = target(log);
    const draft = { [rowKey('mon2-sq', 0)]: { sets: 3, weightKg: 105 }, [rowKey('mon2-row', 0)]: { reps: 9 } };
    const session = applyPrep(startSession(log, d.id, '2027-01-11'), prepareDay([log], log, d, new Map(), draft));
    const [squat, row] = session.entries;
    expect(squat!.sets.map((s) => [s.reps, s.weightKg, s.extra ?? false])).toEqual([[3, 105, false], [3, 105, false], [3, 105, true]]);
    expect(squat!.sets[0]!.planned?.weightKg).toBe(100);
    expect(row!.sets).toHaveLength(5);
    expect(row!.sets.map((s) => s.optional ?? false)).toEqual([false, false, false, true, true]);
    expect(row!.sets.every((s) => s.reps === 9 && s.weightKg === 40 && !s.done)).toBe(true);
  });
});
