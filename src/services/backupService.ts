import { backupFile, backupFileName, planRestore, type Backup } from '../domain/backup';
import { serialize } from '../domain/exportFile';
import type { StorageProvider } from '../storage/StorageProvider';

export function createBackupService(storage: StorageProvider, appVersion: string) {
  const today = () => new Date().toISOString().slice(0, 10);
  return {
    async create(): Promise<{ name: string; text: string }> {
      const [plans, logs, settings] = await Promise.all([storage.listPlans(), storage.listLogs(), storage.getSettings()]);
      const now = new Date().toISOString();
      return { name: backupFileName(today()), text: serialize(backupFile(plans, logs, settings, now, appVersion)) };
    },
    /** Replace deletes through the ordinary calls, so that sync carries the deletions to other devices. */
    async restore(backup: Backup, mode: 'merge' | 'replace'): Promise<{ plans: number; logs: number }> {
      const [plans, logs, settings] = await Promise.all([storage.listPlans(), storage.listLogs(), storage.getSettings()]);
      const r = planRestore(backup, { plans, logs, settings }, mode, new Date().toISOString());
      for (const p of r.savePlans) await storage.savePlan(p);
      for (const l of r.saveLogs) await storage.saveLog(l);
      for (const id of r.deletePlanIds) await storage.deletePlan(id);
      for (const id of r.deleteLogIds) await storage.deleteLog(id);
      if (r.settings) await storage.saveSettings(r.settings);
      return { plans: r.savePlans.length, logs: r.saveLogs.length };
    },
  };
}
