import { readFileSync, writeFileSync } from 'node:fs';
import { devices, expect, test, type Page } from '@playwright/test';
import sample from '../../src/domain/schemas/sample-plan.json' with { type: 'json' };

const SHOTS = process.env.SHOTS_DIR;
const shot = async (page: Page, name: string) => {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
};
const noOverflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
const saved = (page: Page) => expect(page.getByRole('status').filter({ hasText: 'All changes saved' })).toBeVisible();

async function buildPlan(page: Page) {
  await page.goto('./#/plans');
  await page.getByRole('button', { name: 'New plan' }).click();
  await page.getByLabel('Name', { exact: true }).fill('My plan');
  await page.getByRole('button', { name: 'Add week' }).click();
  await page.getByRole('link', { name: /Week 1/ }).click();
  await page.getByRole('button', { name: 'Day 1: Empty' }).click();
  await page.getByRole('button', { name: 'Add training day' }).click();
  await page.getByRole('link', { name: 'Open day' }).click();
  // A day with no exercise is invalid, so it must not be saved yet.
  await expect(page.getByRole('status').filter({ hasText: 'Not saved yet' })).toBeVisible();
  await page.getByLabel('Exercise name').fill('Back squat');
  await page.getByRole('button', { name: 'Create and add' }).click();
  await page.getByRole('link', { name: /A\. Back squat/ }).click();
  await page.getByRole('textbox', { name: 'Number of sets' }).fill('5');
  await page.getByLabel('Weight (kg): Type').selectOption('single');
  await page.getByRole('textbox', { name: 'Weight (kg)', exact: true }).fill('102.5');
  await expect(page.getByText('5 × 5 @ 102.5 kg').first()).toBeVisible();
  await saved(page);
}

test('builds a plan in the editor, exports it and imports it again', async ({ page }) => {
  await buildPlan(page);
  await shot(page, 'mobile-entry');
  await page.getByRole('link', { name: 'Plans', exact: true }).first().click();
  await expect(page.getByRole('heading', { name: 'My plan' })).toBeVisible();
  await expect(page.getByText('1 week · 1 training day')).toBeVisible();

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Export', exact: true }).click(),
  ]);
  expect(download.suggestedFilename()).toBe('My plan.plan.json');
  const path = (await download.path())!;
  const file = JSON.parse(readFileSync(path, 'utf8'));
  expect(file).toMatchObject({ schemaVersion: 1, type: 'training-plan', name: 'My plan' });
  expect(file.weeks[0].days[0].exercises[0].sets).toEqual([{ type: 'work', count: 5, reps: 5, weightKg: 102.5 }]);

  await page.getByRole('button', { name: 'Import', exact: true }).click();
  const panel = page.getByRole('region', { name: 'Import a file' });
  await panel.locator('input[type=file]').setInputFiles(path);
  await expect(panel.getByText('"My plan": 1 week, 1 training day')).toBeVisible();
  await panel.getByLabel('Import as a copy').check();
  await panel.getByRole('button', { name: 'Import', exact: true }).click();
  await expect(panel.getByText('Imported "My plan".')).toBeVisible();
  await expect(page.getByRole('heading', { name: 'My plan' })).toHaveCount(2);
  expect(await noOverflow(page)).toBe(true);
});

test('names the path of an invalid file and saves nothing', async ({ page }, info) => {
  const bad = structuredClone(sample) as unknown as { weeks: { days: { exercises?: { sets: { reps: unknown }[] }[] }[] }[] };
  bad.weeks[0]!.days[0]!.exercises![1]!.sets[0]!.reps = 'five';
  const path = info.outputPath('bad.json');
  writeFileSync(path, JSON.stringify(bad));
  await page.goto('./#/plans');
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  await page.locator('input[type=file]').setInputFiles(path);
  await expect(page.getByRole('alert')).toContainText(
    'weeks[0].days[0].exercises[1].sets[0].reps: expected an integer, a range or an array of integers',
  );
  await expect(page.getByText('No plans yet.')).toBeVisible();

  await page.getByLabel('Or paste JSON').fill(JSON.stringify({ ...sample, schemaVersion: 99 }));
  await page.getByRole('button', { name: 'Check' }).click();
  await expect(page.getByRole('alert')).toContainText('Update the app');
});

test('shows the sample plan and duplicates a week with adjustment', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('button', { name: 'Load sample plan' }).click();
  await page.getByRole('link', { name: 'Plans', exact: true }).first().click();
  await page.getByRole('heading', { name: 'Sample 3-day strength plan' }).getByRole('link').click();
  await expect(page.getByText('Deload', { exact: true })).toBeVisible();
  await page.evaluate(() => document.querySelectorAll('details').forEach((d) => (d.open = true)));
  await expect(page.getByText('Back squat: 5 × 5 @ 102.5 kg')).toBeVisible();
  await expect(page.getByText('Clean & jerk: 5 × (1+1) @ 65 kg')).toBeVisible();
  await expect(page.getByText('Front squat: 3–4 × 5 @ 87.5 kg')).toBeVisible();
  await expect(page.getByText('One-arm dumbbell row: 3 × 8–12 each side')).toBeVisible();
  await expect(page.getByText('1 × 1 @ 147.5–150 kg')).toBeVisible();

  await page.getByRole('link', { name: 'Edit' }).click();
  await page.getByRole('button', { name: 'Duplicate with adjustment: Week 1' }).click();
  await page.getByLabel('Amount (negative to decrease)').fill('5');
  await page.getByRole('button', { name: 'Apply' }).click();
  await expect(page.getByText('Week 1 (copy)')).toBeVisible();
  await saved(page);

  await page.reload();
  await page.getByRole('link', { name: /Week 1 \(copy\)/ }).click();
  await page.getByRole('button', { name: 'Day 1: Day 1' }).click();
  await page.getByRole('link', { name: 'Open day' }).click();
  await page.getByRole('link', { name: /B\. Back squat/ }).click();
  await expect(page.getByText('5 × 5 @ 107.5 kg').first()).toBeVisible();
});

test('does not save an invalid change and offers undo for a deletion', async ({ page }) => {
  await buildPlan(page);
  await page.getByRole('textbox', { name: 'Number of sets' }).fill('0');
  await expect(page.getByRole('status').filter({ hasText: 'Not saved yet' })).toBeVisible();
  await expect(page.getByLabel('Problems')).toContainText('My plan'.length ? 'Back squat' : '');
  await page.getByRole('textbox', { name: 'Number of sets' }).fill('4');
  await saved(page);

  await page.getByRole('link', { name: 'My plan', exact: true }).click();
  await page.getByRole('button', { name: 'Remove Week 1' }).click();
  await expect(page.getByText('Deleted.')).toBeVisible();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByRole('link', { name: /Week 1/ })).toBeVisible();
});

test.describe('phone layout', () => {
  test('keeps tabs at the bottom and avoids sideways scrolling', async ({ page }) => {
    await buildPlan(page);
    expect(await noOverflow(page)).toBe(true);
    await page.goto('./#/plans');
    const tabs = (await page.locator('nav.tabs').boundingBox())!;
    const height = page.viewportSize()!.height;
    expect(tabs.y + tabs.height).toBeGreaterThanOrEqual(height - 1);
    expect(tabs.width).toBeGreaterThan(300);
    await shot(page, 'mobile-plans');
  });
});

test.describe('desktop layout', () => {
  test.use({
    viewport: { width: 1280, height: 800 },
    isMobile: false,
    hasTouch: false,
    userAgent: devices['Desktop Chrome'].userAgent,
  });

  test('shows a side rail and uses the width', async ({ page }) => {
    await page.goto('./');
    await page.getByRole('button', { name: 'Load sample plan' }).click();
    await page.getByRole('link', { name: 'Plans', exact: true }).click();
    const rail = (await page.locator('nav.tabs').boundingBox())!;
    expect(rail.x).toBe(0);
    expect(rail.width).toBeGreaterThan(200);
    expect(rail.width).toBeLessThan(300);
    expect(rail.height).toBeGreaterThan(700);
    await expect(page.getByText('RhinOwLifts', { exact: true }).first()).toBeVisible();
    const main = (await page.locator('main').boundingBox())!;
    expect(main.x).toBeGreaterThanOrEqual(rail.width);
    expect(await noOverflow(page)).toBe(true);
    await shot(page, 'desktop-plans');
    await page.getByRole('heading', { name: 'Sample 3-day strength plan' }).getByRole('link').click();
    await shot(page, 'desktop-detail');
    await page.getByRole('link', { name: 'Edit' }).click();
    await expect(page.locator('nav.tabs')).toBeVisible();
    await shot(page, 'desktop-editor');
    await page.getByRole('link', { name: /^Week 1\b/ }).click();
    await shot(page, 'desktop-week');
    expect(await noOverflow(page)).toBe(true);
  });
});
