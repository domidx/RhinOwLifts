import { describe, expect, it } from 'vitest';
import * as r from '../../src/domain/runner';
import type { EntryResult, Session, SetResult } from '../../src/domain/types';

const clock = (sec: number): r.Clock => ({ nowMs: Date.UTC(2027, 0, 4, 8, 0, sec), nowIso: new Date(Date.UTC(2027, 0, 4, 8, 0, sec)).toISOString() });
const settings = { defaultRestSec: 90, restTimerForWarmups: true };
const work = (extra: Partial<SetResult> = {}): SetResult => ({
  type: 'work',
  planned: { reps: 5, weightKg: 60, restSec: { min: 60, max: 120 } },
  done: false,
  ...extra,
});
const entry = (name: string, sets: SetResult[]): EntryResult => ({ exerciseId: name, name, sets });
const session = (entries: EntryResult[]): Session =>
  ({
    id: 's', dayId: 'd', date: '2027-01-04', status: 'in-progress', startedAt: clock(0).nowIso, updatedAt: clock(0).nowIso,
    runner: { entryIndex: 0, setIndex: 0 }, entries,
  }) as Session;

const press = (s: Session, sec: number, extra: Partial<r.CompleteOptions> = {}) => r.completeSet(s, { clock: clock(sec), settings, ...extra });

describe('completeSet', () => {
  it('records planned values, starts the rest from the set and moves on', () => {
    const s = press(session([entry('A', [work(), work()])]), 10);
    const first = s.entries[0]!.sets[0]!;
    expect(first).toMatchObject({ done: true, reps: 5, weightKg: 60 });
    expect(first.completedAt).toBe(clock(10).nowIso);
    expect(s.runner).toMatchObject({ entryIndex: 0, setIndex: 1, restStartedAt: clock(10).nowMs, restMinSec: 60, restMaxSec: 120 });
  });
  it('restarts the countdown on every press and records the interval', () => {
    let s = press(session([entry('A', [work(), work(), work()])]), 10);
    s = press(s, 130);
    expect(s.entries[0]!.sets[1]!.intervalSec).toBe(120);
    expect(s.runner?.restStartedAt).toBe(clock(130).nowMs);
  });
  it('uses the plan max reps and min weight for ranges', () => {
    const s = press(session([entry('A', [work({ planned: { reps: { min: 3, max: 4 }, weightKg: { min: 85, max: 90 } } })])]), 1);
    expect(s.entries[0]!.sets[0]).toMatchObject({ reps: 4, weightKg: 85 });
  });
  it('falls back to the last weight when the plan gives none', () => {
    const e = entry('Row', [work({ planned: { reps: 8 } })]);
    const s = press(session([e]), 1, { last: new Map([['row', 20]]) });
    expect(s.entries[0]!.sets[0]!.weightKg).toBe(20);
  });
  it('uses the setting when no rest is planned', () => {
    const s = press(session([entry('A', [work({ planned: { reps: 5 } }), work()])]), 1);
    expect(s.runner).toMatchObject({ restMinSec: 90, restMaxSec: 90 });
  });
  it('starts no countdown after the last set, and says so beforehand', () => {
    const s = session([entry('A', [work()])]);
    expect(r.isLastSet(s)).toBe(true);
    const done = press(s, 5);
    expect(done.runner?.restStartedAt).toBeUndefined();
    expect(r.anyPending(done)).toBe(false);
  });
  it('can leave warm-ups without a countdown', () => {
    const s = session([entry('A', [work({ type: 'warmup' }), work()])]);
    expect(press(s, 1, { settings: { ...settings, restTimerForWarmups: false } }).runner?.restStartedAt).toBeUndefined();
    expect(press(s, 1).runner?.restStartedAt).toBeDefined();
  });
  it('records attempt outcomes', () => {
    const s = press(session([entry('A', [work({ type: 'attempt' }), work()])]), 1, { outcome: 'missed' });
    expect(s.entries[0]!.sets[0]!.outcome).toBe('missed');
  });
  it('wraps to earlier exercises that still have pending sets', () => {
    let s = session([entry('A', [work(), work()]), entry('B', [work()])]);
    s = r.jumpToEntry(s, 1);
    s = press(s, 1);
    expect(s.runner).toMatchObject({ entryIndex: 0, setIndex: 0 });
  });
});

describe('editing', () => {
  it('applies a weight to remaining sets of the same prescription only', () => {
    const s = session([entry('A', [work(), work(), work({ type: 'warmup' }), work()])]);
    const e = r.editSet(s, { entryIndex: 0, setIndex: 0 }, { weightKg: 65 }, true, clock(1));
    expect(e.entries[0]!.sets.map((x) => x.weightKg)).toEqual([65, 65, undefined, 65]);
    const only = r.editSet(s, { entryIndex: 0, setIndex: 0 }, { weightKg: 65 }, false, clock(1));
    expect(only.entries[0]!.sets.map((x) => x.weightKg)).toEqual([65, undefined, undefined, undefined]);
  });
  it('skips only optional sets and skips whole exercises', () => {
    let s = session([entry('A', [work(), work({ optional: true })]), entry('B', [work()])]);
    expect(r.skipSet(s, { entryIndex: 0, setIndex: 0 }, clock(1))).toBe(s);
    s = r.skipSet(s, { entryIndex: 0, setIndex: 1 }, clock(1));
    expect(s.entries[0]!.sets[1]!.skipped).toBe(true);
    s = r.skipEntry(s, 0, clock(1));
    expect(s.runner).toMatchObject({ entryIndex: 1 });
    s = r.unskipEntry(s, 0, clock(2));
    expect(s.entries[0]!.skipped).toBeUndefined();
  });
  it('adds and removes extra sets, and keeps done sets', () => {
    let s = session([entry('A', [work()])]);
    s = r.addSet(s, 0, clock(1));
    expect(s.entries[0]!.sets[1]).toMatchObject({ extra: true, done: false, planned: { reps: 5 } });
    s = r.removeSet(s, { entryIndex: 0, setIndex: 1 }, clock(1));
    expect(s.entries[0]!.sets).toHaveLength(1);
    s = press(s, 1);
    expect(r.removeSet(s, { entryIndex: 0, setIndex: 0 }, clock(2))).toBe(s);
  });
  it('corrects a set by hand without touching the countdown', () => {
    let s = press(session([entry('A', [work(), work(), work()])]), 10);
    const rest = s.runner?.restStartedAt;
    s = r.toggleDone(s, { entryIndex: 0, setIndex: 2 }, clock(50));
    expect(s.entries[0]!.sets[2]!.done).toBe(true);
    expect(s.runner?.restStartedAt).toBe(rest);
    s = r.toggleDone(s, { entryIndex: 0, setIndex: 0 }, clock(60));
    expect(s.entries[0]!.sets[0]).toMatchObject({ done: false });
    expect(s.entries[0]!.sets[0]!.completedAt).toBeUndefined();
  });
});

describe('finishSession', () => {
  it('completes, drops the runner state and keeps the note', () => {
    const s = r.finishSession(session([entry('A', [work()])]), clock(99), { note: ' felt good ', sessionRpe: 8 });
    expect(s).toMatchObject({ status: 'completed', note: 'felt good', sessionRpe: 8, finishedAt: clock(99).nowIso });
    expect(s.runner).toBeUndefined();
  });
});
