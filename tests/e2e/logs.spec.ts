import { readFileSync } from 'node:fs';
import { act } from './actions';
import { expect, test, type Page } from '@playwright/test';
import { addDays, formatDate, todayLocal } from '../../src/domain/dates';

const SHOTS = process.env.SHOTS_DIR;
const shot = async (page: Page, name: string) => {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
};
const noOverflow = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
const today = todayLocal();

async function openScheduler(page: Page) {
  await page.goto('./');
  await page.getByRole('button', { name: 'Load sample plan' }).click();
  await page.goto('./#/plans');
  await page.getByRole('link', { name: 'Schedule', exact: true }).click();
}

async function schedule(page: Page, name: string, start: string) {
  await openScheduler(page);
  await page.getByLabel('Log name').fill(name);
  await page.getByLabel('Start date').fill(start);
  await page.getByRole('button', { name: 'Schedule', exact: true }).click();
  await expect(page.getByRole('heading', { name })).toBeVisible();
}

async function scheduleMore(page: Page, name: string, start: string) {
  await page.goto('./#/plans');
  await page.getByRole('link', { name: 'Schedule', exact: true }).click();
  await page.getByLabel('Log name').fill(name);
  await page.getByLabel('Start date').fill(start);
  await page.getByRole('button', { name: 'Schedule', exact: true }).click();
  await expect(page.getByRole('heading', { name })).toBeVisible();
}

const reviewDates = (page: Page) => page.locator('.schedule strong').allTextContents();

test('reproduces the scheduling table of the specification', async ({ page }) => {
  await openScheduler(page);
  await expect(page.getByLabel('Log name')).toHaveValue('Sample 3-day strength plan');
  const cases: [string, string[]][] = [
    ['2027-01-04', ['Mon 4 Jan', 'Wed 6 Jan', 'Fri 8 Jan', 'Mon 11 Jan', 'Wed 13 Jan', 'Fri 15 Jan', 'Mon 18 Jan']],
    ['2027-01-05', ['Tue 5 Jan', 'Thu 7 Jan', 'Sat 9 Jan', 'Tue 12 Jan', 'Thu 14 Jan', 'Sat 16 Jan', 'Tue 19 Jan']],
    ['2027-01-06', ['Wed 6 Jan', 'Fri 8 Jan', 'Sun 10 Jan', 'Wed 13 Jan', 'Fri 15 Jan', 'Sun 17 Jan', 'Wed 20 Jan']],
  ];
  for (const [start, expected] of cases) {
    await page.getByLabel('Start date').fill(start);
    expect(await reviewDates(page)).toEqual(expected);
  }
  await page.getByLabel('Start date').fill('2027-01-04');
  await expect(page.getByText('Day 1 falls on a Monday.')).toBeVisible();
  expect(await noOverflow(page)).toBe(true);
  await shot(page, 'mobile-scheduler');
});

test('shows weekdays drifting when the week is 8 days', async ({ page }) => {
  await page.goto('./');
  await page.getByRole('button', { name: 'Load sample plan' }).click();
  await page.goto('./#/plans');
  await act(page, 'Edit');
  await page.getByRole('textbox', { name: 'Days in a training week' }).fill('8');
  await expect(page.getByRole('status').filter({ hasText: 'All changes saved' })).toBeVisible();
  await page.goto('./#/plans');
  await page.getByRole('link', { name: 'Schedule', exact: true }).click();
  await page.getByLabel('Start date').fill('2027-01-04');
  await expect(page.getByText('weekdays change from week to week')).toBeVisible();
  expect(await reviewDates(page)).toEqual(['Mon 4 Jan', 'Wed 6 Jan', 'Fri 8 Jan', 'Tue 12 Jan', 'Thu 14 Jan', 'Sat 16 Jan', 'Wed 20 Jan']);
});

test('lists several logs on Today, both when planned for the same day', async ({ page }) => {
  await schedule(page, 'Morning strength', today);
  await scheduleMore(page, 'Evening skill', today);
  await page.getByRole('link', { name: 'Today', exact: true }).click();
  for (const name of ['Morning strength', 'Evening skill']) {
    const card = page.getByRole('region', { name });
    await expect(card.getByText('Week 1 · Day 1')).toBeVisible();
    await expect(card.getByText('Today', { exact: true })).toBeVisible();
    await expect(card.getByRole('button', { name: 'Start' })).toBeVisible();
  }
  expect(await noOverflow(page)).toBe(true);
  await shot(page, 'mobile-today');
});

test('offers to shift the remaining days when starting late, and can keep the dates', async ({ page }) => {
  const planned = addDays(today, -2);
  await schedule(page, 'Shift me', planned);
  await scheduleMore(page, 'Keep me', planned);
  await page.getByRole('link', { name: 'Today', exact: true }).click();
  await expect(page.getByRole('region', { name: 'Shift me' }).getByText('Overdue by 2 days')).toBeVisible();

  await page.getByRole('region', { name: 'Keep me' }).getByRole('button', { name: 'Start' }).click();
  await expect(page.getByRole('dialog')).toContainText(`This day was planned for ${formatDate(planned)}. Shift the remaining days 2 days later?`);
  // Cancel starts nothing: the dialog closes and the day is still planned.
  await page.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(page).toHaveURL(/#\/today/);
  await expect(page.getByRole('region', { name: 'Keep me' }).getByText('Overdue by 2 days')).toBeVisible();
  await page.getByRole('region', { name: 'Keep me' }).getByRole('button', { name: 'Start' }).click();
  await page.getByRole('button', { name: 'Keep dates' }).click();
  await expect(page.getByRole('button', { name: 'Start rest' })).toBeVisible();

  await page.goto('./#/today');
  await expect(page.getByRole('region', { name: 'Workout in progress' })).toContainText('Keep me');
  await page.getByRole('region', { name: 'Shift me' }).getByRole('button', { name: 'Start' }).click();
  await page.getByRole('button', { name: 'Shift', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Start rest' })).toBeVisible();

  await page.goto('./#/history');
  await page.getByRole('link', { name: 'Shift me' }).click();
  await expect(page.getByRole('link', { name: `Day 1 · ${formatDate(planned)}` })).toBeVisible();
  await expect(page.getByRole('link', { name: `Day 2 · ${formatDate(addDays(planned, 4))}` })).toBeVisible();
  await page.goto('./#/history');
  await page.getByRole('link', { name: 'Keep me' }).click();
  await expect(page.getByRole('link', { name: `Day 2 · ${formatDate(addDays(planned, 2))}` })).toBeVisible();
  await shot(page, 'mobile-log');

  // A started day can be cancelled and goes back to planned.
  await page.goto('./#/today');
  await page.getByRole('region', { name: 'Workout in progress' }).first().getByRole('link', { name: 'Resume' }).click();
  await page.getByRole('button', { name: 'Discard workout' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Discard workout' }).click();
  await expect(page.getByRole('region', { name: 'Keep me' }).getByRole('button', { name: 'Start' })).toBeVisible();
});

test('skips a day with a note without moving other days', async ({ page }) => {
  await schedule(page, 'Skippy', today);
  await page.getByRole('link', { name: 'Today', exact: true }).click();
  await page.getByRole('region', { name: 'Skippy' }).getByRole('button', { name: 'Skip day' }).click();
  await page.getByLabel('Note (optional)').fill('Felt ill');
  await page.getByRole('dialog').getByRole('button', { name: 'Skip day' }).click();
  const card = page.getByRole('region', { name: 'Skippy' });
  await expect(card.getByText('Rest day')).toBeVisible();
  await expect(card.getByText(`Day 2, ${formatDate(addDays(today, 2))}`)).toBeVisible();

  await page.getByRole('link', { name: 'Skippy' }).click();
  await expect(page.getByText('Skipped', { exact: true })).toBeVisible();
  await expect(page.getByText('1 of 7 days done')).toBeVisible();
  await page.getByRole('link', { name: `Day 1 · ${formatDate(today)}` }).click();
  await expect(page.getByText('Felt ill')).toBeVisible();
  await expect(page.getByText('Back squat')).toBeVisible();
});

test('renames, shifts, exports, imports as a copy and deletes a log', async ({ page }) => {
  await schedule(page, 'Original', today);
  await act(page, 'Rename');
  await page.getByRole('dialog').getByLabel('Log name').fill('Renamed');
  await page.getByRole('dialog').getByRole('button', { name: 'Rename', exact: true }).click();
  await expect(page.getByRole('heading', { name: 'Renamed' })).toBeVisible();

  await act(page, 'Shift remaining days');
  await page.getByRole('textbox', { name: /Move by/ }).fill('-1');
  await page.getByRole('button', { name: 'Apply' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'days moved' })).toBeVisible();
  await page.getByRole('navigation', { name: 'Views' }).getByRole('link', { name: 'Weeks' }).click();
  await expect(page.getByRole('link', { name: `Day 1 · ${formatDate(addDays(today, -1))}` })).toBeVisible();

  const [download] = await Promise.all([
    page.waitForEvent('download'),
    act(page, 'Export'),
  ]);
  expect(download.suggestedFilename()).toBe('Renamed.log.json');
  const path = (await download.path())!;
  expect(JSON.parse(readFileSync(path, 'utf8'))).toMatchObject({ type: 'training-log', name: 'Renamed', schedule: expect.any(Array) });

  await page.goto('./#/plans');
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  const panel = page.getByRole('region', { name: 'Import a file' });
  await panel.locator('input[type=file]').setInputFiles(path);
  await expect(panel.getByText('Training log "Renamed": 0 of 7 days done')).toBeVisible();
  await panel.getByLabel('Import as a copy').check();
  await panel.getByRole('button', { name: 'Import', exact: true }).click();
  await expect(panel.getByText('Imported "Renamed".')).toBeVisible();

  await page.goto('./#/history');
  await expect(page.getByRole('link', { name: 'Renamed' })).toHaveCount(2);
  await page.getByRole('link', { name: 'Renamed' }).first().click();
  await act(page, 'Mark completed');
  await expect(page.getByText('Completed', { exact: true })).toBeVisible();
  await act(page, 'Delete');
  await expect(page.getByRole('dialog')).toContainText('and its 0 sessions will be deleted');
  await page.getByRole('dialog').getByRole('button', { name: 'Delete' }).click();
  await expect(page.getByRole('link', { name: 'Renamed' })).toHaveCount(1);
});

test('plan editor says when logs exist for the plan', async ({ page }) => {
  await schedule(page, 'Existing', today);
  await page.goto('./#/plans');
  await act(page, 'Edit');
  await expect(page.getByText('1 training log was scheduled from this plan')).toBeVisible();
  await expect(page.getByText('1 active log')).toHaveCount(0);
  await page.goto('./#/plans');
  await expect(page.getByText('1 active log')).toBeVisible();
});

test.describe('desktop layout', () => {
  test.use({ viewport: { width: 1280, height: 800 }, isMobile: false, hasTouch: false });

  test('Today and the log use the width', async ({ page }) => {
    await schedule(page, 'Desktop log', today);
    expect(await noOverflow(page)).toBe(true);
    await shot(page, 'desktop-log');
    await page.getByRole('link', { name: 'Today', exact: true }).click();
    await shot(page, 'desktop-today');
    expect(await noOverflow(page)).toBe(true);
  });
});
