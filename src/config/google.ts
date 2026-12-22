/**
 * Google sign-in and Drive sync need an OAuth client ID. It is public (it is visible in any web page that
 * uses it), so it belongs in the code, not in a secret. Paste yours between the quotes, following
 * docs/google-cloud-setup.md. Left empty, the app works fully offline and the sign-in button is hidden.
 *
 * `VITE_GOOGLE_CLIENT_ID` overrides it at build time; the end-to-end tests use that.
 */
const CONFIGURED = '363801105820-64mnj4blfbbg6j48fvdjom7282qc3tgl.apps.googleusercontent.com';

export const GOOGLE_CLIENT_ID: string = (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined) || CONFIGURED;

/** The only access the app asks for: its own hidden folder in Drive, plus the name and email of the account. */
export const GOOGLE_SCOPES = 'openid email profile https://www.googleapis.com/auth/drive.appdata';
export const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive.appdata';
