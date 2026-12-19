import 'fake-indexeddb/auto';
import { openDB } from 'idb';
import { afterEach, describe, expect, it } from 'vitest';
import { LocalProvider } from '../../src/storage/LocalProvider';
import { logOf, plan, t } from '../sync/helpers';

let n = 0;
const open: LocalProvider[] = [];
const make = (name = `meta-${++n}`) => {
  const db = new LocalProvider(name);
  open.push(db);
  return db;
};
afterEach(async () => {
  await Promise.all(open.splice(0).map((d) => d.close()));
});
const ref = (id: string) => ({ kind: 'plan' as const, id });

describe('dirty tracking', () => {
  it('marks every local write dirty and raises the revision', async () => {
    const db = make();
    await db.savePlan(plan('p1', 'A'));
    await db.savePlan(plan('p1', 'B'));
    expect(await db.getMeta(ref('p1'))).toMatchObject({ dirty: true, rev: 2 });
  });

  it('only counts an upload as done if nothing changed while it ran', async () => {
    const db = make();
    await db.savePlan(plan('p1', 'A'));
    const rev = (await db.getMeta(ref('p1')))!.rev;
    await db.savePlan(plan('p1', 'B')); // changed during the upload
    await db.markSynced(ref('p1'), { fileId: 'f', modifiedTime: 'm' }, rev);
    expect(await db.getMeta(ref('p1'))).toMatchObject({ dirty: true, remoteFileId: 'f', remoteModifiedTime: 'm' });
    await db.markSynced(ref('p1'), { fileId: 'f', modifiedTime: 'm2' }, (await db.getMeta(ref('p1')))!.rev);
    expect(await db.getMeta(ref('p1'))).toMatchObject({ dirty: false, remoteModifiedTime: 'm2' });
  });

  it('records a deletion, only for something that existed, and forgets it when saved again', async () => {
    const db = make();
    await db.deletePlan('nothing');
    expect(await db.listMeta()).toEqual([]);
    await db.savePlan(plan('p1', 'A'));
    await db.deletePlan('p1');
    expect(await db.getPlan('p1')).toBeUndefined();
    expect(await db.getMeta(ref('p1'))).toMatchObject({ deleted: true, dirty: true });
    expect((await db.getMeta(ref('p1')))!.deletedAt).toBeTruthy();
    await db.savePlan(plan('p1', 'Back'));
    expect((await db.getMeta(ref('p1')))!.deleted).toBeUndefined();
  });

  it('updates a log in one transaction and marks it dirty', async () => {
    const db = make();
    const p = plan('p1', 'P');
    await db.saveLog(logOf(p, 'l1'));
    await db.updateLog('l1', (l) => ({ ...l, name: 'Renamed' }));
    expect((await db.getLog('l1'))!.name).toBe('Renamed');
    expect(await db.getMeta({ kind: 'log', id: 'l1' })).toMatchObject({ rev: 2, dirty: true });
    await expect(db.updateLog('missing', (l) => l)).rejects.toThrow('Log not found');
  });

  it('tells listeners about local changes and about changes applied by sync, separately', async () => {
    const db = make();
    let local = 0;
    let applied = 0;
    db.onLocalChange(() => local++);
    db.onRemoteApplied(() => applied++);
    await db.savePlan(plan('p1', 'A'));
    expect([local, applied]).toEqual([1, 0]);
    await db.syncUpdate(ref('p1'), { fileId: 'f', modifiedTime: 'm' }, () => ({ entity: plan('p1', 'Remote', t(9)), dirty: false }));
    expect([local, applied]).toEqual([1, 1]);
    expect((await db.getPlan('p1'))!.name).toBe('Remote');
    expect(await db.getMeta(ref('p1'))).toMatchObject({ dirty: false, remoteFileId: 'f' });
    await db.syncUpdate(ref('p1'), undefined, () => ({ dirty: false })); // nothing to apply
    expect(applied).toBe(1);
  });

  it('stores conflict copies as new, not yet uploaded plans', async () => {
    const db = make();
    await db.syncUpdate(ref('p1'), { fileId: 'f', modifiedTime: 'm' }, () => ({ entity: plan('p1', 'W'), dirty: true, extraPlans: [plan('c1', 'Copy')] }));
    expect((await db.getMeta(ref('c1')))).toMatchObject({ dirty: true, rev: 1 });
    expect((await db.getMeta(ref('c1')))!.remoteFileId).toBeUndefined();
  });

  it('keeps sync state and clears it on request', async () => {
    const db = make();
    await db.setState('account', { email: 'a@b.c' });
    expect(await db.getState('account')).toEqual({ email: 'a@b.c' });
    await db.savePlan(plan('p1', 'A'));
    await db.clearSyncData();
    expect(await db.listMeta()).toEqual([]);
    expect(await db.getState('account')).toBeUndefined();
    expect((await db.listPlans()).length).toBe(1);
    await db.clearAll();
    expect(await db.listPlans()).toEqual([]);
  });
});

describe('upgrading a version 1 database', () => {
  it('keeps the stored plans, logs and settings', async () => {
    const name = `upgrade-${++n}`;
    const old = await openDB(name, 1, {
      upgrade(db) {
        db.createObjectStore('plans', { keyPath: 'id' });
        db.createObjectStore('logs', { keyPath: 'id' });
        db.createObjectStore('settings');
      },
    });
    await old.put('plans', plan('p1', 'Old plan'));
    await old.put('settings', { theme: 'dark', updatedAt: t(1) }, 'current');
    old.close();
    const db = make(name);
    expect((await db.getPlan('p1'))!.name).toBe('Old plan');
    expect((await db.getSettings()).theme).toBe('dark');
    expect(await db.listMeta()).toEqual([]); // never synced: sync treats it as new
  });
});
