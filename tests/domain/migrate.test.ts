import { describe, expect, it } from 'vitest';
import { migrate } from '../../src/domain/migrate';
import { withDefaults } from '../../src/domain/settings';

describe('migrate', () => {
  it('applies each step in order', () => {
    const result = migrate(
      { schemaVersion: 1, log: '' },
      { 1: (f) => ({ ...f, log: `${String(f.log)}a` }), 2: (f) => ({ ...f, log: `${String(f.log)}b` }) },
      3,
    );
    expect(result).toEqual({ ok: true, file: { schemaVersion: 3, log: 'ab' } });
  });

  it('refuses newer, invalid and unreachable versions', () => {
    expect(migrate({ schemaVersion: 2 })).toEqual({ ok: false, reason: 'newer' });
    expect(migrate({ schemaVersion: 1.5 })).toEqual({ ok: false, reason: 'invalid-version' });
    expect(migrate({ schemaVersion: 1 }, {}, 2)).toEqual({ ok: false, reason: 'invalid-version' });
  });
});

describe('settings', () => {
  it('fills in defaults around stored values', () => {
    expect(withDefaults(undefined).defaultRestSec).toBe(90);
    expect(withDefaults({ defaultRestSec: 60 })).toMatchObject({ defaultRestSec: 60, weightStepKg: 2.5 });
  });
});
