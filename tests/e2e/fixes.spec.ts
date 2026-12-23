import { expect, test, type Page } from '@playwright/test';
import { writeFileSync } from 'node:fs';
import { todayLocal } from '../../src/domain/dates';

async function startDay1(page: Page) {
  await page.goto('./');
  await page.getByRole('button', { name: 'Load sample plan' }).click();
  await page.goto('./#/plans');
  await page.getByRole('link', { name: 'Schedule', exact: true }).click();
  await page.getByLabel('Start date').fill(todayLocal());
  await page.getByRole('button', { name: 'Schedule', exact: true }).click();
  await page.getByRole('link', { name: 'Today', exact: true }).click();
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await expect(page.getByRole('timer')).toBeVisible();
}

test('a weight can be emptied and typed again during a workout', async ({ page }) => {
  await startDay1(page);
  const weight = page.getByRole('textbox', { name: 'Weight (kg)' });
  await weight.click();
  await weight.press('End');
  for (let i = 0; i < 5; i += 1) await weight.press('Backspace');
  await expect(weight).toHaveValue(''); // it does not snap back to the planned weight while being retyped
  await weight.pressSequentially('47.5');
  await expect(weight).toHaveValue('47.5');
  await weight.fill('');
  await weight.blur();
  await expect(weight).toHaveValue('50'); // left empty: the planned weight, which is what gets recorded
  await expect(page.locator('.sets')).not.toContainText('NaN');
});

test('a link to something deleted says so instead of showing a blank page', async ({ page }) => {
  for (const [hash, message] of [
    ['history/logs/gone', 'This training log does not exist.'],
    ['history/logs/gone/days/x', 'This training log does not exist.'],
    ['history/sessions/gone', 'This session does not exist.'],
    ['plans/gone', 'This plan does not exist.'],
    ['plans/gone/schedule', 'This plan does not exist.'],
    ['session/gone', 'This workout does not exist.'],
  ]) {
    await page.goto(`./#/${hash}`);
    await expect(page.getByRole('alert')).toHaveText(message!);
  }
});

test('settings restored from a backup survive the next change', async ({ page }, info) => {
  const path = info.outputPath('b.backup.json');
  const settings = { weightStepKg: 5, updatedAt: '2027-01-01T00:00:00Z' };
  writeFileSync(path, JSON.stringify({ schemaVersion: 1, type: 'backup', plans: [], logs: [], settings }));
  await page.goto('./#/settings');
  await page.getByRole('link', { name: 'Import and export' }).click();
  await page.locator('input[type=file]').setInputFiles(path);
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  await expect(page.getByText(/^Restored/)).toBeVisible();
  await page.getByRole('link', { name: 'Settings', exact: true }).click();
  await page.getByRole('checkbox', { name: 'Beeps during rest' }).uncheck();
  await page.waitForTimeout(200);
  await page.reload();
  await expect(page.getByRole('textbox', { name: 'Weight step (kg)' })).toHaveValue('5');
});
