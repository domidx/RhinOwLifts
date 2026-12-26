import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';
import { todayLocal } from '../../src/domain/dates';
import { act } from './actions';

const today = todayLocal();
const SHOTS = process.env.SHOTS_DIR;
const shot = async (page: Page, name: string, fullPage = true) => {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage });
};

async function schedule(page: Page) {
  await page.goto('./');
  await page.getByRole('button', { name: 'Load sample plan' }).click();
  await expect(page.getByText('Sample plan loaded')).toBeVisible();
  await page.goto('./#/plans');
  await page.getByRole('link', { name: 'Schedule', exact: true }).click();
  await page.getByLabel('Log name').fill('V12');
  await page.getByLabel('Start date').fill(today);
  await page.getByRole('button', { name: 'Schedule' }).last().click();
  await expect(page.getByRole('heading', { name: 'V12' })).toBeVisible();
  await page.goto('./#/today');
}

const accessible = async (page: Page) =>
  expect((await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).disableRules(['label-content-name-mismatch']).analyze()).violations).toEqual([]);

test('Today lists the exercises and the workout shows the plates, with undo for a skip', async ({ page }) => {
  await schedule(page);
  const card = page.getByRole('region', { name: 'V12' });
  await expect(card.getByText('A. Snatch')).toBeVisible();
  await expect(card.getByText('5 × 5 @ 102.5 kg')).toBeVisible();
  // The numbers can be changed before starting, and are still there after leaving the tab.
  await card.getByRole('textbox', { name: 'Snatch: kg' }).fill('52.5');
  await page.goto('./#/plans');
  await page.goto('./#/today');
  await expect(card.getByRole('textbox', { name: 'Snatch: kg' })).toHaveValue('52.5');
  await card.getByRole('button', { name: 'Reset to defaults' }).click();
  await expect(card.getByRole('textbox', { name: 'Snatch: kg' })).toHaveValue('50');
  await card.getByRole('textbox', { name: 'Back squat: kg' }).fill('105');
  await card.getByRole('textbox', { name: 'Back squat: Sets' }).fill('4');
  // − and + as in the workout, with the plates for the weight shown before starting.
  const squat = card.getByRole('group', { name: 'Back squat', exact: true });
  await expect(card.getByText('Per side: 25 + 15 + 2.5')).toBeVisible();
  await squat.getByRole('button', { name: 'Back squat: kg +' }).click();
  await expect(card.getByRole('textbox', { name: 'Back squat: kg' })).toHaveValue('107.5');
  await squat.getByRole('button', { name: 'Back squat: kg −' }).click();
  await expect(card.getByRole('textbox', { name: 'Back squat: kg' })).toHaveValue('105');
  await shot(page, 'today');
  await accessible(page);

  await page.getByRole('button', { name: 'Start', exact: true }).click();
  const plates = page.getByRole('group', { name: 'Plates' });
  await expect(plates).toContainText('Per side: 15');
  await page.getByRole('button', { name: /^B\. Back squat/ }).click();
  await expect(plates).toContainText('Per side: 25 + 15 + 2.5');
  await shot(page, 'runner', false);
  await accessible(page);

  // Changing the weight says what to change on the bar, beside the controls.
  await page.getByRole('button', { name: 'Start rest' }).click();
  await page.getByRole('button', { name: 'Weight (kg) +' }).click();
  await expect(page.locator('.plates-line')).toContainText('(add 1.25)');

  await page.getByRole('button', { name: 'Skip exercise' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Exercise skipped' })).toBeVisible();
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByRole('button', { name: 'Skip exercise' })).toBeVisible();

  await page.getByRole('button', { name: /^Edit set 4/ }).click();
  await page.getByRole('button', { name: 'Remove set' }).click();
  await expect(page.getByRole('button', { name: /^Edit set 4/ })).toHaveCount(0);
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(page.getByRole('button', { name: /^Edit set 4/ })).toHaveCount(1);

  // An exercise without a barbell can hide them, and the choice is remembered.
  await page.getByRole('button', { name: 'Not a barbell exercise' }).click();
  await expect(plates).toHaveCount(0);
  // The screen updates before the write finishes; wait for it to reach the database before reloading.
  await expect
    .poll(() =>
      page.evaluate(async () => {
        const db = await new Promise<IDBDatabase>((resolve) => {
          const open = indexedDB.open((window as unknown as { dbName?: string }).dbName ?? 'rhinowlifts');
          open.onsuccess = () => resolve(open.result);
        });
        const all = await Promise.all(
          [...db.objectStoreNames].map(
            (name) =>
              new Promise<unknown>((resolve) => {
                const request = db.transaction(name).objectStore(name).getAll();
                request.onsuccess = () => resolve(request.result);
              }),
          ),
        );
        db.close();
        return JSON.stringify(all);
      }),
    )
    .toContain('"noBarExercises":["back squat"]');
  await page.reload();
  await page.getByRole('button', { name: 'Show plates' }).click();
  await expect(plates).toBeVisible();

  await page.goto('./#/settings');
  await page.getByLabel('Bar (kg)').fill('15');
  await page.getByRole('checkbox', { name: '25', exact: true }).uncheck();
  await shot(page, 'settings');
  await accessible(page);
  await page.goto('./#/today');
  await page.getByRole('link', { name: 'Resume' }).click();
  await expect(plates).toContainText('15 kg bar');
});

test('weekly load compares planned with done', async ({ page }) => {
  await schedule(page);
  await page.goto('./#/history');
  await page.getByRole('link', { name: /V12/ }).first().click();
  await act(page, 'Weekly load');
  const volume = page.getByRole('region', { name: 'Volume' });
  await expect(volume.getByRole('button', { name: /Week 2 \(deload\): planned .* kg, nothing done yet/ })).toBeVisible();
  await volume.getByRole('button', { name: /^Week 2/ }).click();
  await expect(volume.locator('.readout')).toContainText('Week 2');
  await page.getByLabel('Exercise').selectOption({ label: 'Back squat' });
  await shot(page, 'load');
  await accessible(page);
  await page.getByText('Show as a table').click();
  await expect(page.getByRole('row', { name: /Week 1/ })).toContainText('kg');

  await page.goto('./#/plans');
  await page.getByRole('link', { name: 'Sample 3-day strength plan' }).click();
  await act(page, 'Weekly load');
  await expect(page.getByRole('heading', { name: 'Volume' })).toBeVisible();
});

test('a backup is suggested after two weeks without one, and not again once made', async ({ page }) => {
  await page.clock.install({ time: new Date(Date.now() - 20 * 86_400_000) });
  await schedule(page);
  await page.getByRole('button', { name: 'Start', exact: true }).click();
  await page.getByRole('button', { name: 'Keep dates' }).click();
  await page.getByRole('button', { name: 'Start rest' }).click();
  await page.getByRole('button', { name: 'End workout' }).click();
  await page.getByRole('button', { name: 'Save workout' }).click();
  await expect(page).toHaveURL(/\/days\//);
  await expect(page.getByRole('heading', { name: 'Back up your training' })).toHaveCount(0);
  await page.clock.setSystemTime(new Date());
  await page.goto('./#/today');
  await page.reload();
  const reminder = page.getByRole('region', { name: 'Back up your training' });
  await expect(reminder).toBeVisible();
  await shot(page, 'reminder');
  const download = page.waitForEvent('download');
  await reminder.getByRole('button', { name: 'Export' }).click();
  await download;
  await expect(page.getByText('Backup made.')).toBeVisible();
  await page.reload();
  await expect(page.getByRole('heading', { name: 'Today' })).toBeVisible();
  await expect(reminder).toHaveCount(0);
});

test('a log and a plan have their views as tabs, and every action on the Manage tab', async ({ page }) => {
  await schedule(page);
  await page.goto('./#/history');
  await page.getByRole('link', { name: /V12/ }).first().click();
  const views = page.getByRole('navigation', { name: 'Views' });
  await expect(views.getByRole('link', { name: 'Weeks' })).toHaveAttribute('aria-current', 'page');
  await shot(page, 'log-weeks', false);
  await views.getByRole('link', { name: 'Manage' }).click();
  for (const name of ['Rename', 'Mark completed', 'Mark abandoned', 'Shift remaining days', 'Refresh from plan', 'Export', 'Delete'])
    await expect(page.getByRole('button', { name, exact: true })).toBeVisible();
  await shot(page, 'log-manage');
  await accessible(page);
  // Back leaves the log instead of stepping through its tabs.
  await page.goBack();
  await expect(page).toHaveURL(/#\/history$/);

  await page.goto('./#/plans');
  await page.getByRole('link', { name: 'Sample 3-day strength plan' }).click();
  await expect(page.getByRole('region', { name: 'Week 1' })).toBeVisible();
  await shot(page, 'plan-weeks', false);
  await accessible(page);
  await views.getByRole('link', { name: 'Manage' }).click();
  await expect(page.getByRole('link', { name: 'Edit', exact: true })).toBeVisible();
  await shot(page, 'plan-manage', false);
  await views.getByRole('link', { name: 'Progression' }).click();
  await expect(page.getByRole('link', { name: 'Schedule', exact: true })).toBeVisible();
  await expect(page.getByText('Snatch')).toBeVisible();
  await shot(page, 'plan-progression', false);
});
