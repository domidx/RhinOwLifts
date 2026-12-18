import { SCHEMA_VERSION } from './types';

export type JsonObject = Record<string, unknown>;
/** Upgrades a file from version n to n + 1. */
export type Migration = (file: JsonObject) => JsonObject;

/** Keyed by the version migrated *from*. Empty while version 1 is the only one. */
export const MIGRATIONS: Record<number, Migration> = {};

export type MigrationResult =
  | { ok: true; file: JsonObject }
  | { ok: false; reason: 'newer' | 'invalid-version' };

export function migrate(
  file: JsonObject,
  migrations: Record<number, Migration> = MIGRATIONS,
  target: number = SCHEMA_VERSION,
): MigrationResult {
  let version = file.schemaVersion;
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
    return { ok: false, reason: 'invalid-version' };
  }
  if (version > target) return { ok: false, reason: 'newer' };
  let current = file;
  while (version < target) {
    const step = migrations[version];
    if (!step) return { ok: false, reason: 'invalid-version' };
    version += 1;
    current = { ...step(current), schemaVersion: version };
  }
  return { ok: true, file: current };
}
