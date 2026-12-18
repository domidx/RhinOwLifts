import { rmSync, writeFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';

const MARKER = 'test-results-sw-marker';
test.afterEach(() => rmSync(MARKER, { force: true }));

function watchErrors(page: Page) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  return errors;
}

const serviceWorkerReady = (page: Page) =>
  page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    if (!navigator.serviceWorker.controller) {
      await new Promise((r) => navigator.serviceWorker.addEventListener('controllerchange', r));
    }
  });

test('loads the sample plan and works offline', async ({ page, context }) => {
  const errors = watchErrors(page);
  await page.goto('./');
  await page.getByRole('button', { name: 'Load sample plan' }).click();
  await expect(page.getByText('Sample plan loaded')).toBeVisible();

  // The first visit is not controlled by the worker until it is reloaded.
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await serviceWorkerReady(page);

  await context.setOffline(true);
  await page.reload();
  await expect(page.getByRole('status').filter({ hasText: 'Offline' })).toBeVisible();
  await page.getByRole('link', { name: 'Plans' }).click();
  await expect(page.getByRole('heading', { name: 'Sample 3-day strength plan' })).toBeVisible();
  await expect(page.getByText('3 weeks · 7 training days')).toBeVisible();
  expect(errors).toEqual([]);
});

test('has a manifest and icons under the sub-path', async ({ page, request }) => {
  await page.goto('./');
  const manifest = await (await request.get('manifest.webmanifest')).json();
  expect(manifest).toMatchObject({ start_url: './', scope: './', display: 'standalone' });
  for (const icon of manifest.icons) expect((await request.get(icon.src)).ok()).toBe(true);
  const cdp = await page.context().newCDPSession(page);
  await page.evaluate(() => navigator.serviceWorker.ready);
  const { installabilityErrors } = await cdp.send('Page.getInstallabilityErrors');
  // Headless test contexts are private windows, which can never install.
  expect(installabilityErrors.filter((e) => e.errorId !== 'in-incognito')).toEqual([]);
});

test('offers an update and reloads only when asked', async ({ page }) => {
  await page.goto('./');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.reload();
  await serviceWorkerReady(page);
  await page.evaluate(() => ((window as unknown as { stay: boolean }).stay = true));

  writeFileSync(MARKER, '\n// new deployment\n');
  await page.evaluate(async () => (await navigator.serviceWorker.getRegistration())!.update());
  await expect(page.getByText('Update available')).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { stay?: boolean }).stay)).toBe(true);

  await Promise.all([page.waitForEvent('load'), page.getByRole('button', { name: 'Reload' }).click()]);
  await expect(page.getByText('Update available')).toBeHidden();
});
