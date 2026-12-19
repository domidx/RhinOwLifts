# Setting up Google sign-in (one time)

RhinOwLifts keeps its sync copy in a **hidden app folder** of your own Google Drive. For that, Google needs to know the app exists. You do this once, in a Google Cloud project you own. Nothing here costs money, and no secret goes into the code: the client ID you create is public by design.

The app asks only for: `drive.appdata` (its own hidden folder, not your other files), plus `openid`, `email` and `profile` (to show who is signed in). Google classes all of these as **non-sensitive**, so no Google review is needed.

Google renames menus now and then. If a label differs slightly, look for the same word.

## 1. Pick your project

1. Open <https://console.cloud.google.com/> and choose your existing project from the project picker at the top (or create a new one).

## 2. Turn on the Drive API

1. Menu → **APIs & Services** → **Library**.
2. Search for **Google Drive API** → **Enable**.

## 3. Set up the consent screen (Google Auth Platform)

Menu → **Google Auth Platform** (older projects: APIs & Services → OAuth consent screen). If you see "Get started", fill in the wizard; otherwise use the left-hand sections:

1. **Branding**: app name (for example RhinOwLifts), your email as support email and developer contact. A logo and links are optional. Leave "authorised domains" empty unless asked.
2. **Audience**: choose **External**. Then click **Publish app** so the status is **In production**.
   - Important: while the status is **Testing**, Google expires the sign-in after **7 days**. Publishing removes that. You do not need verification: with only non-sensitive scopes the app is simply available.
3. **Data Access**: **Add or remove scopes** and tick `…/auth/drive.appdata`, `openid`, `.../auth/userinfo.email` and `.../auth/userinfo.profile`. Check that `drive.appdata` appears under **Non-sensitive scopes**. Save.

Without brand verification the consent screen may not show your app name or logo; that is cosmetic.

## 4. Create the client ID

1. **Google Auth Platform** → **Clients** → **Create client**.
2. Application type: **Web application**. Name: anything, for example `RhinOwLifts web`.
3. **Authorised JavaScript origins** → **Add URI**:
   - `https://domidx.github.io` (no path, no trailing slash)
   - for running on your own computer: `http://localhost:5173`
4. Leave **Authorised redirect URIs** empty. Not needed.
5. **Create**, then copy the **Client ID** (it ends in `.apps.googleusercontent.com`). Ignore the client secret: the app never uses it.

Changes can take a few minutes (rarely longer) to apply.

## 5. Put the client ID in the app

Open `src/config/google.ts` and paste the ID between the quotes:

```ts
const CONFIGURED = '1234567890-abc….apps.googleusercontent.com';
```

Commit and push. After the deploy, **Settings → Account and sync** shows **Sign in with Google**.

## 6. First test

1. On your phone, open the app, then Settings → Sign in with Google. Allow access to the app's own Drive data.
2. On a second device (or a browser), sign in with the same account. Your plans appear.
3. Hourly the app asks Google for a fresh token quietly. If Google wants you to confirm again, the status says **Reconnect to sync**; tap Reconnect in Settings.

## Troubleshooting

| What you see | Cause |
| --- | --- |
| "Access blocked: Authorization Error" / `origin_mismatch` | The site address is not in Authorised JavaScript origins. It must be exactly `https://domidx.github.io`. |
| "Google hasn't verified this app" screen | Normal for an unverified app: Advanced → Go to RhinOwLifts. With non-sensitive scopes it should not appear; if it does, check Data Access for a sensitive scope you added by mistake. |
| Sign-in stops working after a week | The consent screen is still in **Testing**. Publish it (step 3.2). |
| Sign-in window does not open | The browser blocked the pop-up. Allow pop-ups for the site. |
| "Google refused access" | You unticked the Drive permission. Sign out, sign in again, leave it ticked. |
