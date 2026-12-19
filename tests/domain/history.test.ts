import { describe, expect, it } from 'vitest';
import { chartPoints, currentMaxes, exerciseIndex, exerciseResults, personalBestSets, sessionsByLog, setId } from '../../src/domain/history';
import { exerciseKey } from '../../src/domain/names';
import type { EntryResult, Session, SetResult, TrainingLog } from '../../src/domain/types';

const set = (o: Partial<SetResult> = {}): SetResult => ({ type: 'work', done: true, reps: 5, weightKg: 100, ...o });
const entry = (name: string, sets: SetResult[], o: Partial<EntryResult> = {}): EntryResult => ({ exerciseId: name, name, sets, ...o });
const sess = (id: string, date: string, entries: EntryResult[], o: Partial<Session> = {}): Session =>
  ({ id, dayId: id, date, status: 'completed', weekLabel: 'Week 1', dayLabel: id, updatedAt: '', entries, ...o }) as Session;
const log = (id: string, sessions: Session[], weeks: unknown[] = []): TrainingLog =>
  ({ id, name: `Log ${id}`, sessions, plan: { exercises: {}, weeks } }) as unknown as TrainingLog;

describe('exerciseKey', () => {
  it('matches names across plans by trimmed, lower-case text', () => {
    expect(exerciseKey('  Back  SQUAT ')).toBe('back squat');
  });
});

describe('sessionsByLog', () => {
  const a = log('a', [
    sess('d1', '2027-01-04', [entry('Squat', [set(), set({ done: false })])], { startedAt: '2027-01-04T08:00:00Z', finishedAt: '2027-01-04T08:30:00Z' }),
    sess('d2', '2027-01-06', [], { status: 'skipped' }),
    sess('d3', '2027-01-04', [], { status: 'superseded' }),
  ]);
  const b = log('b', [sess('x', '2027-02-01', [entry('Row', [set()])])]);
  const empty = log('c', []);
  it('groups by log, newest first, with sets and duration', () => {
    const groups = sessionsByLog([a, empty, b]);
    expect(groups.map((g) => g.log.id)).toEqual(['b', 'a']);
    const rows = groups[1]!.rows;
    expect(rows.map((r) => r.sessionId)).toEqual(['d2', 'd1', 'd3']);
    const d1 = rows.find((r) => r.sessionId === 'd1')!;
    expect(d1).toMatchObject({ setsDone: 1, setsPlanned: 2, durationSec: 1800, label: 'Week 1 · d1' });
    expect(rows.find((r) => r.sessionId === 'd2')!.status).toBe('skipped');
  });
});

describe('exercise history', () => {
  const l1 = log('1', [
    sess('s1', '2027-01-04', [entry('Back squat', [set({ weightKg: 100 }), set({ weightKg: 110 })])]),
    sess('s2', '2027-01-11', [entry(' back SQUAT', [set({ weightKg: 105 })])]),
    sess('gone', '2027-01-12', [entry('Back squat', [set({ weightKg: 200 })])], { status: 'superseded' }),
    sess('skip', '2027-01-13', [entry('Back squat', [set({ weightKg: 300 })], { skipped: true })]),
  ]);
  const l2 = log('2', [sess('s3', '2027-01-18', [entry('Back Squat', [set({ weightKg: 120, type: 'warmup' }), set({ weightKg: 112.5 })])])]);
  it('matches by normalised name across logs, newest first, ignoring superseded and skipped', () => {
    const rs = exerciseResults([l1, l2], 'back squat');
    expect(rs.map((r) => r.sessionId)).toEqual(['s3', 's2', 's1']);
    expect(rs.map((r) => r.heaviestKg)).toEqual([112.5, 105, 110]);
  });
  it('charts the heaviest set per day, oldest first', () => {
    expect(chartPoints(exerciseResults([l1, l2], 'back squat'))).toEqual([
      { date: '2027-01-04', weightKg: 110 },
      { date: '2027-01-11', weightKg: 105 },
      { date: '2027-01-18', weightKg: 112.5 },
    ]);
  });
  it('indexes exercises with counts and bests', () => {
    expect(exerciseIndex([l1, l2])).toEqual([{ key: 'back squat', name: 'Back Squat', sessions: 3, bestKg: 112.5, lastDate: '2027-01-18' }]);
  });
  it('marks one personal-best set per exercise: the first to reach the heaviest weight', () => {
    const tie = log('t', [sess('t1', '2027-02-01', [entry('Back squat', [set({ weightKg: 112.5 })])])]);
    const pbs = personalBestSets([tie, l1, l2]);
    expect(pbs).toEqual(new Set([setId('s3', 0, 1)]));
  });
  it('counts a made attempt but not a missed one or a warm-up', () => {
    const l = log('a', [sess('a1', '2027-01-01', [entry('Snatch', [set({ type: 'attempt', outcome: 'missed', weightKg: 90 }), set({ type: 'attempt', outcome: 'made', weightKg: 85 }), set({ type: 'warmup', weightKg: 95 })])])]);
    expect(personalBestSets([l])).toEqual(new Set([setId('a1', 0, 1)]));
  });
});

describe('currentMaxes', () => {
  const weeks = [{ kind: 'normal', days: [{ id: 'n' }] }, { kind: 'test', days: [{ id: 't' }] }];
  const l = log('m', [
    { ...sess('n', '2027-01-04', [entry('Squat', [set({ type: 'attempt', outcome: 'made', weightKg: 200 })])]), dayId: 'n' },
    { ...sess('t', '2027-01-18', [entry('Squat', [set({ type: 'attempt', outcome: 'made', weightKg: 140 }), set({ type: 'attempt', outcome: 'made', weightKg: 150 }), set({ type: 'attempt', outcome: 'missed', weightKg: 160 })])]), dayId: 't' },
  ], weeks);
  it('lists the heaviest made attempt per lift in test weeks only', () => {
    expect(currentMaxes(l)).toEqual([{ name: 'Squat', weightKg: 150 }]);
  });
});
