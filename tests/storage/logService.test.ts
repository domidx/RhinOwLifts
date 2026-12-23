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

  it('saves a session, redoes a day, undoes a skip, discards and deletes with a record for sync', async () => {
    const { logs, plan } = await setup();
    const log = await logs.create(plan.id, 'L', '2027-01-04');
    const [d1, d2, d3] = log.schedule;

    // Start, save, finish.
    const started = await logs.startDay(log.id, d1!.dayId, d1!.date, false);
    await logs.saveSession(log.id, { ...started, status: 'completed', finishedAt: started.startedAt!, note: 'ok' });
    expect((await logs.get(log.id))!.sessions[0]).toMatchObject({ status: 'completed', note: 'ok' });

    // Redo: the old session stays as superseded, a new one is in progress.
    const redo = await logs.redoDay(log.id, d1!.dayId, d1!.date);
    const sessions = (await logs.get(log.id))!.sessions;
    expect(sessions.map((x) => x.status)).toEqual(['superseded', 'in-progress']);
    expect(redo.entries[0]!.sets.every((x) => !x.done)).toBe(true);
    await expect(logs.redoDay(log.id, d1!.dayId, d1!.date)).rejects.toThrow('Nothing to redo');
    await expect(logs.redoDay(log.id, d3!.dayId, d3!.date)).rejects.toThrow('Nothing to redo');

    // Discard the redo: the earlier result counts again, and a tombstone is kept.
    await logs.discardSession(log.id, redo.id);
    let stored = (await logs.get(log.id))!;
    expect(stored.sessions.map((x) => x.status)).toEqual(['completed']);
    expect(stored.sessions[0]!.note).toBe('ok');
    expect(stored.deletedSessions?.map((x) => x.id)).toEqual([redo.id]);

    // Skip and unskip.
    const skipped = await logs.skipDay(log.id, d2!.dayId, d2!.date, 'busy');
    await logs.unskipDay(log.id, d2!.dayId);
    stored = (await logs.get(log.id))!;
    expect(stored.sessions.some((x) => x.id === skipped.id)).toBe(false);
    expect(stored.deletedSessions?.map((x) => x.id)).toContain(skipped.id);
    await logs.unskipDay(log.id, d2!.dayId); // nothing to undo: no error

    // Delete any session.
    await logs.removeSession(log.id, stored.sessions[0]!.id);
    stored = (await logs.get(log.id))!;
    expect(stored.sessions).toEqual([]);
    expect(stored.deletedSessions).toHaveLength(3);
  });

  it('restores a skipped day after its redo is discarded, and nothing after a plain discard', async () => {
    const { logs, plan } = await setup();
    const log = await logs.create(plan.id, 'L', '2027-01-04');
    const [d1, d2] = log.schedule;
    await logs.skipDay(log.id, d1!.dayId, d1!.date, 'ill');
    const redo = await logs.redoDay(log.id, d1!.dayId, d1!.date);
    await logs.discardSession(log.id, redo.id);
    expect((await logs.get(log.id))!.sessions).toMatchObject([{ status: 'skipped', note: 'ill' }]);
    const run = await logs.startDay(log.id, d2!.dayId, d2!.date, false);
    await logs.discardSession(log.id, run.id);
    expect((await logs.get(log.id))!.sessions).toHaveLength(1);
  });
});
