import { describe, expect, it } from 'vitest';
import {
  decodeRemote,
  editBeatsTombstone,
  fileName,
  makeTombstone,
  mergeLog,
  mergePlan,
  mergeSettings,
  parseFileName,
  sameContent,
  settingsFile,
  stable,
  tombstoneExpired,
} from '../../src/domain/sync';
import { DEFAULT_SETTINGS } from '../../src/domain/settings';
import type { Plan, Session, TrainingLog } from '../../src/domain/types';
import samplePlan from '../../src/domain/schemas/sample-plan.json';

const t = (n: number) => new Date(Date.UTC(2027, 0, 1, 10, n)).toISOString();
const sess = (id: string, updatedAt: string, o: Partial<Session> = {}): Session =>
  ({ id, dayId: 'd', date: '2027-01-04', status: 'completed', startedAt: t(Number(id.replace(/\D/g, '')) || 0), updatedAt, entries: [], ...o }) as Session;
const log = (o: Partial<TrainingLog> = {}): TrainingLog =>
  ({ schemaVersion: 1, type: 'training-log', id: 'L', name: 'Log', planId: 'p', startDate: '2027-01-04', status: 'active', updatedAt: t(0), plan: samplePlan, schedule: [], sessions: [], ...o }) as unknown as TrainingLog;
const plan = (o: Partial<Plan> = {}): Plan => ({ ...(samplePlan as unknown as Plan), id: 'P', name: 'Plan', updatedAt: t(0), ...o });

describe('file names', () => {
  it('round-trips ids, including unusual ones', () => {
    for (const ref of [{ kind: 'plan', id: 'abc-123' }, { kind: 'log', id: 'my plan/2' }, { kind: 'settings', id: 'settings' }] as const)
      expect(parseFileName(fileName(ref))).toEqual(ref);
    expect(fileName({ kind: 'plan', id: 'x' })).toBe('plan-x.json');
    expect(parseFileName('notes.txt')).toBeUndefined();
    expect(parseFileName('plan-%E0%A4%A.json')).toBeUndefined();
  });
});

describe('merging logs', () => {
  it('takes sessions from both sides and keeps the later version of the same session', () => {
    const local = log({ updatedAt: t(5), sessions: [sess('s1', t(5), { note: 'local' }), sess('s2', t(2))] });
    const remote = log({ updatedAt: t(4), sessions: [sess('s1', t(4), { note: 'remote' }), sess('s3', t(3))] });
    const merged = mergeLog(local, remote);
    expect(merged.sessions.map((s) => s.id)).toEqual(['s1', 's2', 's3']);
    expect(merged.sessions[0]!.note).toBe('local');
    expect(mergeLog(remote, local).sessions[0]!.note).toBe('local'); // same result from the other device
  });
  it('uses the log fields of the later log and keeps sessions in start order', () => {
    const merged = mergeLog(log({ name: 'Old', updatedAt: t(1), sessions: [sess('s9', t(1))] }), log({ name: 'New', updatedAt: t(2), sessions: [sess('s1', t(1))] }));
    expect(merged.name).toBe('New');
    expect(merged.updatedAt).toBe(t(2));
    expect(merged.sessions.map((s) => s.id)).toEqual(['s1', 's9']);
  });
  it('keeps a session deleted on one side deleted, unless it was edited afterwards', () => {
    const gone = log({ updatedAt: t(5), sessions: [], deletedSessions: [{ id: 's1', deletedAt: t(5) }] });
    const stale = log({ updatedAt: t(3), sessions: [sess('s1', t(3))] });
    expect(mergeLog(gone, stale).sessions).toEqual([]);
    expect(mergeLog(stale, gone).deletedSessions).toEqual([{ id: 's1', deletedAt: t(5) }]);
    const edited = log({ updatedAt: t(8), sessions: [sess('s1', t(8))] });
    const revived = mergeLog(gone, edited);
    expect(revived.sessions.map((s) => s.id)).toEqual(['s1']);
    expect(revived.deletedSessions).toBeUndefined();
  });
});

describe('merging plans and settings', () => {
  it('lets the later plan win and keeps the other as a conflict copy', () => {
    const local = plan({ name: 'Mine', updatedAt: t(2) });
    const remote = plan({ name: 'Theirs', updatedAt: t(1) });
    const r = mergePlan(local, remote, '2027-02-03T08:00:00.000Z', () => 'new');
    expect(r.winner.name).toBe('Mine');
    expect(r.conflictCopy).toMatchObject({ name: 'Theirs (conflict 2027-02-03)', id: 'new', updatedAt: '2027-02-03T08:00:00.000Z' });
    expect(mergePlan(remote, local, '2027-02-03T08:00:00.000Z').winner.name).toBe('Mine');
  });
  it('makes no conflict copy when the content is the same', () => {
    const r = mergePlan(plan({ updatedAt: t(2) }), plan({ updatedAt: t(1) }), t(9));
    expect(r.conflictCopy).toBeUndefined();
    expect(r.winner.updatedAt).toBe(t(2));
  });
  it('settings: later wins; tombstones follow the edit-versus-delete rule', () => {
    const a = { ...DEFAULT_SETTINGS, theme: 'dark' as const, updatedAt: t(2) };
    const b = { ...DEFAULT_SETTINGS, theme: 'light' as const, updatedAt: t(1) };
    expect(mergeSettings(b, a).theme).toBe('dark');
    expect(editBeatsTombstone(t(3), t(2))).toBe(true);
    expect(editBeatsTombstone(t(2), t(2))).toBe(false);
    expect(tombstoneExpired(makeTombstone({ kind: 'plan', id: 'x' }, '2027-01-01T00:00:00Z'), '2027-02-05T00:00:00Z')).toBe(true);
    expect(tombstoneExpired(makeTombstone({ kind: 'plan', id: 'x' }, '2027-01-01T00:00:00Z'), '2027-01-20T00:00:00Z')).toBe(false);
  });
  it('compares content independent of key order and updatedAt', () => {
    expect(stable({ b: 1, a: [2, { d: 1, c: undefined }] })).toBe('{"a":[2,{"d":1}],"b":1}');
    expect(sameContent({ a: 1, updatedAt: 'x' }, { updatedAt: 'y', a: 1 })).toBe(true);
    expect(sameContent({ a: 1 }, { a: 2 })).toBe(false);
  });
});

describe('decodeRemote', () => {
  const planRef = { kind: 'plan', id: (samplePlan as { id: string }).id } as const;
  it('accepts a valid plan, a tombstone and settings', () => {
    expect(decodeRemote(JSON.stringify(samplePlan), planRef)).toMatchObject({ ok: true, doc: { kind: 'plan' } });
    const tomb = makeTombstone(planRef, t(1));
    expect(decodeRemote(JSON.stringify(tomb), planRef)).toMatchObject({ ok: true, doc: { kind: 'tombstone' } });
    const s = { ...DEFAULT_SETTINGS, updatedAt: t(1) };
    expect(decodeRemote(JSON.stringify(settingsFile(s)), { kind: 'settings', id: 'settings' })).toMatchObject({ ok: true, doc: { kind: 'settings', value: { updatedAt: t(1) } } });
  });
  it('rejects damaged, mismatched and newer files without throwing', () => {
    expect(decodeRemote('{oops', planRef)).toMatchObject({ ok: false, reason: 'invalid' });
    expect(decodeRemote('[]', planRef)).toMatchObject({ ok: false });
    expect(decodeRemote(JSON.stringify({ ...samplePlan, id: 'other' }), planRef)).toMatchObject({ ok: false });
    expect(decodeRemote(JSON.stringify({ ...samplePlan, schemaVersion: 2 }), planRef)).toMatchObject({ ok: false, reason: 'newer' });
    expect(decodeRemote(JSON.stringify(makeTombstone({ kind: 'plan', id: 'zzz' }, t(1))), planRef)).toMatchObject({ ok: false });
    expect(decodeRemote(JSON.stringify({ type: 'settings', settings: 1, updatedAt: t(1) }), { kind: 'settings', id: 'settings' })).toMatchObject({ ok: false });
  });
});
