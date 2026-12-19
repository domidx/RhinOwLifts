// Google Drive's hidden appDataFolder, spoken to over plain REST. No client library, no backend.

export interface RemoteFile {
  id: string;
  name: string;
  modifiedTime: string;
}

/** What sync needs from Drive. Tests provide an in-memory version. */
export interface RemoteStore {
  list(): Promise<RemoteFile[]>;
  read(id: string): Promise<string>;
  create(name: string, text: string): Promise<RemoteFile>;
  update(id: string, text: string): Promise<RemoteFile>;
  /** `undefined` when the file no longer exists. */
  modifiedTime(id: string): Promise<string | undefined>;
  remove(id: string): Promise<void>;
}

export type DriveErrorKind =
  /** No network, or Google could not be reached. */
  | 'network'
  /** The token is missing, expired or revoked. */
  | 'auth'
  /** Storage or daily quota used up. */
  | 'quota'
  /** Too many requests at the moment. */
  | 'rate'
  /** Access refused for another reason, for example the scope was not granted. */
  | 'forbidden'
  | 'server'
  | 'client';

export class DriveError extends Error {
  constructor(
    readonly kind: DriveErrorKind,
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = 'DriveError';
  }
}

const API = 'https://www.googleapis.com/drive/v3/files';
const UPLOAD = 'https://www.googleapis.com/upload/drive/v3/files';
const FIELDS = 'id,name,modifiedTime';

const QUOTA_REASONS = new Set(['storageQuotaExceeded', 'quotaExceeded', 'dailyLimitExceeded', 'dailyLimitExceededUnreg']);
const RATE_REASONS = new Set(['rateLimitExceeded', 'userRateLimitExceeded', 'sharingRateLimitExceeded']);

async function reason(res: Response): Promise<string | undefined> {
  try {
    const body = (await res.json()) as { error?: { errors?: { reason?: string }[]; status?: string } };
    return body.error?.errors?.[0]?.reason ?? body.error?.status;
  } catch {
    return undefined;
  }
}

/** Turns a failed response into a DriveError with a message the person can understand. */
export async function toError(res: Response): Promise<DriveError> {
  const why = await reason(res);
  if (res.status === 401) return new DriveError('auth', 'Google sign-in has expired.', 401);
  if (res.status === 429 || (res.status === 403 && why !== undefined && RATE_REASONS.has(why)))
    return new DriveError('rate', 'Google Drive is asking the app to slow down. Sync will try again shortly.', res.status);
  if (res.status === 403 && why !== undefined && QUOTA_REASONS.has(why))
    return new DriveError('quota', 'Google Drive reports that a storage or usage quota is used up.', 403);
  if (res.status === 403) return new DriveError('forbidden', 'Google refused access. Sign out and sign in again, and allow the app to use its Drive storage.', 403);
  if (res.status >= 500) return new DriveError('server', 'Google Drive is having problems. Sync will try again shortly.', res.status);
  return new DriveError('client', `Google Drive returned an error (${res.status}).`, res.status);
}

export class DriveProvider implements RemoteStore {
  constructor(
    /** Gives a valid access token, asking for a new one when needed. */
    private readonly token: () => Promise<string>,
    private readonly doFetch: typeof fetch = (input, init) => fetch(input, init),
    /** Called when Google refuses the token, so that the next token request gets a fresh one. */
    private readonly onUnauthorized?: () => void,
  ) {}

  private async request(url: string, init: RequestInit = {}, retried = false): Promise<Response> {
    const token = await this.token();
    let res: Response;
    try {
      res = await this.doFetch(url, { ...init, headers: { ...init.headers, Authorization: `Bearer ${token}` } });
    } catch {
      throw new DriveError('network', 'Could not reach Google.');
    }
    if (res.status === 401 && !retried) {
      this.onUnauthorized?.();
      return this.request(url, init, true);
    } // the token callback gets a fresh token
    if (!res.ok) throw await toError(res);
    return res;
  }

  async list(): Promise<RemoteFile[]> {
    const files: RemoteFile[] = [];
    let page: string | undefined;
    do {
      const q = new URLSearchParams({
        spaces: 'appDataFolder',
        pageSize: '1000',
        fields: `nextPageToken,files(${FIELDS})`,
        ...(page ? { pageToken: page } : {}),
      });
      const body = (await (await this.request(`${API}?${q}`)).json()) as { files?: RemoteFile[]; nextPageToken?: string };
      files.push(...(body.files ?? []));
      page = body.nextPageToken;
    } while (page);
    return files;
  }

  async read(id: string): Promise<string> {
    return (await this.request(`${API}/${encodeURIComponent(id)}?alt=media`)).text();
  }

  async create(name: string, text: string): Promise<RemoteFile> {
    const boundary = `rhinowlifts-${Math.random().toString(36).slice(2)}`;
    const metadata = JSON.stringify({ name, parents: ['appDataFolder'], mimeType: 'application/json' });
    const body =
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${metadata}\r\n` +
      `--${boundary}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${text}\r\n--${boundary}--`;
    const res = await this.request(`${UPLOAD}?uploadType=multipart&fields=${FIELDS}`, {
      method: 'POST',
      headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
      body,
    });
    return (await res.json()) as RemoteFile;
  }

  async update(id: string, text: string): Promise<RemoteFile> {
    const res = await this.request(`${UPLOAD}/${encodeURIComponent(id)}?uploadType=media&fields=${FIELDS}`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json; charset=UTF-8' },
      body: text,
    });
    return (await res.json()) as RemoteFile;
  }

  async modifiedTime(id: string): Promise<string | undefined> {
    try {
      const res = await this.request(`${API}/${encodeURIComponent(id)}?fields=modifiedTime`);
      return ((await res.json()) as { modifiedTime?: string }).modifiedTime;
    } catch (error) {
      if (error instanceof DriveError && error.status === 404) return undefined;
      throw error;
    }
  }

  async remove(id: string): Promise<void> {
    try {
      await this.request(`${API}/${encodeURIComponent(id)}`, { method: 'DELETE' });
    } catch (error) {
      if (!(error instanceof DriveError && error.status === 404)) throw error;
    }
  }
}
