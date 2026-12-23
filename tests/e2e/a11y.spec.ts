import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from '@playwright/test';

// Automated WCAG 2.2 AA checks (contrast, names, roles) on every main screen, light and dark.
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

async function audit(page: Page, label: string) {
  const result = await new AxeBuilder({ page }).withTags(TAGS).analyze();
  const lines = result.violations.map((v) => `${v.id} (${v.impact}): ${v.nodes.map((n) => n.target.join(' ')).slice(0, 4).join(' | ')}`);
  expect(lines, `${label}\n${lines.join('\n')}`).toEqual([]);
}

for (const scheme of ['light', 'dark'] as const) {
  test(`has no detectable accessibility violations (${scheme})`, async ({ browser }, info) => {
    const context = await browser.newContext({ ...info.project.use, colorScheme: scheme });
    const page = await context.newPage();
    await page.goto('./');
    await page.getByRole('button', { name: 'Load sample plan' }).click();
    await page.waitForTimeout(300); // let the save reach IndexedDB
    await page.getByRole('link', { name: 'Plans', exact: true }).first().click();
    await expect(page.getByRole('heading', { name: 'Sample 3-day strength plan' })).toBeVisible();
    const planHref = await page.getByRole('link', { name: 'Open' }).first().getAttribute('href');
    await audit(page, 'plans');

    await page.getByRole('link', { name: 'Schedule', exact: true }).click();
    await audit(page, 'scheduler');
    await page.getByRole('button', { name: 'Schedule', exact: true }).click();
    await expect(page.getByRole('heading', { level: 2 }).first()).toBeVisible();
    await audit(page, 'log');

    for (const [hash, heading] of [
      ['#/today', 'Today'],
      ['#/history', 'History'],
      ['#/settings', 'Settings'],
      ['#/settings/data', 'Settings'],
      [planHref!, 'Plans'],
      [`${planHref}/edit`, 'Plans'],
      [`${planHref}/progression`, 'Plans'],
      ['#/history/calendar', 'History'],
    ] as const) {
      await page.goto(`./${hash.startsWith('#') ? hash : `#${hash.replace(/^#/, '')}`}`);
      await expect(page.getByRole('heading', { name: heading, exact: true, level: 1 })).toBeVisible();
      await audit(page, hash);
    }
    await context.close();
  });
}
