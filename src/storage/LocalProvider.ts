import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { withDefaults } from '../domain/settings';
import type { Plan, Settings, TrainingLog } from '../domain/types';
import type { StorageProvider } from './StorageProvider';

interface Schema extends DBSchema {
  plans: { key: string; value: Plan };
  logs: { key: string; value: TrainingLog };
  settings: { key: string; value: Settings };
}

export class LocalProvider implements StorageProvider {
  private db: Promise<IDBPDatabase<Schema>> | undefined;

  constructor(private readonly name = 'rhinowlifts') {}

  private open() {
    this.db ??= openDB<Schema>(this.name, 1, {
      upgrade(db) {
        db.createObjectStore('plans', { keyPath: 'id' });
        db.createObjectStore('logs', { keyPath: 'id' });
        db.createObjectStore('settings');
      },
      // Let a newer version of the app in another tab upgrade the database.
      blocking: () => void this.close(),
      terminated: () => (this.db = undefined),
    }).catch((error: unknown) => {
      this.db = undefined;
      throw error;
    });
    return this.db;
  }

  async close() {
    const db = this.db;
    this.db = undefined;
    (await db)?.close();
  }

  async listPlans() {
    return (await this.open()).getAll('plans');
  }
  async getPlan(id: string) {
    return (await this.open()).get('plans', id);
  }
  async savePlan(plan: Plan) {
    await (await this.open()).put('plans', plan);
  }
  async deletePlan(id: string) {
    await (await this.open()).delete('plans', id);
  }
  async listLogs() {
    return (await this.open()).getAll('logs');
  }
  async getLog(id: string) {
    return (await this.open()).get('logs', id);
  }
  async saveLog(log: TrainingLog) {
    await (await this.open()).put('logs', log);
  }
  async deleteLog(id: string) {
    await (await this.open()).delete('logs', id);
  }
  async getSettings() {
    return withDefaults(await (await this.open()).get('settings', 'current'));
  }
  async saveSettings(settings: Settings) {
    await (await this.open()).put('settings', settings, 'current');
  }
}
