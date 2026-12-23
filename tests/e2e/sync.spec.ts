import AxeBuilder from '@axe-core/playwright';
import { writeFileSync } from 'node:fs';
import { expect, test, type BrowserContext, type Page } from '@playwright/test';
import sample from '../../src/domain/schemas/sample-plan.json' with { type: 'json' };

// Google's sign-in script and Drive are replaced by stubs: a fake Google script in the page, and a fake
// Drive in this process that every browser context shares. Real Google is tested by hand on a phone.

interface FakeFile {
  id: string;
  name: string;
  text: string;
  modifiedTime: string;
}

class FakeDrive {
  files = new Map<string, FakeFile>();
  private n = 0;
  private clock = Date.parse('2030-01-01T00:00:00Z');
  private stamp = () => new Date((this.clock += 1000)).toISOString();

  async attach(context: BrowserContext, email: string) {
    await context.addInitScript((who) => {
      (window as unknown as { google: unknown }).google = {
        accounts: {
          oauth2: {
            initTokenClient: (c: { callback: (r: unknown) => void }) => ({
              requestAccessToken: () =>
                setTimeout(
                  () => c.callback({ access_token: `token-${who}`, expires_in: 3600, scope: 'openid email https://www.googleapis.com/auth/drive.appdata' }),
                  0,
                ),
            }),
            revoke: (_t: string, done?: () => void) => done?.(),
          },
        },
      };
    }, email);
    await context.route('https://www.googleapis.com/**', async (route) => {
      const req = route.request();
      const url = new URL(req.url());
      const json = (body: unknown, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
      const meta = (f: FakeFile) => ({ id: f.id, name: f.name, modifiedTime: f.modifiedTime });
      if (url.pathname === '/oauth2/v3/userinfo') return json({ email, name: 'Tester' });
      const id = url.pathname.split('/').pop()!;
      if (url.pathname === '/drive/v3/files') return json({ files: [...this.files.values()].map(meta) });
      if (url.pathname === '/upload/drive/v3/files' && req.method() === 'POST') {
        const body = req.postData() ?? '';
        const parts = body.split(/--rhinowlifts-[a-z0-9]+/).filter((p) => p.includes('Content-Type'));
        const body1 = (p: string) => p.slice(p.indexOf('\r\n\r\n') + 4).replace(/\r\n$/, '');
        const name = (JSON.parse(body1(parts[0]!)) as { name: string }).name;
        const f: FakeFile = { id: `f${++this.n}`, name, text: body1(parts[1]!), modifiedTime: this.stamp() };
        this.files.set(f.id, f);
        return json(meta(f));
      }
      const f = this.files.get(id);
      if (!f) return json({ error: { code: 404 } }, 404);
      if (req.method() === 'PATCH') {
        f.text = req.postData() ?? '';
        f.modifiedTime = this.stamp();
        return json(meta(f));
      }
      if (req.method() === 'DELETE') {
        this.files.delete(id);
        return route.fulfill({ status: 204 });
      }
      if (url.searchParams.get('alt') === 'media') return route.fulfill({ status: 200, contentType: 'application/json', body: f.text });
      return json({ modifiedTime: f.modifiedTime });
    });
  }

  names() {
    return [...this.files.values()].map((f) => f.name).sort();
  }
}

async function importPlan(page: Page, path: string) {
  await page.goto('./#/plans');
  await page.getByRole('button', { name: 'Import', exact: true }).click();
  const panel = page.getByRole('region', { name: 'Import a file' });
  await panel.locator('input[type=file]').setInputFiles(path);
  await panel.getByRole('button', { name: 'Import', exact: true }).click();
  await expect(panel.getByText(/^Imported/)).toBeVisible();
}

async function signIn(page: Page) {
  await page.goto('./#/settings');
  await page.getByRole('button', { name: 'Sign in with Google' }).click();
}

test('signs in, uploads, shows a second device the same plan and signs out', async ({ browser }, info) => {
  const drive = new FakeDrive();
  const path = info.outputPath('plan.json');
  writeFileSync(path, JSON.stringify({ ...sample, name: 'Synced plan' }));

  const a = await browser.newContext({ ...info.project.use });
  await drive.attach(a, 'me@example.com');
  const pa = await a.newPage();
  await importPlan(pa, path);
  await signIn(pa);
  await expect(pa.getByText('Signed in as me@example.com')).toBeVisible();
  await expect(pa.getByText(/^Last synced/)).toBeVisible();
  // The status pill sits on the burgundy header, in normal and in warning colours.
  const header = () => new AxeBuilder({ page: pa }).include('.header').withRules(['color-contrast']).analyze();
  expect((await header()).violations).toEqual([]);
  await pa.locator('.sync-pill').evaluate((el) => el.classList.add('warn'));
  expect((await header()).violations).toEqual([]);
  await pa.locator('.header').screenshot({ path: info.outputPath('header.png') });
  expect(drive.names().some((n) => n.startsWith('plan-'))).toBe(true);
  expect(JSON.stringify([...drive.files.values()])).not.toContain('token-');

  const b = await browser.newContext({ ...info.project.use });
  await drive.attach(b, 'me@example.com');
  const pb = await b.newPage();
  await signIn(pb);
  await expect(pb.getByText(/^Last synced/)).toBeVisible();
  await pb.goto('./#/plans');
  await expect(pb.getByRole('heading', { name: 'Synced plan' })).toBeVisible();

  // The account is remembered: a reload picks sync up again without a window.
  await pb.reload();
  await expect(pb.getByRole('status')).toBeVisible();
  await pb.getByRole('link', { name: 'Settings' }).click();
  await expect(pb.getByText('Signed in as me@example.com')).toBeVisible();

  await pb.getByRole('button', { name: 'Sign out' }).click();
  await pb.getByRole('button', { name: 'Sign out and clear this device' }).click();
  await expect(pb.getByRole('button', { name: 'Sign in with Google' })).toBeVisible();
  await pb.goto('./#/plans');
  await expect(pb.getByText('No plans yet.')).toBeVisible();
  expect(drive.names().some((n) => n.startsWith('plan-'))).toBe(true);
  await a.close();
  await b.close();
});

test('asks what to do when both sides have data, and merges them', async ({ browser }, info) => {
  const drive = new FakeDrive();
  const one = info.outputPath('one.json');
  const two = info.outputPath('two.json');
  writeFileSync(one, JSON.stringify({ ...sample, name: 'Plan one' }));
  writeFileSync(two, JSON.stringify({ ...sample, name: 'Plan two' }));

  const a = await browser.newContext({ ...info.project.use });
  await drive.attach(a, 'me@example.com');
  const pa = await a.newPage();
  await importPlan(pa, one);
  await signIn(pa);
  await expect(pa.getByText(/^Last synced/)).toBeVisible();

  const b = await browser.newContext({ ...info.project.use });
  await drive.attach(b, 'me@example.com');
  const pb = await b.newPage();
  await importPlan(pb, two);
  await signIn(pb);
  const dialog = pb.getByRole('dialog');
  await expect(dialog).toContainText('This device has 1 plans and logs, and your Drive has 1');
  await dialog.getByRole('button', { name: 'Merge both (recommended)' }).click();
  await expect(pb.getByText(/^Last synced/)).toBeVisible();
  await pb.goto('./#/plans');
  await expect(pb.getByRole('heading', { name: 'Plan one' })).toBeVisible();
  await expect(pb.getByRole('heading', { name: 'Plan two' })).toBeVisible();

  // Device A picks the second plan up with "Sync now".
  await pa.goto('./#/settings');
  await pa.getByRole('button', { name: 'Sync now' }).click();
  await pa.goto('./#/plans');
  await expect(pa.getByRole('heading', { name: 'Plan two' })).toBeVisible();
  await a.close();
  await b.close();
});

test('cancelling the first sign-in question leaves the device signed out', async ({ browser }, info) => {
  const drive = new FakeDrive();
  const one = info.outputPath('one.json');
  writeFileSync(one, JSON.stringify({ ...sample, name: 'Plan one' }));
  const a = await browser.newContext({ ...info.project.use });
  await drive.attach(a, 'me@example.com');
  const pa = await a.newPage();
  await importPlan(pa, one);
  await signIn(pa);
  await expect(pa.getByText(/^Last synced/)).toBeVisible();

  const b = await browser.newContext({ ...info.project.use });
  await drive.attach(b, 'me@example.com');
  const pb = await b.newPage();
  await importPlan(pb, one);
  await signIn(pb);
  await pb.getByRole('dialog').getByRole('button', { name: 'Cancel' }).click();
  await expect(pb.getByRole('button', { name: 'Sign in with Google' })).toBeVisible();
  await a.close();
  await b.close();
});
