import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_SETTINGS } from '../../src/domain/settings';
import { stable } from '../../src/domain/sync';
import { DriveError } from '../../src/storage/DriveProvider';
import { Device, MemoryRemote, logOf, plan, t, withSession } from './helpers';

const devices: Device[] = [];
function device(remote: MemoryRemote, opts: ConstructorParameters<typeof Device>[1] = {}) {
  const d = new Device(remote, opts);
  devices.push(d);
  return d;
}
afterEach(async () => {
  await Promise.all(devices.splice(0).map((d) => d.close()));
});

describe('basic sync', () => {
  it('pushes everything once, pulls it on a second device and then does nothing', async () => {
    const remote = new MemoryRemote();
    const a = device(remote);
    const b = device(remote);
    const p = plan('p1', 'Plan one');
    await a.local.savePlan(p);
    await a.local.saveLog(logOf(p, 'l1'));
    await a.local.saveSettings({ ...DEFAULT_SETTINGS, theme: 'dark', updatedAt: t(2) });

    expect(await a.sync()).toMatchObject({ pushed: 3, pulled: 0, problems: [] });
    expect([...remote.files.values()].map((f) => f.name).sort()).toEqual(['log-l1.json', 'plan-p1.json', 'settings.json']);
    expect((await a.local.listMeta()).every((m) => !m.dirty && m.remoteFileId)).toBe(true);

    expect(await b.sync()).toMatchObject({ pulled: 3, pushed: 0 });
    expect((await b.plans()).p1!.name).toBe('Plan one');
    expect((await b.logs()).l1).toBeDefined();
    expect((await b.local.getSettings()).theme).toBe('dark');

    const before = { ...remote.calls };
    expect(await a.sync()).toMatchObject({ pulled: 0, pushed: 0, merged: 0 });
    expect(await b.sync()).toMatchObject({ pulled: 0, pushed: 0, merged: 0 });
    expect(remote.calls.create + remote.calls.update).toBe(before.create + before.update);
    expect(remote.calls.read).toBe(before.read);
  });

  it('does not upload default settings that were never saved', async () => {
    const remote = new MemoryRemote();
    const a = device(remote);
    await a.local.savePlan(plan('p1', 'P'));
    await a.sync();
    expect(remote.byName('settings.json')).toBeUndefined();
  });

  it('a change made here after a sync is pushed alone', async () => {
    const remote = new MemoryRemote();
    const a = device(remote);
    await a.local.savePlan(plan('p1', 'One'));
    await a.local.savePlan(plan('p2', 'Two'));
    await a.sync();
    await a.local.savePlan(plan('p1', 'One renamed', t(9)));
    expect(await a.sync()).toMatchObject({ pushed: 1 });
    expect(remote.json('plan-p1.json')!.name).toBe('One renamed');
  });
});

describe('two devices after offline edits (acceptance scenario 16)', () => {
  it('keeps one winning plan and a conflict copy, and sessions from both devices, on both devices', async () => {
    const remote = new MemoryRemote();
    const a = device(remote);
    const b = device(remote);
    const p = plan('p1', 'Original');
    const l = logOf(p, 'l1');
    await a.local.savePlan(p);
    await a.local.saveLog(l);
    await a.sync();
    await b.sync();

    // Both go offline and change the same plan and the same log.
    await a.local.savePlan({ ...p, name: 'Edited on A', updatedAt: t(10) });
    await b.local.savePlan({ ...p, name: 'Edited on B', updatedAt: t(20) });
    await a.local.saveLog(withSession(l, t(11), 'sA'));
    await b.local.saveLog(withSession(l, t(21), 'sB'));

    // Back online: A first, then B, then A again.
    await a.sync();
    const rb = await b.sync();
    expect(rb.conflicts).toBe(1);
    await a.sync();
    await b.sync();

    for (const d of [a, b]) {
      const plans = Object.values(await d.plans());
      expect(plans.map((x) => x.name).sort()).toEqual(['Edited on A (conflict 2027-01-10)', 'Edited on B']);
      expect((await d.plans()).p1!.name).toBe('Edited on B');
      expect((await d.logs()).l1!.sessions.map((s) => s.id).sort()).toEqual(['sA', 'sB']);
    }
    expect(stable(await a.plans())).toBe(stable(await b.plans()));
    expect(stable(await a.logs())).toBe(stable(await b.logs()));
    expect((await a.local.listMeta()).every((m) => !m.dirty)).toBe(true);
    expect((await b.local.listMeta()).every((m) => !m.dirty)).toBe(true);
    expect([...remote.files.values()].filter((f) => f.name.startsWith('plan-')).length).toBe(2);
  });

  it('converges whichever device syncs first', async () => {
    const remote = new MemoryRemote();
    const a = device(remote);
    const b = device(remote);
    const p = plan('p1', 'Original');
    await a.local.savePlan(p);
    await a.sync();
    await b.sync();
    await a.local.savePlan({ ...p, name: 'A', updatedAt: t(30) });
    await b.local.savePlan({ ...p, name: 'B', updatedAt: t(20) });
    await b.sync();
    await a.sync();
    await b.sync();
    expect((await a.plans()).p1!.name).toBe('A');
    expect(stable(await a.plans())).toBe(stable(await b.plans()));
  });
});

describe('deletions', () => {
  it('propagates a deleted plan as a tombstone', async () => {
    const remote = new MemoryRemote();
    const a = device(remote);
    const b = device(remote);
    await a.local.savePlan(plan('p1', 'P'));
    await a.sync();
    await b.sync();
    await a.local.deletePlan('p1');
    await a.sync();
    expect(remote.json('plan-p1.json')).toMatchObject({ type: 'tombstone', entity: 'training-plan', id: 'p1' });
    expect(await b.sync()).toMatchObject({ deleted: 1 });
    expect(await b.plans()).toEqual({});
    expect(await b.sync()).toMatchObject({ pulled: 0, deleted: 0 }); // the tombstone is known now
  });

  it('lets an edit made after the deletion win, and a deletion made after the edit win', async () => {
    const remote = new MemoryRemote();
    const a = device(remote, { now: () => new Date(t(100)) });
    const b = device(remote);
    await a.local.savePlan(plan('p1', 'P', t(1)));
    await a.local.savePlan(plan('p2', 'Q', t(1)));
    await a.sync();
    await b.sync();
    await a.local.deletePlan('p1'); // deletedAt is the real clock: later than any t() above
    await a.local.deletePlan('p2');
    await a.sync();
    // B edited p1 after the deletion (far future) and p2 before it (long ago).
    await b.local.savePlan({ ...plan('p1', 'P edited', '2099-01-01T00:00:00.000Z') });
    await b.local.savePlan({ ...plan('p2', 'Q edited', '2020-01-01T00:00:00.000Z') });
    await b.sync();
    expect(Object.keys(await b.plans())).toEqual(['p1']);
    expect(remote.json('plan-p1.json')).toMatchObject({ name: 'P edited' });
    await a.sync();
    expect((await a.plans()).p1!.name).toBe('P edited');
    expect(await a.plans()).not.toHaveProperty('p2');
  });

  it('removes tombstones older than 30 days from Drive', async () => {
    const remote = new MemoryRemote();
    let now = new Date('2027-01-10T00:00:00Z');
    const a = device(remote, { now: () => now });
    await a.local.savePlan(plan('p1', 'P'));
    await a.sync();
    await a.local.deletePlan('p1');
    await a.sync();
    expect(remote.files.size).toBe(1);
    now = new Date(Date.now() + 31 * 24 * 3600 * 1000);
    await a.sync();
    expect(remote.files.size).toBe(0);
    expect(await a.local.listMeta()).toEqual([]);
  });

  it('keeps a deleted session deleted on the other device', async () => {
    const remote = new MemoryRemote();
    const a = device(remote);
    const b = device(remote);
    const p = plan('p1', 'P');
    const l = withSession(logOf(p, 'l1'), t(3), 's1');
    await a.local.saveLog(l);
    await a.local.savePlan(p);
    await a.sync();
    await b.sync();
    await a.local.updateLog('l1', (log) => ({ ...log, sessions: [], deletedSessions: [{ id: 's1', deletedAt: new Date().toISOString() }], updatedAt: new Date().toISOString() }));
    await a.sync();
    await b.sync();
    expect((await b.logs()).l1!.sessions).toEqual([]);
  });
});

describe('safety', () => {
  it('re-reads the file before overwriting and merges when someone wrote in between', async () => {
    const remote = new MemoryRemote();
    const a = device(remote);
    const b = device(remote);
    const p = plan('p1', 'Original');
    await a.local.savePlan(p);
    await a.sync();
    await b.sync();
    await a.local.savePlan({ ...p, name: 'From A', updatedAt: t(10) });
    // Just before A overwrites the file, B uploads its own change.
    await b.local.savePlan({ ...p, name: 'From B', updatedAt: t(20) });
    remote.beforeCheck = () => void b.sync();
    await a.sync();
    await b.sync();
    await a.sync();
    const names = Object.values(await a.plans()).map((x) => x.name).sort();
    expect(names).toEqual(['From A (conflict 2027-01-10)', 'From B']);
    expect(stable(await a.plans())).toBe(stable(await b.plans()));
  });

  it('uploads a file again when it disappeared from Drive', async () => {
    const remote = new MemoryRemote();
    const a = device(remote);
    await a.local.savePlan(plan('p1', 'P'));
    await a.sync();
    remote.files.clear();
    expect(await a.sync()).toMatchObject({ pushed: 1 });
    expect(remote.byName('plan-p1.json')).toBeDefined();
  });

  it('reports files it cannot read and carries on with the rest', async () => {
    const remote = new MemoryRemote();
    await remote.create('plan-bad.json', '{not json');
    await remote.create('log-new.json', JSON.stringify({ schemaVersion: 99, type: 'training-log', id: 'new' }));
    await remote.create('notes.txt', 'ignored');
    const a = device(remote);
    await a.local.savePlan(plan('p1', 'P'));
    const report = await a.sync();
    expect(report.problems).toHaveLength(2);
    expect(report.problems.join(' ')).toMatch(/plan-bad\.json could not be read/);
    expect(report.problems.join(' ')).toMatch(/newer version/);
    expect(remote.byName('plan-p1.json')).toBeDefined();
    expect(remote.byName('plan-bad.json')!.text).toBe('{not json'); // never overwritten
  });

  it('stops without touching local data when the network fails', async () => {
    const remote = new MemoryRemote();
    const a = device(remote);
    await a.local.savePlan(plan('p1', 'P'));
    remote.offline = true;
    await expect(a.sync()).rejects.toMatchObject({ kind: 'network' } satisfies Partial<DriveError>);
    expect((await a.local.listMeta())[0]).toMatchObject({ dirty: true });
    remote.offline = false;
    expect(await a.sync()).toMatchObject({ pushed: 1 });
  });

  it('leaves the plan open in the editor alone until it is closed', async () => {
    const remote = new MemoryRemote();
    let open = true;
    const a = device(remote, { isBusy: (ref: { id: string }) => open && ref.id === 'p1' });
    await a.local.savePlan(plan('p1', 'P'));
    await a.local.savePlan(plan('p2', 'Q'));
    expect(await a.sync()).toMatchObject({ pushed: 1 });
    expect(remote.byName('plan-p1.json')).toBeUndefined();
    open = false;
    expect(await a.sync()).toMatchObject({ pushed: 1 });
    expect(remote.byName('plan-p1.json')).toBeDefined();
  });

  it('pushes a log with a workout in progress at most every 30 seconds', async () => {
    const remote = new MemoryRemote();
    let now = 1_800_000_000_000;
    const a = device(remote, { now: () => new Date(now) });
    const p = plan('p1', 'P');
    await a.local.saveLog(withSession(logOf(p, 'l1'), t(3), 's1')); // the started session is in progress
    expect(await a.sync()).toMatchObject({ pushed: 1 });
    await a.local.updateLog('l1', (l) => ({ ...l, updatedAt: t(4) }));
    now += 10_000;
    const second = await a.sync();
    expect(second.pushed).toBe(0);
    expect(second.retryInMs).toBe(20_000);
    now += 21_000;
    expect(await a.sync()).toMatchObject({ pushed: 1 });
  });

  it('shares one run between callers', async () => {
    const remote = new MemoryRemote();
    const a = device(remote);
    await a.local.savePlan(plan('p1', 'P'));
    const [r1, r2] = await Promise.all([a.sync(), a.sync()]);
    expect(r1.pushed + r2.pushed).toBeGreaterThanOrEqual(1);
    expect(remote.files.size).toBe(1);
  });
});

describe('first sign-in', () => {
  async function bothSides() {
    const remote = new MemoryRemote();
    const cloud = device(remote);
    const mine = device(remote);
    await cloud.local.savePlan(plan('shared', 'Shared (cloud)', t(2)));
    await cloud.local.savePlan(plan('cloud-only', 'Cloud only'));
    await cloud.sync();
    await mine.local.savePlan(plan('shared', 'Shared (device)', t(5)));
    await mine.local.savePlan(plan('mine-only', 'Mine only'));
    return { remote, cloud, mine };
  }

  it('counts what each side holds, ignoring tombstones', async () => {
    const { mine, remote, cloud } = await bothSides();
    expect(await mine.engine.peek()).toEqual({ local: 2, remote: 2 });
    await cloud.local.deletePlan('cloud-only');
    await cloud.local.deletePlan('shared');
    await cloud.sync();
    expect(await mine.engine.peek()).toEqual({ local: 2, remote: 0 });
    expect(remote.files.size).toBe(2);
  });

  it('merge: keeps everything from both sides, with a conflict copy of the older shared plan', async () => {
    const { mine, cloud } = await bothSides();
    await mine.sync('merge');
    await cloud.sync();
    for (const d of [mine, cloud]) {
      expect(Object.values(await d.plans()).map((p) => p.name).sort()).toEqual([
        'Cloud only',
        'Mine only',
        'Shared (cloud) (conflict 2027-01-10)',
        'Shared (device)',
      ]);
    }
  });

  it('use cloud data: discards this device and takes the cloud', async () => {
    const { mine } = await bothSides();
    await mine.sync('cloud');
    expect(Object.values(await mine.plans()).map((p) => p.name).sort()).toEqual(['Cloud only', 'Shared (cloud)']);
  });

  it('use this device: overwrites the cloud and removes what only the cloud had', async () => {
    const { mine, cloud, remote } = await bothSides();
    await mine.sync('device');
    expect(remote.json('plan-shared.json')).toMatchObject({ name: 'Shared (device)' });
    expect(remote.json('plan-cloud-only.json')).toMatchObject({ type: 'tombstone' });
    expect(remote.json('plan-mine-only.json')).toMatchObject({ name: 'Mine only' });
    await cloud.sync();
    expect(Object.values(await cloud.plans()).map((p) => p.name).sort()).toEqual(['Mine only', 'Shared (device)']);
  });
});
