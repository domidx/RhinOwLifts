import { describe, expect, it } from 'vitest';
import { parseFile } from '../../src/domain/importFile';
import { refreshFromPlan } from '../../src/domain/refresh';
import { createLog } from '../../src/domain/schedule';
import { startSession } from '../../src/domain/session';
import type { Plan } from '../../src/domain/types';
import samplePlan from '../../src/domain/schemas/sample-plan.json';

const plan = (parseFile(JSON.stringify(samplePlan)) as { value: Plan }).value;

describe('refreshFromPlan (LOG-7)', () => {
  it('replaces days without a session and keeps started days', () => {
    let log = createLog(plan, 'Log', '2027-01-04');
    const first = log.schedule[0]!.dayId;
    log = { ...log, sessions: [startSession(log, first, '2027-01-04')] };
    const edited = structuredClone(plan);
    for (const w of edited.weeks) for (const d of w.days) if (d.rest !== true) d.label = `${d.label} edited`;
    const r = refreshFromPlan(log, edited);
    const labels = r.log.plan.weeks.flatMap((w) => w.days).filter((d) => d.rest !== true).map((d) => d.label);
    expect(r.changed).toBe(labels.length - 1);
    expect(labels.filter((l) => l.endsWith('edited'))).toHaveLength(labels.length - 1);
    const firstDay = r.log.plan.weeks.flatMap((w) => w.days).find((d) => d.id === first);
    expect(firstDay && 'label' in firstDay && firstDay.label?.endsWith('edited')).toBe(false);
  });

  it('reports no change when the plan is the same', () => {
    const log = createLog(plan, 'Log', '2027-01-04');
    const r = refreshFromPlan(log, plan);
    expect(r.changed).toBe(0);
    expect(r.log).toBe(log);
  });
});
