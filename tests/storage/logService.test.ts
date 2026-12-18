import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createLogService } from '../../src/services/logService';
import { createPlanService } from '../../src/services/planService';
import { LocalProvider } from '../../src/storage/LocalProvider';

let storage: LocalProvider;
let n = 0;
beforeEach(() => {
  storage = new LocalProvider(`logs-${++n}`);
});
afterEach(() => storage.close());

async function setup() {
  const plans = createPlanService(storage);
  const logs = createLogService(storage);
  await plans.loadSample();
  const [plan] = await storage.listPlans();
  return { plans, logs, plan: plan! };
}

describe('logService', () => {
  it('keeps plan edits out of existing logs and puts them in later ones (scenario 5)', async () => {
    const { logs, plan } = await setup();
    const first = await logs.create(plan.id, 'Morning strength', '2027-01-04');
    const edited = structuredClone(plan);
    edited.weeks[0]!.days.forEach((d) => {
      if (d.rest !== true) d.exercises[1]!.sets[0]!.weightKg = 100;
    });
    await storage.savePlan(edited);
    const second = await logs.create(plan.id, '', '2027-01-04');

    const weightOf = (log: typeof first) => {
      const day = log.plan.weeks[0]!.days[0]!;
      return day.rest === true ? undefined : day.exercises[1]!.sets[0]!.weightKg;
    };
    expect(weightOf((await logs.get(first.id))!)).toBe(102.5);
    expect(weightOf((await logs.get(second.id))!)).toBe(100);
    expect(second.name).toBe('Sample 3-day strength plan');
  });

  it('allows several logs of one plan at once', async () => {
    const { logs, plan } = await setup();
    await logs.create(plan.id, 'Morning strength', '2027-01-04');
    await logs.create(plan.id, 'Evening skill', '2027-01-05');
    expect((await logs.list()).map((l) => l.name).sort()).toEqual(['Evening skill', 'Morning strength']);
  });

  it('starts a late day and shifts the rest, or keeps the dates (scenario 7)', async () => {
    const { logs, plan } = await setup();
    const a = await logs.create(plan.id, 'A', '2027-01-04');
    const day1 = a.schedule[0]!.dayId;
    const session = await logs.startDay(a.id, day1, '2027-01-06', true);
    const shifted = (await logs.get(a.id))!;
    expect(shifted.schedule.map((i) => i.date)).toEqual(['2027-01-04', '2027-01-08', '2027-01-10', '2027-01-13', '2027-01-15', '2027-01-17', '2027-01-20']);
    expect(shifted.sessions).toHaveLength(1);
    expect(session.date).toBe('2027-01-06');
    await expect(logs.startDay(a.id, day1, '2027-01-06', false)).rejects.toThrow('already');

    const b = await logs.create(plan.id, 'B', '2027-01-04');
    await logs.startDay(b.id, b.schedule[0]!.dayId, '2027-01-06', false);
    expect((await logs.get(b.id))!.schedule.map((i) => i.date)).toEqual(b.schedule.map((i) => i.date));
  });

  it('skips a day without moving others, and discards only unfinished sessions', async () => {
    const { logs, plan } = await setup();
    const log = await logs.create(plan.id, 'A', '2027-01-04');
    await logs.skipDay(log.id, log.schedule[1]!.dayId, '2027-01-06', ' ill ');
    let now = (await logs.get(log.id))!;
    expect(now.schedule).toEqual(log.schedule);
    expect(now.sessions[0]).toMatchObject({ status: 'skipped', note: 'ill', entries: [] });

    const started = await logs.startDay(log.id, log.schedule[0]!.dayId, '2027-01-04', false);
    expect((await logs.findSession(started.id))?.log.id).toBe(log.id);
    await logs.discardSession(log.id, started.id);
    await logs.discardSession(log.id, now.sessions[0]!.id);
    now = (await logs.get(log.id))!;
    expect(now.sessions.map((s) => s.status)).toEqual(['skipped']);
    expect(await logs.findSession('missing')).toBeUndefined();
  });

  it('renames, changes status, imports as a copy and deletes', async () => {
    const { logs, plan } = await setup();
    const log = await logs.create(plan.id, 'A', '2027-01-04');
    await logs.rename(log.id, 'Renamed');
    await logs.setStatus(log.id, 'abandoned');
    await logs.shift(log.id, -1);
    const stored = (await logs.get(log.id))!;
    expect(stored).toMatchObject({ name: 'Renamed', status: 'abandoned' });
    expect(stored.schedule[0]!.date).toBe('2027-01-03');
    const copy = await logs.importLog(stored, 'copy');
    expect(copy.id).not.toBe(stored.id);
    expect((await logs.list()).length).toBe(2);
    await logs.remove(log.id);
    expect((await logs.list()).map((l) => l.id)).toEqual([copy.id]);
    await expect(logs.rename('gone', 'x')).rejects.toThrow('not found');
    await expect(logs.create('gone', 'x', '2027-01-04')).rejects.toThrow('not found');
  });
});
