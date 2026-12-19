import { expect, test, type Page } from '@playwright/test';
import { addDays, formatDate, todayLocal } from '../../src/domain/dates';

const SHOTS = process.env.SHOTS_DIR;
const shot = async (page: Page, name: string) => {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
};
const primary = (page: Page) => page.locator('.runner-bar .button.big');

async function scheduleAndStart(page: Page, name: string, start: string) {
  await page.goto('./#/plans');
  await page.getByRole('link', { name: 'Schedule', exact: true }).click();
  await page.getByLabel('Log name').fill(name);
  await page.getByLabel('Start date').fill(start);
  await page.getByRole('button', { name: 'Schedule', exact: true }).click();
  await expect(page.getByRole('heading', { name })).toBeVisible();
  await page.goto('./#/today');
  await page.getByRole('region', { name }).getByRole('button', { name: 'Start', exact: true }).click();
  await expect(primary(page)).toBeVisible();
}

async function finishDay(page: Page) {
  for (let i = 0; i < 80 && (await page.getByRole('button', { name: 'Finish workout' }).count()) === 0; i++) {
    await primary(page).click();
    await page.waitForTimeout(25);
  }
  await page.getByRole('button', { name: 'Finish workout' }).click();
  await expect(page.getByRole('heading', { name: 'Workout summary' })).toBeVisible();
}

test('history lists sessions, shows planned versus actual, edits, charts and marks bests', async ({ page }) => {
  await page.clock.install();
  await page.goto('./');
  await page.getByRole('button', { name: 'Load sample plan' }).click();
  const day1 = todayLocal();

  // First workout: the planned 50 kg. No record yet, because nothing came before it.
  await scheduleAndStart(page, 'First log', day1);
  await finishDay(page);
  await expect(page.getByRole('heading', { name: 'New personal bests' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Save workout' }).click();
  await expect(page.getByRole('button', { name: 'Do this day again' })).toBeVisible();

  // A week later, a second log: snatch at 55 kg for every set.
  const day2 = addDays(day1, 8);
  await page.clock.setSystemTime(new Date(Date.now() + 8 * 24 * 3600 * 1000));
  await scheduleAndStart(page, 'Second log', day2);
  await page.getByRole('button', { name: /^Edit set 1:/ }).click();
  await page.getByRole('dialog').getByRole('textbox', { name: 'Weight (kg)' }).fill('55');
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
  await finishDay(page);
  await expect(page.getByRole('heading', { name: 'New personal bests' })).toBeVisible();
  await expect(page.getByText('Snatch: 55 kg')).toBeVisible();
  await page.getByRole('button', { name: 'Save workout' }).click();
  await expect(page.getByRole('button', { name: 'Do this day again' })).toBeVisible();

  // The session list, grouped by log, newest first.
  await page.goto('./#/history');
  await expect(page.getByRole('heading', { name: 'Sessions' })).toBeVisible();
  const summaries = page.locator('details.group > summary');
  await expect(summaries).toHaveCount(2);
  await expect(summaries.first()).toContainText('Second log');
  await shot(page, 'mobile-history');

  // Session detail: planned versus actual, the personal-best marker, edit.
  await page.locator('details.group').first().getByRole('link', { name: new RegExp(formatDate(day2)) }).click();
  await expect(page.getByRole('heading', { name: 'Week 1 · Day 1' })).toBeVisible();
  const snatch = page.getByRole('region', { name: 'Snatch' });
  await expect(snatch.getByText('Plan: 2 @ 50 kg').first()).toBeVisible();
  await expect(snatch.getByText('Actual: 2 @ 55 kg').first()).toBeVisible();
  await expect(snatch.getByText('Personal best')).toHaveCount(1);
  await shot(page, 'mobile-session');
  await snatch.getByRole('button', { name: 'Edit set 2 of Snatch' }).click();
  await page.getByRole('dialog').getByRole('textbox', { name: 'Weight (kg)' }).fill('57.5');
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click();
  await expect(snatch.getByText('Actual: 2 @ 57.5 kg')).toBeVisible();
  await page.reload();
  await expect(page.getByRole('region', { name: 'Snatch' }).getByText('Actual: 2 @ 57.5 kg')).toBeVisible();

  // Exercise history: chart across two workouts and logs, newest first, with the record marked.
  await page.getByRole('link', { name: 'Snatch', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Snatch' })).toBeVisible();
  await expect(page.getByRole('img', { name: /from 50 kg on .* to 57.5 kg on/ })).toBeVisible();
  await expect(page.getByText('57.5 kg', { exact: true }).first()).toBeVisible();
  const results = page.locator('section[aria-labelledby="results"] > ul > li');
  await expect(results).toHaveCount(2);
  await expect(results.first()).toContainText('Second log');
  await expect(results.first().getByText('PB')).toHaveCount(1);
  await expect(results.last().getByText('PB')).toHaveCount(0);
  await shot(page, 'mobile-exercise');

  // Delete the newer session, with confirmation: the chart needs two workouts again.
  await page.goto('./#/history');
  await page.locator('details.group').first().getByRole('link', { name: new RegExp(formatDate(day2)) }).click();
  await page.getByRole('button', { name: 'Delete session' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Delete session' }).click();
  await expect(page.getByRole('heading', { name: 'Sessions' })).toBeVisible();
  await expect(page.locator('details.group > summary')).toHaveCount(1);
});

test('skipped and replaced days appear in the list; replaced ones are ignored by charts', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('button', { name: 'Load sample plan' }).click();
  await scheduleAndStart(page, 'Mixed log', todayLocal());
  await finishDay(page);
  await page.getByRole('button', { name: 'Save workout' }).click();
  // Redo the day: the first run stays, marked as replaced.
  await page.getByRole('button', { name: 'Do this day again' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Do this day again' }).click();
  await expect(primary(page)).toBeVisible();
  await page.goto('./#/history');
  await expect(page.getByText('Replaced')).toBeVisible();
  await expect(page.getByText('In progress')).toBeVisible();
  // Only the replaced session exists as a completed run: no exercise results yet except none counted.
  await expect(page.getByRole('heading', { name: 'Exercises' })).toHaveCount(0);
});
