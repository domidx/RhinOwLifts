import { act } from './actions';
import { expect, test, type Page } from '@playwright/test';
import { addDays, todayLocal } from '../../src/domain/dates';

const today = todayLocal();

async function logStartedAgo(page: Page, name: string, daysAgo: number) {
  await page.goto('./');
  await page.getByRole('button', { name: 'Load sample plan' }).click();
  await page.goto('./#/plans');
  await page.getByRole('link', { name: 'Schedule', exact: true }).click();
  await page.getByLabel('Log name').fill(name);
  await page.getByLabel('Start date').fill(addDays(today, -daysAgo));
  await page.getByRole('button', { name: 'Schedule', exact: true }).click();
  await expect(page.getByRole('heading', { name })).toBeVisible();
}

test('marks a past day as done on its planned date, without running it', async ({ page }) => {
  await logStartedAgo(page, 'Catch up', 14);
  await page.locator('a[href*="/days/"]').first().click();
  await page.getByRole('button', { name: 'Mark as done', exact: true }).click();
  const dialog = page.getByRole('dialog');
  await expect(dialog.getByLabel('Date done')).toHaveValue(addDays(today, -14));
  await dialog.getByRole('button', { name: 'Mark as done', exact: true }).click();
  await expect(page.getByText(/^Done /)).toBeVisible();
  await page.getByRole('link', { name: 'View session' }).click();
  await expect(page.getByLabel('Date done')).toHaveValue(addDays(today, -14));
  await page.getByLabel('Date done').fill(addDays(today, -13));
  await page.waitForTimeout(300);
  await page.reload();
  await expect(page.getByLabel('Date done')).toHaveValue(addDays(today, -13));
});

test('marks every due day as done from the log page', async ({ page }) => {
  await logStartedAgo(page, 'Bulk', 14);
  await act(page, 'Mark days done up to…');
  await page.getByRole('dialog').getByLabel('Date done').fill(today);
  await expect(page.getByRole('dialog').getByText(/planned days are recorded as done/)).toBeVisible();
  await page.getByRole('dialog').getByRole('button', { name: 'Mark as done', exact: true }).click();
  await expect(page.getByText(/days marked as done\./)).toBeVisible();
});

test('shows the progression of each exercise for a plan and a log', async ({ page }) => {
  await logStartedAgo(page, 'Progress', 7);
  await act(page, 'Exercise progression');
  await expect(page.getByRole('link', { name: 'Progression', exact: true })).toHaveAttribute('aria-current', 'page');
  const first = page.locator('details').first();
  await first.locator('summary').click();
  await expect(first.getByRole('columnheader', { name: 'Done' })).toBeVisible();
  await expect(first.locator('tbody tr').first()).toBeVisible();
  await page.goto('./#/plans');
  await page.getByRole('link', { name: /Sample/ }).first().click();
  await act(page, 'Exercise progression');
  await page.locator('details').first().locator('summary').click();
  await expect(page.getByRole('columnheader', { name: 'Prescribed' }).first()).toBeVisible();
});

test('edits one upcoming day of a log without changing the plan', async ({ page }) => {
  await logStartedAgo(page, 'Editable', -3);
  await page.locator('a[href*="/days/"]').first().click();
  await page.getByRole('link', { name: 'Edit day' }).click();
  await page.getByLabel('Day name').fill('Heavy day');
  await expect(page.getByRole('status')).toHaveText('Saved');
  await page.reload();
  await expect(page.getByLabel('Day name')).toHaveValue('Heavy day');
  await page.goto('./#/plans');
  await page.getByRole('link', { name: /Sample/ }).first().click();
  await expect(page.getByText('Heavy day')).toHaveCount(0);
});

test('shows sessions and planned days in a calendar', async ({ page }) => {
  await logStartedAgo(page, 'Cal', 3);
  await page.goto('./#/history/calendar');
  await expect(page.getByRole('heading', { name: 'Calendar', exact: true }).or(page.getByRole('navigation', { name: /Breadcrumb|Crumb/i }))).toBeVisible();
  const cell = page.getByRole('button', { name: new RegExp(`1 workout`) }).first();
  await expect(cell).toBeVisible();
  await cell.click();
  await expect(page.locator('#cal-day')).toBeVisible();
  await page.getByRole('button', { name: 'Next month' }).click();
  await page.getByRole('button', { name: 'Previous month' }).click();
});

