import sampleText from '../domain/schemas/sample-plan.json?raw';
import { assignPlanIds, newId } from '../domain/ids';
import { parseFile } from '../domain/importFile';
import { blankPlan, duplicatePlan } from '../domain/planEdit';
import type { Plan } from '../domain/types';
import type { StorageProvider } from '../storage/StorageProvider';

export interface PlanSummary {
  id: string;
  name: string;
  weeks: number;
  trainingDays: number;
  activeLogs: number;
  updatedAt: string;
}

export type ImportMode = 'new' | 'replace' | 'copy';

export function summarise(plan: Plan, activeLogs = 0): PlanSummary {
  return {
    id: plan.id,
    name: plan.name,
    weeks: plan.weeks.length,
    trainingDays: plan.weeks.reduce((n, w) => n + w.days.filter((d) => d.rest !== true).length, 0),
    activeLogs,
    updatedAt: plan.updatedAt,
  };
}

export function createPlanService(storage: StorageProvider) {
  return {
    get: (id: string) => storage.getPlan(id),
    async list(): Promise<PlanSummary[]> {
      const [plans, logs] = await Promise.all([storage.listPlans(), storage.listLogs()]);
      return plans
        .map((p) => summarise(p, logs.filter((l) => l.planId === p.id && l.status === 'active').length))
        .sort((a, b) => a.name.localeCompare(b.name));
    },
    async countLogs(planId: string): Promise<number> {
      return (await storage.listLogs()).filter((l) => l.planId === planId).length;
    },
    /** Stamps `updatedAt`, which sync uses for conflict handling. */
    save: (plan: Plan) => storage.savePlan({ ...plan, updatedAt: new Date().toISOString() }),
    async createBlank(): Promise<Plan> {
      const plan = blankPlan();
      await storage.savePlan(plan);
      return plan;
    },
    async duplicate(id: string): Promise<Plan | undefined> {
      const plan = await storage.getPlan(id);
      if (!plan) return undefined;
      const copy = duplicatePlan(plan);
      await storage.savePlan(copy);
      return copy;
    },
    /** Logs scheduled from the plan keep their own copy, so they are left alone. */
    remove: (id: string) => storage.deletePlan(id),
    async importPlan(plan: Plan, mode: ImportMode): Promise<Plan> {
      const saved =
        mode === 'copy' ? { ...assignPlanIds(structuredClone(plan), newId, true), updatedAt: new Date().toISOString() } : plan;
      await storage.savePlan(saved);
      return saved;
    },
    /** Does nothing if the sample is already there, so edits to it are never overwritten. */
    async loadSample(): Promise<void> {
      const parsed = parseFile(sampleText);
      if (!parsed.ok || parsed.type !== 'training-plan') throw new Error('Sample plan is invalid');
      if (!(await storage.getPlan(parsed.value.id))) await storage.savePlan(parsed.value);
    },
  };
}
