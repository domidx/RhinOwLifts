import { describe, expect, it } from 'vitest';
import { DriveError, DriveProvider } from '../../src/storage/DriveProvider';

interface Call {
  url: string;
  init: RequestInit;
}
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });

function setup(...responses: (Response | Error)[]) {
  const calls: Call[] = [];
  let tokens = 0;
  const doFetch = (async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    const next = responses.shift();
    if (next instanceof Error) throw next;
    return next ?? json({});
  }) as typeof fetch;
  return { calls, drive: new DriveProvider(async () => `token-${++tokens}`, doFetch) };
}

const header = (c: Call, name: string) => (c.init.headers as Record<string, string>)[name];

describe('DriveProvider requests', () => {
  it('lists only the appDataFolder, following pages', async () => {
    const { drive, calls } = setup(json({ files: [{ id: 'a', name: 'plan-1.json', modifiedTime: 't1' }], nextPageToken: 'next' }), json({ files: [{ id: 'b', name: 'log-1.json', modifiedTime: 't2' }] }));
    expect((await drive.list()).map((f) => f.id)).toEqual(['a', 'b']);
    const url = new URL(calls[0]!.url);
    expect(url.origin + url.pathname).toBe('https://www.googleapis.com/drive/v3/files');
    expect(url.searchParams.get('spaces')).toBe('appDataFolder');
    expect(url.searchParams.get('fields')).toContain('modifiedTime');
    expect(new URL(calls[1]!.url).searchParams.get('pageToken')).toBe('next');
    expect(header(calls[0]!, 'Authorization')).toBe('Bearer token-1');
  });
  it('creates a file in the appDataFolder with a multipart upload', async () => {
    const { drive, calls } = setup(json({ id: 'n', name: 'plan-1.json', modifiedTime: 't' }));
    expect(await drive.create('plan-1.json', '{"a":1}')).toMatchObject({ id: 'n' });
    const c = calls[0]!;
    expect(c.init.method).toBe('POST');
    expect(c.url).toContain('https://www.googleapis.com/upload/drive/v3/files?uploadType=multipart');
    expect(header(c, 'Content-Type')).toMatch(/^multipart\/related; boundary=/);
    const body = String(c.init.body);
    expect(body).toContain('"parents":["appDataFolder"]');
    expect(body).toContain('"name":"plan-1.json"');
    expect(body).toContain('{"a":1}');
  });
  it('updates, reads, checks the modified time and deletes', async () => {
    const { drive, calls } = setup(json({ id: 'x', name: 'n', modifiedTime: 't' }), new Response('{"hello":1}'), json({ modifiedTime: 'tm' }), json({}, 404), new Response(null, { status: 204 }), json({}, 404));
    await drive.update('x', '{}');
    expect(calls[0]).toMatchObject({ init: { method: 'PATCH' } });
    expect(calls[0]!.url).toContain('/upload/drive/v3/files/x?uploadType=media');
    expect(await drive.read('x')).toBe('{"hello":1}');
    expect(calls[1]!.url).toBe('https://www.googleapis.com/drive/v3/files/x?alt=media');
    expect(await drive.modifiedTime('x')).toBe('tm');
    expect(await drive.modifiedTime('x')).toBeUndefined();
    await drive.remove('x');
    await drive.remove('x'); // already gone is fine
  });
  it('asks for a fresh token and retries once after a 401', async () => {
    const { drive, calls } = setup(json({ error: { status: 'UNAUTHENTICATED' } }, 401), json({ files: [] }));
    await drive.list();
    expect(calls.map((c) => header(c, 'Authorization'))).toEqual(['Bearer token-1', 'Bearer token-2']);
  });
});

describe('DriveProvider errors', () => {
  const kind = async (res: Response | Error) => {
    const { drive } = setup(res, res);
    try {
      await drive.list();
    } catch (e) {
      return (e as DriveError).kind;
    }
  };
  it('classifies failures so the status can say what is wrong', async () => {
    expect(await kind(new TypeError('Failed to fetch'))).toBe('network');
    expect(await kind(json({ error: {} }, 401))).toBe('auth');
    expect(await kind(json({ error: { errors: [{ reason: 'userRateLimitExceeded' }] } }, 403))).toBe('rate');
    expect(await kind(json({ error: {} }, 429))).toBe('rate');
    expect(await kind(json({ error: { errors: [{ reason: 'storageQuotaExceeded' }] } }, 403))).toBe('quota');
    expect(await kind(json({ error: { errors: [{ reason: 'insufficientPermissions' }] } }, 403))).toBe('forbidden');
    expect(await kind(json({}, 503))).toBe('server');
    expect(await kind(json({}, 400))).toBe('client');
  });
  it('writes plain messages', async () => {
    const { drive } = setup(json({ error: { errors: [{ reason: 'storageQuotaExceeded' }] } }, 403));
    await expect(drive.list()).rejects.toThrow(/quota/);
  });
});
