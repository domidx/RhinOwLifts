import { describe, expect, it } from 'vitest';
import { backupDue } from '../../src/domain/backupReminder';
import { loadExercises, logLoad, planLoad } from '../../src/domain/load';
import { completedSession, skipSession } from '../../src/domain/session';
import { createLog } from '../../src/domain/schedule';
import type { Plan, TrainingLog } from '../../src/domain/types';

const plan: Plan = {
  schemaVersion: 1,
  type: 'training-plan',
  id: 'p',
  name: 'P',
  updatedAt: '2027-01-01T00:00:00Z',
  exercises: { sq: { name: 'Squat' }, row: { name: 'Row', perSide: true } },
  weeks: [1, 2].map((w) => ({
    id: `w${w}`,
    label: `Week ${w}`,
    ...(w === 2 ? { kind: 'deload' as const } : {}),
    days: [
      {
        id: `d${w}a`,
        label: 'A',
        exercises: [
          {
            id: `e${w}a`,
            exercise: 'sq',
            sets: [
              { type: 'warmup' as const, reps: 5, weightKg: 40 },
              { count: { min: 2, max: 3 }, reps: 5, weightKg: 100 / w },
            ],
          },
        ],
      },
      { id: `d${w}b`, label: 'B', exercises: [{ id: `e${w}b`, exercise: 'row', sets: [{ reps: { min: 8, max: 10 }, weightKg: 20 }] }] },
    ],
  })),
};

describe('weekly load', () => {
  it('adds up required work sets, doubling one-sided volume', () => {
    const [w1, w2] = planLoad(plan);
    expect(w1!.planned).toMatchObject({ sets: 3, reps: 20, volumeKg: 1000 + 400 });
    expect(w1!.planned.avgKg).toBeCloseTo((1000 + 200) / 20);
    expect(w2!).toMatchObject({ kind: 'deload', planned: { volumeKg: 500 + 400 } });
  });
  it('narrows to one exercise', () => {
    expect(loadExercises(plan)).toEqual([{ key: 'squat', name: 'Squat' }, { key: 'row', name: 'Row' }]);
    expect(planLoad(plan, 'squat')[0]!.planned).toMatchObject({ sets: 2, volumeKg: 1000, avgKg: 100 });
  });
  it('shows what was done only for weeks with something behind them', () => {
    const log: TrainingLog = createLog(plan, 'L', '2027-01-04');
    expect(logLoad(log).map((w) => w.done)).toEqual([undefined, undefined]);
    log.sessions.push(completedSession(log, 'd1a', '2027-01-04'));
    expect(logLoad(log)[0]).toMatchObject({ complete: false, done: { sets: 2, volumeKg: 1000 } });
    log.sessions.push(skipSession(log, 'd2a', '2027-01-11', undefined), skipSession(log, 'd2b', '2027-01-12', undefined));
    expect(logLoad(log)[1]).toMatchObject({ complete: true, done: { sets: 0, volumeKg: 0 } });
  });
});

describe('backup reminder', () => {
  const log = (...finished: string[]) => [{ sessions: finished.map((finishedAt) => ({ status: 'completed', finishedAt })) }] as TrainingLog[];
  const now = '2027-02-01T12:00:00Z';
  it('waits two weeks from the first workout, then from the last backup', () => {
    expect(backupDue([], {}, now)).toBe(false);
    expect(backupDue(log('2027-01-25T10:00:00Z'), {}, now)).toBe(false);
    expect(backupDue(log('2027-01-10T10:00:00Z'), {}, now)).toBe(true);
    expect(backupDue(log('2027-01-10T10:00:00Z', '2027-01-30T10:00:00Z'), { lastBackupAt: '2027-01-25T00:00:00Z' }, now)).toBe(false);
    expect(backupDue(log('2027-01-20T10:00:00Z'), { lastBackupAt: '2027-01-11T00:00:00Z' }, now)).toBe(true);
  });
  it('stays quiet with nothing new or while snoozed', () => {
    expect(backupDue(log('2027-01-01T10:00:00Z'), { lastBackupAt: '2027-01-02T00:00:00Z' }, now)).toBe(false);
    expect(backupDue(log('2027-01-01T10:00:00Z'), { snoozedUntil: '2027-02-03T00:00:00Z' }, now)).toBe(false);
  });
});
