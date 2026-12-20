import { readFileSync } from 'node:fs';
import { act } from './actions';
import { expect, test, type Page } from '@playwright/test';

async function loadSample(page: Page) {
  await page.goto('./');
  await page.getByRole('button', { name: 'Load sample plan' }).click();
  await page.waitForTimeout(300); // let the save reach IndexedDB
}

test('shows the logo in the top bar', async ({ page }) => {
  await page.goto('./');
  const logo = page.locator('.header .logo');
  await expect(logo).toBeVisible();
  expect(await logo.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
});

test('exports a backup and restores it, replacing everything', async ({ page }, info) => {
  await loadSample(page);
  await page.goto('./#/settings/data');
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('button', { name: 'Export', exact: true }).click()]);
  expect(download.suggestedFilename()).toMatch(/^RhinOwLifts backup \d{4}-\d{2}-\d{2}\.backup\.json$/);
  const path = info.outputPath('backup.json');
  await download.saveAs(path);
  const file = JSON.parse(readFileSync(path, 'utf8'));
  expect(file).toMatchObject({ schemaVersion: 1, type: 'backup' });
  expect(file.plans).toHaveLength(1);

  // A second plan that is not in the backup disappears on Replace.
  await page.getByLabel('Or paste JSON').fill(JSON.stringify({ ...file.plans[0], id: 'other-plan', name: 'Other plan' }));
  await page.getByRole('button', { name: 'Check' }).click();
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  await expect(page.getByText('Imported "Other plan".')).toBeVisible();

  await page.locator('input[type=file]').setInputFiles(path);
  await expect(page.getByText('Backup: 1 plan and 0 training logs')).toBeVisible();
  await page.getByLabel('Replace everything on this device').check();
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  await expect(page.getByText('Restored 1 plan and 0 logs.')).toBeVisible();
  await page.goto('./#/plans');
  await expect(page.getByRole('heading', { name: 'Sample 3-day strength plan' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Other plan' })).toHaveCount(0);
});

test('reorders weeks by dragging the handle, and with the buttons', async ({ page }) => {
  await page.setViewportSize({ width: 412, height: 1800 }); // everything on screen, so mouse positions are real
  await loadSample(page);
  await page.getByRole('link', { name: 'Plans', exact: true }).first().click();
  await act(page, 'Edit');
  const weeks = page.locator('li.card', { has: page.getByRole('button', { name: 'Drag to reorder' }) });
  const names = () => weeks.locator('strong').evaluateAll((els) => els.map((e) => e.textContent?.trim() ?? '').filter(Boolean));
  await expect(weeks.first()).toBeVisible();
  const before = await names();
  expect(before.length).toBeGreaterThanOrEqual(3);

  const handle = weeks.first().getByRole('button', { name: 'Drag to reorder' });
  await weeks.first().scrollIntoViewIfNeeded();
  const from = (await handle.boundingBox())!;
  const target = (await weeks.nth(1).boundingBox())!;
  await page.mouse.move(from.x + from.width / 2, from.y + from.height / 2);
  await page.mouse.down();
  await page.mouse.move(from.x + from.width / 2, target.y + target.height * 0.9, { steps: 8 });
  await page.mouse.up();
  await expect.poll(async () => (await names())[0]).toBe(before[1]);

  await weeks.first().getByRole('button', { name: 'Move down' }).click();
  await expect.poll(names).toEqual(before);
});

test('refreshes unfinished days from the edited plan', async ({ page }) => {
  await loadSample(page);
  await page.getByRole('link', { name: 'Plans', exact: true }).first().click();
  await page.getByRole('link', { name: 'Schedule', exact: true }).click();
  await page.getByRole('button', { name: 'Schedule', exact: true }).click();
  await expect(page.getByRole('heading', { level: 2 }).first()).toBeVisible();
  await expect(page).toHaveURL(/#\/history\/logs\//);
  const logUrl = page.url();

  await page.getByRole('link', { name: 'Plans', exact: true }).first().click();
  await act(page, 'Edit');
  await page.getByLabel('Name').first().fill('Renamed in the plan');
  await page.waitForTimeout(700); // autosave
  await page.goto(logUrl);
  await act(page, 'Refresh from plan');
  await page.getByRole('dialog').getByRole('button', { name: 'Refresh from plan' }).click();
  await expect(page.getByRole('status').filter({ hasText: /updated from the plan|Already up to date/ })).toBeVisible();
});

test('keeps plan actions on one row and moves the rest into a menu', async ({ page }) => {
  await loadSample(page);
  await page.getByRole('link', { name: 'Plans', exact: true }).first().click();
  const row = page.locator('.actionbar-row').first();
  await expect(row.getByRole('button', { name: 'More actions' })).toBeVisible();
  const tops = await row.locator('> .button, > .actionbar-more').evaluateAll((els) => els.map((e) => Math.round(e.getBoundingClientRect().top)));
  expect(Math.max(...tops) - Math.min(...tops), JSON.stringify(tops)).toBeLessThanOrEqual(2); // one row

  const phoneCount = await row.locator('> .button').count();
  await row.getByRole('button', { name: 'More actions' }).click();
  const menu = page.getByRole('menu');
  await expect(menu.getByRole('menuitem', { name: 'Delete' })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);

  await page.setViewportSize({ width: 1200, height: 800 });
  await expect.poll(() => row.locator('> .button').count()).toBeGreaterThan(phoneCount); // more fit on a wide screen
});

test('links to the project on GitHub from Settings', async ({ page }) => {
  await page.goto('./#/settings');
  const link = page.getByRole('link', { name: /Project on GitHub/ });
  await expect(link).toHaveAttribute('href', /^https:\/\/github\.com\/[^/]+\/[^/]+$/);
  await expect(link).toHaveAttribute('rel', /noopener/);
});
