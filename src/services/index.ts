import { LocalProvider } from '../storage/LocalProvider';
import { createLogService } from './logService';
import { createPlanService } from './planService';

export type { PlanSummary } from './planService';
export type { LogSummary } from './logService';
export const storage = new LocalProvider();
export const planService = createPlanService(storage);
export const logService = createLogService(storage);
import { createSettingsService } from './settingsService';
export const settingsService = createSettingsService(storage);
