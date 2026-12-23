import type { Plan } from '../../domain/types';
import type { Update } from './usePlanDraft';

export interface Ctx {
  plan: Plan;
  update: Update;
  /** Where an entry is edited. Defaults to the plan editor; the log editor sets its own. */
  entryHref?: (entryId: string) => string;
  /** The exercise library link. Left out when editing a day of a log. */
  libraryHref?: string | null;
}
