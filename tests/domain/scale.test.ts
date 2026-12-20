import { describe, expect, it } from 'vitest';
import { parseFile } from '../../src/domain/importFile';
import { chartPoints, exerciseIndex, exerciseResults, personalBestSets, sessionsByLog } from '../../src/domain/history';
import { buildSchedule } from '../../src/domain/schedule';
import { exerciseKey } from '../../src/domain/names';
import type { Plan, Session, TrainingLog } from '../../src/domain/types';

// Spec section 12, Scale: 52 weeks of 7 days with 10 exercises a day, and five years of sessions.
const exercises = Object.fromEntries(
  Array.from({ length: 10 }, (_, i) => [`ex${i}`, { name: `Exercise ${i}` }]),
);
const day = (_w: number, d: number) => ({
  label: `Day ${d + 1}`,
  exercises: Array.from({ length: 10 }, (_, e) => ({
    exercise: `ex${e}`,
    sets: [
      { type: 'warmup', count: 2, reps: 5, weightKg: 40 },
      { type: 'work', count: 4, reps: 5, weightKg: 100 },
    ],
  })),
});
const bigPlan = {
  schemaVersion: 1,
  type: 'training-plan',
  id: 'big',
  name: 'Big',
  weekLengthDays: 7,
  exercises,
  weeks: Array.from({ length: 52 }, (_, w) => ({ label: `Week ${w + 1}`, days: Array.from({ length: 7 }, (_, d) => day(w, d)) })),
  updatedAt: '2027-01-01T00:00:00.000Z',
};

describe('scale', () => {
  it('validates and schedules a 52-week plan quickly', () => {
    const t0 = performance.now();
    const parsed = parseFile(JSON.stringify(bigPlan));
    expect(parsed.ok).toBe(true);
    const schedule = buildSchedule((parsed as { value: Plan }).value, '2027-01-04');
    expect(schedule).toHaveLength(52 * 7);
    expect(performance.now() - t0).toBeLessThan(2000);
  });

  it('summarises five years of sessions quickly', () => {
    const sessions: Session[] = Array.from({ length: 5 * 52 * 4 }, (_, i) => {
      const date = new Date(Date.UTC(2027, 0, 4 + i * 2)).toISOString().slice(0, 10);
      return {
        id: `s${i}`,
        dayId: `d${i % 7}`,
        date,
        status: 'completed',
        startedAt: `${date}T10:00:00.000Z`,
        finishedAt: `${date}T11:00:00.000Z`,
        updatedAt: `${date}T11:00:00.000Z`,
        entries: Array.from({ length: 6 }, (_, e) => ({
          exerciseId: `ex${e}`,
          name: `Exercise ${e}`,
          sets: Array.from({ length: 5 }, () => ({ type: 'work' as const, reps: 5, weightKg: 60 + (i % 50), done: true, outcome: 'made' as const })),
        })),
      } as Session;
    });
    const log = { schemaVersion: 1, type: 'training-log', id: 'L', name: 'L', planId: 'p', startDate: '2027-01-04', status: 'active', updatedAt: '2027-01-01T00:00:00.000Z', plan: bigPlan, schedule: [], sessions } as unknown as TrainingLog;
    const t0 = performance.now();
    expect(sessionsByLog([log])[0]!.rows.length).toBeGreaterThan(1000);
    const results = exerciseResults([log], exerciseKey('Exercise 1'));
    expect(chartPoints(results).length).toBeGreaterThan(500);
    expect(exerciseIndex([log]).length).toBe(6);
    expect(personalBestSets([log]).size).toBe(6);
    expect(performance.now() - t0).toBeLessThan(2000);
  });
});
