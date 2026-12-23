import { expect, test, type Page } from '@playwright/test';
import { todayLocal } from '../../src/domain/dates';

const today = todayLocal();
const SHOTS = process.env.SHOTS_DIR;
const shot = async (page: Page, name: string) => {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
};

/** A stand-in for the Web Audio API that records when each tone is scheduled. */
const fakeAudio = () => {
  const w = window as unknown as Record<string, unknown>;
  w.__beeps = [] as { t: number; f: number }[];
  w.__stops = 0;
  w.__rhinowliftsAudio = () => ({
    currentTime: 0,
    state: 'running',
    destination: {},
    resume: () => Promise.resolve(),
    createOscillator: () => {
      const o = {
        frequency: { value: 0 },
        connect() {},
        start(t: number) {
          (w.__beeps as { t: number; f: number }[]).push({ t, f: o.frequency.value });
        },
        stop() {
          (w.__stops as number) += 1;
        },
        onended: null,
      };
      return o;
    },
    createGain: () => ({ gain: { setValueAtTime() {}, linearRampToValueAtTime() {} }, connect() {} }),
  });
};

async function startDay1(page: Page, name = 'Runner log') {
  await page.addInitScript(fakeAudio);
  await page.goto('./');
  await page.getByRole('button', { name: 'Load sample plan' }).click();
  await page.goto('./#/plans');
  await page.getByRole('link', { name: 'Schedule', exact: true }).click();
  await page.getByLabel('Log name').fill(name);
  await page.getByLabel('Start date').fill(today);
  await page.getByRole('button', { name: 'Schedule', exact: true }).click();
  await expect(page.getByRole('heading', { name })).toBeVisible();
  await page.getByRole('link', { name: 'Today', exact: true }).click();
  await page.getByRole('region', { name }).getByRole('button', { name: 'Start', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Start rest' })).toBeVisible();
}

const beeps = (page: Page) => page.evaluate(() => (window as unknown as { __beeps: { t: number; f: number }[] }).__beeps);
const timer = (page: Page) => page.getByRole('timer');
/** The big button keeps its place while its label changes between Start rest and Resting…. */
const primary = (page: Page) => page.locator('.runner-bar .button.big');

test('runs a whole day with one button and saves it', async ({ page }) => {
  await startDay1(page);
  await expect(timer(page)).toContainText('No rest running');

  // The first press starts a rest of 90 to 150 s (the plan default): beeps at both ends.
  await expect(primary(page)).toHaveText('Start rest');
  await primary(page).click();
  await expect(primary(page)).toHaveText('Resting…');
  await expect(timer(page)).not.toContainText('No rest running');
  await expect.poll(async () => (await beeps(page)).length).toBe(18);
  const first = await beeps(page);
  expect(first.filter((b) => b.f > 1000).map((b) => Math.round(b.t))).toEqual([90, 150]);
  expect(first.filter((b) => b.f < 1000).map((b) => Math.round(b.t)).slice(0, 4)).toEqual([60, 70, 80, 85]);
  await expect(page.getByText('Set 1 done')).toBeVisible();
  await shot(page, 'runner-phone');

  // Undo restores the set and the "no rest" state.
  await page.getByRole('button', { name: 'Undo' }).click();
  await expect(timer(page)).toContainText('No rest running');
  await expect(page.getByRole('button', { name: /^Edit set 1:.*to do/ })).toBeVisible();

  for (let i = 0; i < 80 && (await page.getByRole('button', { name: 'Finish workout' }).count()) === 0; i++) {
    await primary(page).click();
    await page.waitForTimeout(25);
  }
  await page.getByRole('button', { name: 'Finish workout' }).click();
  await expect(page.getByRole('heading', { name: 'Workout summary' })).toBeVisible();
  await page.getByRole('textbox', { name: 'Note' }).fill('Felt strong');
  await page.getByRole('button', { name: '8', exact: true }).click();
  await page.getByRole('button', { name: 'Save workout' }).click();
  await expect(page.getByText(/^Done on|Ran on/)).toBeVisible();
  await expect(page.getByText('Felt strong')).toBeVisible();
  await page.getByRole('button', { name: 'Do this day again' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Do this day again' }).click();
  await expect(page.getByRole('button', { name: 'Start rest' })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Edit set 1:.*to do/ })).toBeVisible();
});

test('keeps the rest running after a reload and resumes the workout', async ({ page }) => {
  await startDay1(page, 'Reload log');
  await primary(page).click();
  await expect(page.getByText('Set 1 done')).toBeVisible();
  await page.waitForTimeout(300); // the write to storage is asynchronous
  await page.reload();
  await expect(primary(page)).toHaveText('Resting…');
  await expect(timer(page)).not.toContainText('No rest running');
  await expect(page.getByRole('button', { name: /^Edit set 1:.*done/ })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Edit set 2:/ })).toHaveAttribute('aria-current', 'true');
});

test('shows Resting… until the countdown reaches zero, and the button works throughout', async ({ page }) => {
  await page.clock.install();
  await startDay1(page, 'Label log');
  await primary(page).click();
  await expect(primary(page)).toHaveText('Resting…');
  await page.clock.fastForward(100_000); // past the minimum (90 s), before the maximum (150 s)
  await expect(page.getByText('Ready when you are')).toBeVisible();
  await expect(primary(page)).toHaveText('Resting…');
  await page.clock.fastForward(60_000); // past the maximum
  await expect(page.getByText('Rest is over')).toBeVisible();
  await expect(primary(page)).toHaveText('Start rest');
  // Pressing during a rest still works: it marks the set done and restarts the rest.
  await primary(page).click();
  await expect(primary(page)).toHaveText('Resting…');
  await primary(page).click();
  await expect(page.getByRole('button', { name: /^Edit set 2:.*done/ })).toBeVisible();
  await expect(primary(page)).toHaveText('Resting…');
});

test('edits a weight for the remaining sets, adds a set and skips an exercise', async ({ page }) => {
  await startDay1(page, 'Edit log');
  await page.getByRole('button', { name: /^Edit set 2:/ }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByRole('textbox', { name: 'Weight (kg)' }).fill('55');
  await dialog.getByRole('checkbox', { name: 'Apply the weight to the remaining sets' }).check();
  await dialog.getByRole('button', { name: 'Close' }).click();
  await expect(page.getByRole('button', { name: /^Edit set 1: .*@ 50 kg/ })).toBeVisible();
  for (const n of [2, 3, 6]) await expect(page.getByRole('button', { name: new RegExp(`^Edit set ${n}: .*@ 55 kg`) })).toBeVisible();

  await page.getByRole('button', { name: 'Add set' }).click();
  await expect(page.getByRole('button', { name: /^Edit set 7:/ })).toBeVisible();

  await page.getByRole('button', { name: 'Skip exercise' }).click();
  await expect(page.getByRole('heading', { name: /^B\./ })).toBeVisible();
  await page.getByRole('button', { name: /^A\. Snatch/ }).click();
  await expect(page.getByRole('button', { name: 'Resume exercise' })).toBeVisible();
});

test('discards a workout after confirming', async ({ page }) => {
  await startDay1(page, 'Redo log');
  await page.getByRole('button', { name: 'Discard workout' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Discard workout' }).click();
  await expect(page.getByRole('region', { name: 'Redo log' }).getByRole('button', { name: 'Start', exact: true })).toBeVisible();
});

test('uses the theme setting', async ({ page }) => {
  await page.goto('./#/settings');
  await page.getByLabel('Theme').selectOption('dark');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.waitForTimeout(300); // let the save reach IndexedDB before reloading
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await page.getByLabel('Theme').selectOption('system');
  await expect(page.locator('html')).not.toHaveAttribute('data-theme');
});

test('notifies when the rest ends while the app is in the background (PWA-7)', async ({ page }) => {
  await page.addInitScript(() => {
    const w = window as unknown as { __notes: string[] };
    w.__notes = [];
    window.__rhinowliftsNotify = (title) => w.__notes.push(title);
  });
  await startDay1(page, 'Notify log');
  await page.goto('./#/settings');
  await page.getByLabel('Notify me when a rest ends in the background').check();
  await expect(page.getByLabel('Notify me when a rest ends in the background')).toBeChecked();
  await page.waitForTimeout(300);
  await page.goBack();
  await expect(primary(page)).toHaveText('Start rest');
  await primary(page).click();
  await page.clock.install();
  const hide = (state: 'hidden' | 'visible') =>
    page.evaluate((s) => {
      Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => s });
      document.dispatchEvent(new Event('visibilitychange'));
    }, state);
  const notes = () => page.evaluate(() => (window as unknown as { __notes: string[] }).__notes);
  await hide('hidden');
  await page.clock.fastForward(60_000);
  expect(await notes()).toEqual([]);
  await page.clock.fastForward(40_000);
  await expect.poll(notes).toEqual(['Rest is over']);
  // Coming back cancels anything still pending.
  await hide('visible');
});
