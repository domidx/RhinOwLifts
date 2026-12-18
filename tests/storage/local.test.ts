import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createPlanService } from '../../src/services/planService';
import { LocalProvider } from '../../src/storage/LocalProvider';

let storage: LocalProvider;
let n = 0;
beforeEach(() => {
  storage = new LocalProvider(`test-${++n}`);
});
afterEach(() => storage.close());

describe('LocalProvider', () => {
  it('loads the sample once and keeps later edits', async () => {
    const service = createPlanService(storage);
    await service.loadSample();
    const [summary] = await service.list();
    expect(summary).toMatchObject({ weeks: 3, trainingDays: 7 });

    const plan = (await storage.getPlan(summary!.id))!;
    await storage.savePlan({ ...plan, name: 'Mine' });
    await service.loadSample();
    expect((await service.list()).map((p) => p.name)).toEqual(['Mine']);

    await storage.deletePlan(plan.id);
    expect(await storage.listPlans()).toEqual([]);
  });

  it('keeps data after reopening', async () => {
    await storage.saveSettings({ ...(await storage.getSettings()), weightStepKg: 1.25 });
    await storage.close();
    expect((await storage.getSettings()).weightStepKg).toBe(1.25);
  });
});
