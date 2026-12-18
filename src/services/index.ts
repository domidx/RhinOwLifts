export type { PlanSummary } from './planService';
import { LocalProvider } from '../storage/LocalProvider';
import { createPlanService } from './planService';

export const storage = new LocalProvider();
export const planService = createPlanService(storage);
