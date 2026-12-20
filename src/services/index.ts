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
import { GOOGLE_CLIENT_ID } from '../config/google';
import { parseRoute } from '../ui/route';
import { GoogleAuth } from '../sync/auth';
import { createSyncService } from '../sync/syncService';

export const auth = new GoogleAuth(GOOGLE_CLIENT_ID);
export const syncService = createSyncService({
  local: storage,
  auth,
  refresh: () => settingsService.reload(),
  busy: () => {
    const route = parseRoute(window.location.hash.replace(/^#\/?/, ''));
    return route.name === 'edit' ? { kind: 'plan', id: route.planId } : undefined;
  },
});
import { createBackupService } from './backupService';
export const backupService = createBackupService(storage, __APP_VERSION__);
