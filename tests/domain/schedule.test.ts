import { describe, expect, it } from 'vitest';
import * as d from '../../src/domain/dates';
import { parseFile } from '../../src/domain/importFile';
import { validateLog } from '../../src/domain/generated/validators';
import sample from '../../src/domain/schemas/sample-plan.json';
import * as s from '../../src/domain/schedule';
import { skipSession, startSession } from '../../src/domain/session';
import { checkLog } from '../../src/domain/semantic';
import type { Plan } from '../../src/domain/types';

let n = 0;
const make = () => `id-${++n}`;
const plan = (): Plan => {
  const r = parseFile(JSON.stringify(sample), make);
  if (!r.ok || r.type !== 'training-plan') throw new Error('sample');
  return r.value;
};
const dates = (p: Plan, start: string) => s.buildSchedule(p, start).map((i) => i.date);
const NOW = '2027-01-04T08:00:00.000Z';

describe('dates', () => {
  it('does calendar arithmetic across months, leap years and daylight saving', () => {
    expect(d.addDays('2027-01-30', 3)).toBe('2027-02-02');
    expect(d.addDays('2028-02-28', 1)).toBe('2028-02-29');
    expect(d.addDays('2027-03-28', 1)).toBe('2027-03-29');
    expect(d.addDays('2027-01-04', -5)).toBe('2026-12-30');
    expect(d.diffDays('2027-01-07', '2027-01-05')).toBe(2);
    expect(d.diffDays('2027-01-05', '2027-01-07')).toBe(-2);
  });
  it('formats with the weekday', () => {
    expect(d.formatDate('2027-01-05')).toBe('Tue 5 Jan');
    expect(d.formatDateYear('2027-01-05')).toBe('Tue 5 Jan 2027');
    expect(d.weekdayLong('2027-01-04')).toBe('Monday');
  });
  it('validates and reads local dates', () => {
    expect(d.isDateString('2027-02-29')).toBe(false);
    expect(d.isDateString('2027-1-1')).toBe(false);
    expect(d.isDateString('2027-02-28')).toBe(true);
    expect(d.todayLocal(new Date(2027, 0, 4, 23, 59))).toBe('2027-01-04');
  });
});

describe('buildSchedule (section 5 table)', () => {
  it.each([
    ['2027-01-04', ['04', '06', '08', '11', '13', '15', '18'], 'Mon Wed Fri Mon Wed Fri Mon'],
    ['2027-01-05', ['05', '07', '09', '12', '14', '16', '19'], 'Tue Thu Sat Tue Thu Sat Tue'],
    ['2027-01-06', ['06', '08', '10', '13', '15', '17', '20'], 'Wed Fri Sun Wed Fri Sun Wed'],
  ])('start %s', (start, days, weekdays) => {
    const result = dates(plan(), start);
    expect(result).toEqual(days.map((x) => `2027-01-${x}`));
    expect(result.map(d.weekdayShort).join(' ')).toBe(weekdays);
  });

  it('lets weekdays drift when the week is 8 days', () => {
    const p = { ...plan(), weekLengthDays: 8 };
    expect(dates(p, '2027-01-04').map(d.weekdayShort).join(' ')).toBe('Mon Wed Fri Tue Thu Sat Wed');
  });

  it('gives rest weeks no dates and counts later weeks from the plan layout', () => {
    const p = plan();
    p.weeks[1] = { ...p.weeks[1]!, days: [] };
    expect(dates(p, '2027-01-04')).toEqual(['2027-01-04', '2027-01-06', '2027-01-08', '2027-01-18']);
  });
});

describe('training log', () => {
  const make2 = () => `log-${++n}`;
  const log = () => s.createLog(plan(), 'Morning strength', '2027-01-04', make2, NOW);

  it('is a valid log holding an independent copy of the plan', () => {
    const l = log();
    expect(validateLog(l)).toBe(true);
    expect(checkLog(l)).toEqual([]);
    expect(l).toMatchObject({ name: 'Morning strength', status: 'active', planName: 'Sample 3-day strength plan' });
    expect(l.schedule).toHaveLength(7);
    const source = plan();
    source.name = 'Changed';
    expect(l.plan.name).toBe('Sample 3-day strength plan');
    const copy = structuredClone(source);
    expect(l.plan).not.toBe(copy);
  });

  it('builds sessions from the day, with optional extras for a range', () => {
    const l = log();
    const day1 = l.schedule[0]!.dayId;
    const session = startSession(l, day1, '2027-01-04', make2, NOW);
    expect(session).toMatchObject({ status: 'in-progress', weekLabel: 'Week 1', dayLabel: 'Day 1', runner: { entryIndex: 0, setIndex: 0 } });
    const squat = session.entries.find((e) => e.name === 'Back squat')!;
    expect(squat.sets.length).toBeGreaterThan(0);
    expect(squat.sets[0]).toMatchObject({ type: 'work', done: false, planned: { reps: 5, weightKg: 102.5 } });

    const front = l.schedule
      .flatMap((i) => startSession(l, i.dayId, i.date, make2, NOW).entries)
      .find((e) => e.name === 'Front squat')!;
    expect(front.sets.map((x) => x.optional === true)).toEqual([false, false, false, true]);
    expect(validateLog({ ...l, sessions: [session] })).toBe(true);
    expect(() => startSession(l, 'nope', '2027-01-04')).toThrow();
  });

  it('shifts only days without a session, keeping the rest-day pattern', () => {
    let l = log();
    l = { ...l, sessions: [skipSession(l, l.schedule[0]!.dayId, '2027-01-04', 'ill', make2, NOW)] };
    const shifted = s.shiftRemaining(l, 2);
    expect(shifted.schedule.map((i) => i.date)).toEqual(['2027-01-04', '2027-01-08', '2027-01-10', '2027-01-13', '2027-01-15', '2027-01-17', '2027-01-20']);
    expect(s.shiftRemaining(l, -1).schedule[1]!.date).toBe('2027-01-05');
    expect(s.shiftRemaining(l, 0)).toBe(l);
  });

  it('reports day status, progress and completed weeks', () => {
    let l = log();
    const [a, b, c] = l.schedule.map((i) => i.dayId) as [string, string, string];
    expect(s.dayStatus(l, a)).toBe('planned');
    const done = { ...startSession(l, a, '2027-01-04', make2, NOW), status: 'completed' as const };
    const skipped = skipSession(l, b, '2027-01-06', undefined, make2, NOW);
    const redo = { ...startSession(l, c, '2027-01-08', make2, NOW), status: 'superseded' as const };
    l = { ...l, sessions: [done, skipped, redo] };
    expect(s.dayStatus(l, a)).toBe('completed');
    expect(s.dayStatus(l, b)).toBe('skipped');
    expect(s.dayStatus(l, c)).toBe('planned');
    expect(s.progress(l)).toEqual({ done: 2, total: 7 });
    expect(s.weekComplete(l, l.plan.weeks[0]!)).toBe(false);
    l = { ...l, sessions: [...l.sessions, { ...done, id: 'x', dayId: c, status: 'completed' }] };
    expect(s.weekComplete(l, l.plan.weeks[0]!)).toBe(true);
    expect(s.findDay(l, a)?.day.label).toBe('Day 1');
    expect(s.findDay(l, 'none')).toBeUndefined();
  });

  it('decides what Today shows', () => {
    const l = log(); // Mon 4 Jan start: 4, 6, 8 ...
    expect(s.nextState(l, '2027-01-04')).toMatchObject({ kind: 'due', timing: 'today' });
    expect(s.nextState(l, '2027-01-05')).toMatchObject({ kind: 'due', timing: 'overdue', daysLate: 1 });
    expect(s.nextState(l, '2027-01-01')).toMatchObject({ kind: 'due', timing: 'upcoming' });
    const after = { ...l, sessions: [skipSession(l, l.schedule[0]!.dayId, '2027-01-04', undefined, make2, NOW)] };
    expect(s.nextState(after, '2027-01-05')).toMatchObject({ kind: 'rest', item: { date: '2027-01-06' } });
    const all = { ...l, sessions: l.schedule.map((i) => skipSession(l, i.dayId, i.date, undefined, make2, NOW)) };
    expect(s.nextState(all, '2027-01-05')).toEqual({ kind: 'done' });
    expect(s.nextDate({ kind: 'done' })).toBe('9999-12-31');
    expect(s.nextDate(s.nextState(l, '2027-01-04'))).toBe('2027-01-04');
  });
});
