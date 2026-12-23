import { describe, expect, it } from 'vitest';
import { calendarItems, monthGrid, monthOf, shiftMonth } from '../../src/domain/calendar';
import { assignPlanIds } from '../../src/domain/ids';
import { createLog } from '../../src/domain/schedule';
import { completedSession } from '../../src/domain/session';
import samplePlan from '../../src/domain/schemas/sample-plan.json';
import type { Plan } from '../../src/domain/types';

describe('calendar', () => {
  it('moves across years and pads a month to whole weeks, Monday first', () => {
    expect(monthOf('2027-01-31')).toBe('2027-01');
    expect(shiftMonth('2027-01', -1)).toBe('2026-12');
    expect(shiftMonth('2026-12', 1)).toBe('2027-01');
    const grid = monthGrid('2027-01');
    expect(grid[0]).toBe('2026-12-28');
    expect(grid.length % 7).toBe(0);
    expect(grid).toContain('2027-01-31');
  });

  it('shows done days, and planned days of active logs only', () => {
    const log = createLog(assignPlanIds(structuredClone(samplePlan) as unknown as Plan), 'A', '2027-01-04');
    log.sessions.push(completedSession(log, log.schedule[0]!.dayId, '2027-01-05'));
    const items = calendarItems([log]);
    expect(items.get('2027-01-05')!.map((i) => i.kind)).toEqual(['completed']);
    expect(items.get('2027-01-04')).toBeUndefined();
    expect(items.get('2027-01-06')!.map((i) => i.kind)).toEqual(['planned']);
    expect(calendarItems([{ ...log, status: 'abandoned' }]).get('2027-01-06')).toBeUndefined();
  });
});
