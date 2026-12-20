import type { Locator, Page } from '@playwright/test';

/**
 * Clicks an action from an action bar: directly when it fits on the row, otherwise through the "⋯" menu.
 * Dialog buttons are not part of the bar, so this never clicks the wrong "Delete".
 */
export async function act(page: Page, name: string, bar?: Locator): Promise<void> {
  const row = (bar ?? page.locator('.actionbar-row')).first();
  const direct = row.getByRole('button', { name, exact: true }).or(row.getByRole('link', { name, exact: true }));
  if ((await direct.count()) > 0) {
    await direct.first().click();
    return;
  }
  await row.getByRole('button', { name: 'More actions' }).click();
  await page.getByRole('menuitem', { name, exact: true }).click();
}
