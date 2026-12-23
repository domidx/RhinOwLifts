import 'fake-indexeddb/auto';
import { describe, expect, it } from 'vitest';
import { createLogService } from '../../src/services/logService';
import { createPlanService } from '../../src/services/planService';
import { LocalProvider } from '../../src/storage/LocalProvider';
import { parseFile } from '../../src/domain/importFile';
import { serialize } from '../../src/domain/exportFile';
import * as r from '../../src/domain/runner';
import { logProgression } from '../../src/domain/progression';
import { lastWeights } from '../../src/domain/summary';
import { mergeLog } from '../../src/domain/sync';
import { MemoryRemote } from '../sync/helpers';
import { SyncEngine } from '../../src/sync/engine';

let n = 0;
async function setup() {
  const s = new LocalProvider(`r-${++n}`);
  const logs = createLogService(s);
  await createPlanService(s).loadSample();
  const [plan] = await s.listPlans();
  const log = await logs.create(plan!.id, 'A', '2027-01-04');
  return { s, logs, plan: plan!, log };
}
const c = { nowMs: Date.parse('2027-01-04T10:00:00Z'), nowIso: '2027-01-04T10:00:00.000Z' };

describe('regressions fixed in 1.1.1', () => {
  it('cleared weight exports a file that imports again', async () => {
    const { logs, log } = await setup();
    let session = await logs.startDay(log.id, log.schedule[0]!.dayId, '2027-01-04', false);
    session = r.editSet(session, { entryIndex: 0, setIndex: 0 }, { weightKg: NaN }, false, c);
    await logs.saveSession(log.id, session);
    const out = parseFile(serialize((await logs.get(log.id))!));
    expect(out).toMatchObject({ ok: true });
  });
  it('copy import has its own session ids', async () => {
    const { logs, log } = await setup();
    await logs.markDone(log.id, log.schedule[0]!.dayId, '2027-01-04');
    const copy = await logs.importLog((await logs.get(log.id))!, 'copy');
    expect(copy.sessions[0]!.id).not.toBe((await logs.get(log.id))!.sessions[0]!.id);
  });
  it('redo survives a merge with the other device', async () => {
    const { logs, log } = await setup();
    const day = log.schedule[0]!.dayId;
    await logs.markDone(log.id, day, '2027-01-04');
    const other = (await logs.get(log.id))!;
    await new Promise((res) => setTimeout(res, 5));
    await logs.redoDay(log.id, day, '2027-01-05');
    const mine = (await logs.get(log.id))!;
    expect(mergeLog(other, mine).sessions.map((s) => s.status)).toContain('superseded');
  });
  it('marking old days done does not replace the last weight', async () => {
    const { logs, log } = await setup();
    const [a, , , d] = log.schedule; // back squat: week1 day1 102.5, week2 day1 90
    await logs.markDone(log.id, d!.dayId, '2027-01-11');
    await new Promise((res) => setTimeout(res, 5));
    await logs.markDone(log.id, a!.dayId, '2027-01-04');
    expect(lastWeights([(await logs.get(log.id))!]).get('back squat')).toBe(90);
  });
  it('same exercise twice in a day shows each entry', async () => {
    const { s, logs, plan } = await setup();
    const p = structuredClone(plan);
    const day = p.weeks[0]!.days[0]!;
    if (day.rest === true) throw new Error();
    day.exercises.push({ id: 'again', exercise: 'back-squat', sets: [{ count: 1, reps: 10, weightKg: 60 }] });
    await s.savePlan(p);
    const l = await logs.create(p.id, 'B', '2027-01-04');
    await logs.markDone(l.id, day.id, '2027-01-04');
    const rows = logProgression((await logs.get(l.id))!, (x) => `${x.reps}@${x.weightKg}`)
      .find((e) => e.id === 'back-squat')!.rows.filter((x) => x.dayId === day.id);
    expect(rows[1]!.done).toBe('10@60');
  });
  it('a set saved while sync is running is not lost', async () => {
    const { s, logs, log } = await setup();
    const drive = new MemoryRemote();
    await new SyncEngine(s, drive).sync();
    // another device renames the log
    for (const [id, f] of drive.files) if (f.name.startsWith('log-'))
      await drive.update(id, JSON.stringify({ ...JSON.parse(f.text), name: 'Renamed', updatedAt: '2030-01-01T00:00:00Z' }));
    const read = drive.read.bind(drive);
    drive.read = async (id) => {
      const text = await read(id);
      if (text.includes('Renamed')) await logs.markDone(log.id, log.schedule[0]!.dayId, '2027-01-04');
      return text;
    };
    await new SyncEngine(s, drive).sync();
    expect((await logs.get(log.id))!.sessions).toHaveLength(1);
  });

  it('loads a log already damaged by a NaN weight', async () => {
    const { s, logs, log } = await setup();
    let session = await logs.startDay(log.id, log.schedule[0]!.dayId, '2027-01-04', false);
    session = structuredClone(session);
    session.entries[0]!.sets[0]!.weightKg = NaN;
    await logs.saveSession(log.id, session);
    expect((await s.getLog(log.id))!.sessions[0]!.entries[0]!.sets[0]).not.toHaveProperty('weightKg');
  });

  it('keeps the current set when one above it is removed', async () => {
    const { logs, log } = await setup();
    let session = await logs.startDay(log.id, log.schedule[0]!.dayId, '2027-01-04', false);
    session = r.makeCurrent(session, { entryIndex: 0, setIndex: 3 });
    expect(r.removeSet(session, { entryIndex: 0, setIndex: 1 }, c).runner!.setIndex).toBe(2);
  });
});
