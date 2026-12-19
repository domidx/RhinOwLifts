import { describe, expect, it } from 'vitest';
import { lastWeights, personalBests, totals } from '../../src/domain/summary';
import type { EntryResult, Plan, Session, SetResult, TrainingLog } from '../../src/domain/types';

const set = (o: Partial<SetResult> = {}): SetResult => ({ type: 'work', done: true, reps: 5, weightKg: 100, ...o });
const sess = (id: string, entries: EntryResult[], o: Partial<Session> = {}): Session =>
  ({ id, dayId: id, date: '2027-01-04', status: 'completed', updatedAt: '', entries, ...o }) as Session;
const e = (name: string, sets: SetResult[], o: Partial<EntryResult> = {}): EntryResult => ({ exerciseId: name, name, sets, ...o });
const log = (...sessions: Session[]) => ({ sessions }) as TrainingLog;
const plan = { exercises: { Row: { name: 'Row', perSide: true }, Snatch: { name: 'Snatch', parts: ['a', 'b'] } } } as unknown as Plan;

describe('totals', () => {
  it('counts volume over work sets, never warm-ups or missed attempts', () => {
    const s = sess('a', [
      e('Squat', [set({ type: 'warmup', weightKg: 40 }), set(), set({ type: 'attempt', outcome: 'missed', weightKg: 150 }), set({ type: 'attempt', outcome: 'made', weightKg: 120, reps: 1 })]),
    ]);
    expect(totals(s).volumeKg).toBe(500 + 120);
  });
  it('doubles per-side exercises and sums complex parts', () => {
    expect(totals(sess('a', [e('Row', [set({ weightKg: 20, reps: 8 })])]), plan).volumeKg).toBe(320);
    expect(totals(sess('a', [e('Snatch', [set({ weightKg: 60, reps: [1, 2] })])]), plan).volumeKg).toBe(180);
  });
  it('plans only what was expected: no skipped exercises, optional or extra sets unless done', () => {
    const s = sess('a', [
      e('A', [set(), set({ done: false }), set({ done: false, optional: true }), set({ done: false, extra: true })]),
      e('B', [set({ done: false })], { skipped: true }),
    ]);
    expect(totals(s)).toMatchObject({ setsDone: 1, setsPlanned: 2 });
  });
  it('measures the duration', () => {
    const s = sess('a', [], { startedAt: '2027-01-04T08:00:00.000Z', finishedAt: '2027-01-04T08:45:30.000Z' });
    expect(totals(s).durationSec).toBe(2730);
  });
});

describe('personal bests and last weights', () => {
  const old = sess('old', [e('Squat', [set({ weightKg: 100 })])], { finishedAt: '2026-12-01T10:00:00Z' });
  const superseded = sess('sup', [e('Squat', [set({ weightKg: 200 })])], { status: 'superseded' });
  it('flags only a beaten earlier best, ignoring superseded sessions', () => {
    const now = sess('now', [e('Squat', [set({ weightKg: 105 })]), e('Press', [set({ weightKg: 50 })])]);
    expect(personalBests(now, [log(old, superseded)])).toEqual([{ name: 'Squat', weightKg: 105 }]);
    expect(personalBests(sess('now', [e('Squat', [set({ weightKg: 100 })])]), [log(old)])).toEqual([]);
  });
  it('remembers the last weight per exercise from completed sessions', () => {
    const newer = sess('new', [e('Squat', [set({ weightKg: 90 }), set({ type: 'warmup', weightKg: 20 })])], { finishedAt: '2026-12-10T10:00:00Z' });
    expect(lastWeights([log(newer, old, superseded)]).get('squat')).toBe(90);
  });
});
