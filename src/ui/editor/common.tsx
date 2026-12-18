import type { Plan } from '../../domain/types';
import type { Update } from './usePlanDraft';

export interface Ctx {
  plan: Plan;
  update: Update;
}
