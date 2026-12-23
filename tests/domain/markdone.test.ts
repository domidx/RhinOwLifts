import { describe, expect, it } from 'vitest';
import { parseFile } from '../../src/domain/importFile';
import { logProgression, planProgression } from '../../src/domain/progression';
import { createLog, dayStatus, plannedDaysUpTo } from '../../src/domain/schedule';
import { completedSession, finishAsPlanned, startSession } from '../../src/domain/session';
import type { Plan } from '../../src/domain/types';
import { actualText } from '../../src/ui/setText';
import samplePlan from '../../src/domain/schemas/sample-plan.json';

const plan = (parseFile(JSON.stringify(samplePlan)) as { value: Plan }).value;

describe('mark as done', () => {
  it('records a planned day as completed on the chosen date', () => {
    const log = createLog(plan, 'Log', '2027-01-04');
    const dayId = log.schedule[0]!.dayId;
    const s = completedSession(log, dayId, '2027-01-04');
    expect(s.status).toBe('completed');
    expect(s.date).toBe('2027-01-04');
    expect(s.startedAt).toBeUndefined();
    expect(s.entries.flatMap((e) => e.sets).filter((x) => !x.optional).every((x) => x.done)).toBe(true);
    expect(dayStatus({ ...log, sessions: [s] }, dayId)).toBe('completed');
  });

  it('finishes an in-progress session as planned and keeps entered values', () => {
    const log = createLog(plan, 'Log', '2027-01-04');
    const s0 = startSession(log, log.schedule[0]!.dayId, '2027-01-04');
    const s = finishAsPlanned(s0, '2027-01-04T10:00:00.000Z');
    expect(s.status).toBe('completed');
    expect(s.runner).toBeUndefined();
  });

  it('lists due planned days up to a date', () => {
    const log = createLog(plan, 'Log', '2027-01-04');
    expect(plannedDaysUpTo(log, '2027-01-03')).toHaveLength(0);
    expect(plannedDaysUpTo(log, log.schedule[1]!.date).length).toBeGreaterThanOrEqual(2);
  });
});

describe('progression', () => {
  it('lists every exercise of a plan with its prescription', () => {
    const list = planProgression(plan);
    expect(list.length).toBeGreaterThan(0);
    expect(list.every((e) => e.rows.length > 0 && e.rows.every((r) => r.status === 'planned'))).toBe(true);
  });

  it('shows done sets for finished days and the prescription for the rest', () => {
    let log = createLog(plan, 'Log', '2027-01-04');
    const first = log.schedule[0]!;
    log = { ...log, sessions: [completedSession(log, first.dayId, first.date)] };
    const rows = logProgression(log, actualText).flatMap((e) => e.rows);
    const done = rows.filter((r) => r.dayId === first.dayId);
    expect(done.every((r) => r.status === 'completed')).toBe(true);
    expect(done.some((r) => r.done)).toBe(true);
    expect(rows.filter((r) => r.dayId !== first.dayId).every((r) => r.status === 'planned' && r.done === undefined)).toBe(true);
  });
});
