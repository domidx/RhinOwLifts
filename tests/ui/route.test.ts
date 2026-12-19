import { describe, expect, it } from 'vitest';
import { editHref, parseRoute, planHref } from '../../src/ui/route';

describe('routes', () => {
  it.each([
    ['', { name: 'today' }],
    ['nonsense', { name: 'today' }],
    ['plans', { name: 'plans' }],
    ['plans/p1', { name: 'plan', planId: 'p1' }],
    ['plans/p1/schedule', { name: 'schedule', planId: 'p1' }],
    ['history/logs/l1', { name: 'log', logId: 'l1' }],
    ['history/logs/l1/days/d1', { name: 'logDay', logId: 'l1', dayId: 'd1' }],
    ['history/logs', { name: 'history' }],
    ['history/sessions/s1', { name: 'sessionDetail', sessionId: 's1' }],
    ['history/exercise/back%20squat', { name: 'exercise', key: 'back squat' }],
    ['history/exercise', { name: 'history' }],
    ['session/s1', { name: 'session', sessionId: 's1' }],
    ['session/s1/summary', { name: 'summary', sessionId: 's1' }],
    ['session', { name: 'today' }],
    ['plans/p1/edit', { name: 'edit', planId: 'p1', edit: { view: 'overview' } }],
    ['plans/p1/edit/library', { name: 'edit', planId: 'p1', edit: { view: 'library' } }],
    ['plans/p1/edit/w/w1', { name: 'edit', planId: 'p1', edit: { view: 'week', weekId: 'w1' } }],
    ['plans/p1/edit/w/w1/d/d1', { name: 'edit', planId: 'p1', edit: { view: 'day', weekId: 'w1', dayId: 'd1' } }],
    ['plans/p1/edit/w/w1/d/d1/e/e1', { name: 'edit', planId: 'p1', edit: { view: 'entry', weekId: 'w1', dayId: 'd1', entryId: 'e1' } }],
    ['plans/p1/edit/w', { name: 'edit', planId: 'p1', edit: { view: 'overview' } }],
    ['history', { name: 'history' }],
    ['settings', { name: 'settings' }],
    ['settings/data', { name: 'data' }],
    ['plans/%E0%A4%A', { name: 'plan', planId: '%E0%A4%A' }],
  ])('%s', (route, expected) => {
    expect(parseRoute(route)).toEqual(expected);
  });

  it('builds links that parse back', () => {
    expect(parseRoute(planHref('a b').slice(2))).toEqual({ name: 'plan', planId: 'a b' });
    expect(parseRoute(editHref('p', 'w', 'x').slice(2))).toMatchObject({ edit: { view: 'week', weekId: 'x' } });
  });
});
