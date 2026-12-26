import type { Locator, Page } from '@playwright/test';

/**
 * Clicks an action from an action bar: directly when it fits on the row, otherwise through the "⋯" menu.
 * Dialog buttons are not part of the bar, so this never clicks the wrong "Delete".
 * On a log or plan screen the actions are on its "Manage" tab and the views are tabs.
 */
export async function act(page: Page, name: string, bar?: Locator): Promise<void> {
  const views = page.getByRole('navigation', { name: 'Views' });
  // Decided by the address, which changes at once; the screen being left may still be showing its own buttons.
  if (!bar && /#\/(plans|history\/logs)\/[^/]+(\/(manage|progression|load))?$/.test(page.url())) {
    const tab = { 'Weekly load': 'Load', 'Exercise progression': 'Progression' }[name];
    await views.getByRole('link', { name: tab ?? 'Manage', exact: true }).click();
    if (!tab) await page.locator('.manage').getByRole('button', { name, exact: true }).or(page.locator('.manage').getByRole('link', { name, exact: true })).click();
    return;
  }
  const row = (bar ?? page.locator('.actionbar-row')).first();
  const direct = row.getByRole('button', { name, exact: true }).or(row.getByRole('link', { name, exact: true }));
  if ((await direct.count()) > 0) {
    await direct.first().click();
    return;
  }
  await row.getByRole('button', { name: 'More actions' }).click();
  await page.getByRole('menuitem', { name, exact: true }).click();
}
