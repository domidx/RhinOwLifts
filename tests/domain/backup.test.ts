import { describe, expect, it } from 'vitest';
import { backupFile, planRestore, sanitizeSettings, type Backup } from '../../src/domain/backup';
import { parseFile } from '../../src/domain/importFile';
import { DEFAULT_SETTINGS } from '../../src/domain/settings';
import type { Plan, TrainingLog } from '../../src/domain/types';
import { createLog } from '../../src/domain/schedule';
import samplePlan from '../../src/domain/schemas/sample-plan.json';

const plan = (id: string, name: string, updatedAt: string): Plan =>
  ({ ...(parseFile(JSON.stringify(samplePlan)) as { value: Plan }).value, id, name, updatedAt });
const log = (p: Plan, id: string): TrainingLog => ({ ...createLog(p, `Log ${id}`, '2027-01-04'), id });
const T1 = '2027-01-01T00:00:00.000Z';
const T2 = '2027-01-02T00:00:00.000Z';

describe('backup file', () => {
  const p = plan('p1', 'One', T1);
  const l = log(p, 'l1');
  const text = JSON.stringify(backupFile([p], [l], { ...DEFAULT_SETTINGS, theme: 'dark' }, T2, '0.1.7'));

  it('round-trips plans, logs and settings', () => {
    const r = parseFile(text);
    expect(r.ok && r.type === 'backup' && r.value.plans.map((x) => x.id)).toEqual(['p1']);
    expect(r.ok && r.type === 'backup' && r.value.logs.map((x) => x.id)).toEqual(['l1']);
    expect(r.ok && r.type === 'backup' && r.value.settings?.theme).toBe('dark');
  });

  it('names the broken item', () => {
    const bad = JSON.parse(text) as { plans: { weeks: { days: { exercises?: { sets: { reps: unknown }[] }[] }[] }[] }[] };
    bad.plans[0]!.weeks[0]!.days[0]!.exercises![0]!.sets[0]!.reps = 'five';
    const r = parseFile(JSON.stringify(bad));
    expect(!r.ok && r.issues[0]!.path).toMatch(/^plans\[0\]\.weeks\[0\]/);
  });

  it('refuses a newer version and a missing list', () => {
    expect(parseFile(JSON.stringify({ ...JSON.parse(text), schemaVersion: 99 })).ok).toBe(false);
    expect(parseFile(JSON.stringify({ schemaVersion: 1, type: 'backup', plans: [] })).ok).toBe(false);
  });

  it('trims stray spaces in names (IMP-7)', () => {
    const r = parseFile(JSON.stringify({ ...samplePlan, name: '  Padded  ' }));
    expect(r.ok && r.type === 'training-plan' && r.value.name).toBe('Padded');
  });
});

describe('sanitizeSettings', () => {
  it('keeps valid values, defaults the rest and ignores unknown keys', () => {
    const s = sanitizeSettings({ theme: 'dark', volume: 5, sound: 'yes', extra: 1, defaultRestSec: 120 })!;
    expect(s).toMatchObject({ theme: 'dark', volume: DEFAULT_SETTINGS.volume, sound: true, defaultRestSec: 120 });
    expect('extra' in s).toBe(false);
    expect(sanitizeSettings(5)).toBeUndefined();
  });
});

describe('planRestore', () => {
  const a = plan('a', 'A', T1);
  const b = plan('b', 'B', T1);
  const la = log(a, 'la');
  const lb = log(b, 'lb');
  const backup: Backup = { plans: [a], logs: [la] };
  const current = { plans: [b], logs: [lb], settings: DEFAULT_SETTINGS };

  it('replace deletes what the backup does not have', () => {
    const r = planRestore(backup, current, 'replace', T2);
    expect(r).toMatchObject({ deletePlanIds: ['b'], deleteLogIds: ['lb'] });
    expect(r.savePlans).toEqual([a]);
  });

  it('merge keeps everything and adds the backup', () => {
    const r = planRestore(backup, current, 'merge', T2);
    expect(r.deletePlanIds).toEqual([]);
    expect(r.savePlans.map((p) => p.id)).toEqual(['a']);
  });

  it('merge keeps the later plan and a conflict copy of the other', () => {
    const older = { ...a, name: 'A old', updatedAt: T1 };
    const newer = { ...a, name: 'A new', updatedAt: T2 };
    const r = planRestore({ plans: [older], logs: [] }, { plans: [newer], logs: [] }, 'merge', T2);
    expect(r.savePlans.map((p) => p.name)).toEqual(['A old (conflict 2027-01-02)']);
    const r2 = planRestore({ plans: [newer], logs: [] }, { plans: [older], logs: [] }, 'merge', T2);
    expect(r2.savePlans.map((p) => p.name).sort()).toEqual(['A new', 'A old (conflict 2027-01-02)']);
  });
});
