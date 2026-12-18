import type { Plan, Settings, TrainingLog } from '../domain/types';

export interface StorageProvider {
  listPlans(): Promise<Plan[]>;
  getPlan(id: string): Promise<Plan | undefined>;
  savePlan(plan: Plan): Promise<void>;
  deletePlan(id: string): Promise<void>;
  listLogs(): Promise<TrainingLog[]>;
  getLog(id: string): Promise<TrainingLog | undefined>;
  saveLog(log: TrainingLog): Promise<void>;
  deleteLog(id: string): Promise<void>;
  getSettings(): Promise<Settings>;
  saveSettings(settings: Settings): Promise<void>;
}
