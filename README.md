# RhinOwLifts

A mobile-first training planner and workout runner for lifters. Build multi-week plans, schedule them on a calendar, and run each training day at the gym with one big button per set, a rest countdown that beeps, and a record of what you actually lifted. It works offline, needs no account, and runs as static files on GitHub Pages. Optional Google sign-in keeps your data in step across devices, in a hidden folder of your own Google Drive.

> **Live app:** `https://<user>.github.io/<repo>/` (for this project: <https://domidx.github.io/RhinOwLifts/>)

It replaces a spreadsheet logbook (a 12-week squat and weightlifting cycle). Plans are shaped like the spreadsheet: weeks, then days, then exercises, then sets.

## Contents

- [What it does](#what-it-does)
- [Using the app](#using-the-app)
- [Install it on your phone](#install-it-on-your-phone)
- [Privacy and security](#privacy-and-security)
- [Your data: files, backup, sync](#your-data-files-backup-sync)
- [Deploy to GitHub Pages](#deploy-to-github-pages)
- [Google sign-in and sync (optional)](#google-sign-in-and-sync-optional)
- [Develop](#develop)
- [Testing and quality](#testing-and-quality)
- [Project layout](#project-layout)
- [Manual checks before a release](#manual-checks-before-a-release)
- [Known gaps](#known-gaps)
- [Troubleshooting](#troubleshooting)
- [Documentation](#documentation)

## What it does

| Area | Highlights |
| --- | --- |
| **Plans** | Weeks, days, exercises and set groups with an editor: add, remove, duplicate and reorder (drag handles and up/down buttons). Set ranges (`3–4 × 5`), weight ranges, complexes (`1+1`), per-side exercises, warm-up, work and attempt sets, optional sets, deload and test weeks. "Duplicate week with adjustment" applies a kg or percent change to every weight, rounded to your step. Plain validation messages; an invalid plan cannot be saved. Autosave and one level of undo. |
| **Exercise library** | Each plan has a library of exercises (name, description, parts, per side, default rest). Edit an entry once and every use follows. |
| **Scheduling** | Pick a plan and a start date; the app dates every training day (rest days stay gaps) and creates a **training log** that holds its own copy of the plan, so later plan edits never change a running log. Run several logs at once, schedule the same plan twice, rename, complete, abandon, delete or export a log. Start a day on another date and choose Shift, Keep dates or Cancel. Shift remaining days by any number of days. Refresh unfinished days from the plan. |
| **Marking days done** | **Mark as done** on a planned day (log page, day page, session page) records it as completed without running it: sets are done as planned (a rep range uses its top, a weight range its bottom; optional sets are left out). Choose the date it was done; it defaults to the planned day if that is in the past. **Mark days done up to…** on a log's Manage tab does this for every due day at once. The date of any recorded session can be changed in its detail screen. |
| **Exercise progression** | The **Progression** tab of a plan lists every exercise with, per day, the prescribed sets, reps and weight. On a log it also shows what was done for finished days, and the prescription for days still to come. |
| **Edit an upcoming day** | **Edit day** on a planned day of a log opens the day editor on the log's own copy of the plan. The plan itself is not changed; days already started cannot be edited. |
| **Calendar** | History → **Calendar** shows a month with done, skipped, in-progress and planned days from all logs; tap a date to open its workouts. |
| **Rest notifications** | Optional (Settings). Asks for permission when you switch it on. If the app is in the background when a rest ends, a notification is shown. |
| **Workout runner** | One page per exercise. One button per set marks it done and starts the rest. The countdown runs into negative time so you can see how long you really rested. Change reps, weight, number of sets on the day; add or skip sets; skip an exercise; undo for 5 seconds; record RPE (optional); made or missed for attempt sets. Survives screen lock, reload and killing the app. |
| **Rest timer** | Counts down from your maximum rest. Beeps 30 s, 20 s and 10 s before the minimum and maximum, every second for the last 5 s, and an end tone. Beeps are scheduled on the audio clock so they stay on time. Vibration, volume, keep-screen-awake and a "beep on silent" option for iPhone are in Settings. |
| **History and progress** | Sessions grouped by log, planned versus actual per set, edit or delete a past session, skip or redo a day. Per-exercise history with a line chart of your heaviest set, personal-best markers, and a "current maxes" panel after a test week. |
| **Weekly load** | Charts of volume and average weight per week, planned beside done, from a log or a plan. |
| **Import and export** | Plans (`.plan.json`), logs (`.log.json`) and a full backup (`.backup.json`). File picker, drag and drop, or paste. Errors name the exact location. Newer file versions and unknown types are refused. |
| **Sync (optional)** | Google sign-in; data stored in the hidden app folder of your Drive. Works offline and catches up. Conflicts are resolved by documented rules, never by silent loss. |
| **PWA** | Installable, fully offline, update prompt that never interrupts a workout, iOS and Android home-screen support, a "Today's workout" shortcut. |
| **Layouts** | Phones get a top bar and bottom tabs. Screens 900 px and wider (a computer browser) get a side rail and wider content. Light and dark themes (the dark one is burgundy). A plan and a log have their views as tabs (Weeks, Progression, Load, Manage), with every action listed on Manage. On the Plans list and a session, rows of actions stay on one line: what does not fit goes behind a "⋯" menu. |

## Using the app

1. **Get a plan.** On Today tap **Load sample plan**, import a file, or create one under **Plans → New plan**.
2. **Schedule it.** On the plan tap **Schedule**, name the log, choose the start date, review the dates, tap **Schedule**.
3. **Train.** Today lists every active log with its next day; adjust the sets, reps and weights there before you start (type, or use − and +), and see the plates for each side. During a workout the plates for each end of the bar are shown (set your bar and plates under **Settings**). Tap **Start**. After each set press the big button. Edit a set by tapping its row. Finish with **Finish workout**.
4. **Look back.** **History** shows sessions and logs. Open an exercise to see its chart and personal best.
5. **Missed a day?** Open the day in the log: **Skip day** or **Redo day**. Or **Shift remaining days** on the log's **Manage** tab.

Set notation everywhere is the spreadsheet style: `5 × 5 @ 102.5 kg`, `3–4 × 5 @ 87.5 kg`, `3 × 8–12`, `5 × (1+1) @ 65 kg`, `3 × 8–12 each side`.

## Install it on your phone

- **Android (Chrome):** open the app URL, then **Settings → Install app** (or the browser menu → Install app / Add to Home screen).
- **iPhone (Safari):** tap **Share → Add to Home Screen**. Installed apps need iOS 16.4 or later; keeping the screen awake in an installed app needs 18.4.
- **Check offline use:** after installing, turn on airplane mode, close the app and open it again. Your plans and logs are still there.
- **Updates:** when a new version is deployed the app shows "Update available, reload". It never reloads itself during a workout.

## Privacy and security

- Your data lives in this browser (IndexedDB). If you sign in with Google, a copy also lives in a hidden app folder in **your** Drive that only this app can open. The app asks for the `drive.appdata` scope and your name and email, nothing else, and cannot see your other Drive files.
- No analytics, no trackers, no server of our own, no secrets in the repository. The Google client ID is public by design.
- A strict Content Security Policy allows only the app's own files and the Google endpoints needed for sign-in and Drive. No inline scripts, no `eval`.
- Imported files are data: their text is shown as text, never as HTML, never run. Plans over 5 MB and other files over 50 MB are refused.
- The Google access token is kept in memory only.

## Your data: files, backup, sync

**Files.** Everything is plain JSON with a `schemaVersion`, so you can read, share and archive it. `Plans → Export` writes `<name>.plan.json`; a log page exports `<name>.log.json` (plan copy, schedule and all sessions). A plan is shared by sending its file.

**Backup.** `Settings → Import and export → Export backup` writes every plan, log and your settings to one file. Restoring offers **Merge** (keeps what you have, adds the backup, keeps both versions of a plan that differs) or **Replace everything**. If you are not signed in, Today suggests a backup when the last one is over two weeks old. Make a backup before trying anything drastic.

**Sync rules** (when signed in):

- Plans: the later edit wins; the other version is kept as "<name> (conflict date)".
- Logs: sessions merge one by one, the later change of each session wins; a deleted session stays deleted unless it was changed after the deletion.
- Settings: the later change wins.
- A deletion wins over an older edit; an edit made after the deletion keeps the item.
- The first sign-in with data on both sides asks: **Merge**, **Use cloud data**, or **Use this device's data**.
- A workout in progress is uploaded at most every 30 seconds. The plan open in the editor is left alone until you close it.
- If Google asks you to confirm again (sign-in tokens last an hour), the status reads **Reconnect to sync**; tap Reconnect in Settings.

## Deploy to GitHub Pages

1. Create an empty repository on GitHub (no README or licence).
2. In the repository open **Settings → Pages** and set **Source** to **GitHub Actions**.
3. From the unzipped project folder:

   ```sh
   git init -b main
   git add .
   git commit -m "Initial commit"
   git remote add origin https://github.com/<user>/<repo>.git
   git push -u origin main
   ```

4. Watch **Actions**. The app is then at `https://<user>.github.io/<repo>/`.

Use git rather than drag and drop in the browser, which can leave out the hidden `.github` folder that holds the workflow. When you replace files from a zip, delete by hand any file the release notes say was removed; unzipping over a folder never deletes.

The workflow (`.github/workflows/ci.yml`) installs, lints, type checks, runs the unit tests, builds, checks the size budget, runs the browser tests and, on a push to `main`, deploys. A pull request runs the same steps without deploying. All project sites of one account share the origin `<user>.github.io`; a custom domain gives the app its own.

## Google sign-in and sync (optional)

Without it the app works fully offline. To turn it on, follow [docs/google-cloud-setup.md](docs/google-cloud-setup.md): enable the Drive API, publish the consent screen (so sign-in does not expire after 7 days), create a Web application client with your site as an authorised JavaScript origin, and paste the client ID into `src/config/google.ts`. The guide also has a troubleshooting table.

## Develop

Needs Node 22.

| Command | What it does |
| --- | --- |
| `npm ci` | Install dependencies |
| `npm run dev` | Development server (`http://localhost:5173`) |
| `npm test` | Unit tests with coverage (domain code needs at least 80 % line coverage) |
| `npm run lint`, `npm run typecheck` | Static checks |
| `npm run build` | Production build in `dist/` |
| `npm run check:size` | Fails if start-up JavaScript exceeds 300 KB gzipped |
| `npm run e2e` | Builds `dist-e2e/` with a fake Google client ID and runs the browser tests (first time: `npx playwright install chromium`) |
| `npm run gen` | Compiles the JSON Schemas to validators (the other scripts run it when needed) |
| `node scripts/make-icons.mjs` | Rebuilds the app icons from `assets/logo.png` |

Stack: Preact, TypeScript (strict), Vite, `vite-plugin-pwa`, IndexedDB through `idb`, Ajv for schema validation (compiled ahead of time so the strict CSP holds), Vitest, Playwright and axe.

Conventions: all English text lives in `src/config/strings.ts`; dates are `YYYY-MM-DD` strings; buttons use `onClick` and there are no form submissions; nothing is rendered as HTML from data.

## Testing and quality

- **Unit tests** cover the pure rules: validation, migration, import and export, backup, scheduling, session and runner transitions, beep schedule, history, sync merge rules, the Drive client, the sync engine (two simulated devices, offline edits, deletions, concurrency), Google auth, and scale (52-week plans, five years of sessions).
- **End-to-end tests** (Pixel 7 emulation and a desktop layout) cover plans, scheduling and shifting, the runner and rest timer with a fake clock, history, backup, drag reordering, the logo, offline start and the update flow. Sync is tested with a fake Google script and a fake Drive shared by two browser contexts.
- **Accessibility:** axe checks WCAG 2.2 A and AA, including colour contrast, on every main screen in light and dark. Touch targets are at least 48 px; the countdown is conveyed by text as well as colour; `prefers-reduced-motion` and `prefers-color-scheme` are respected.
- **Performance:** start-up JavaScript is about 80 KB gzipped against a 300 KB budget.

What automated tests cannot cover is real Google sign-in and real phones. See the checklist below.

## Project layout

| Folder | Contents |
| --- | --- |
| `src/domain/` | Pure rules: types, validation, migration, import and backup, scheduling, runner, beeps, history, sync merge rules. No DOM, no storage. |
| `src/storage/` | `StorageProvider`, the IndexedDB implementation (with sync bookkeeping) and the Google Drive client |
| `src/sync/` | Google sign-in (`auth.ts`), the sync engine and the sync service |
| `src/services/` | State and storage access used by the screens |
| `src/ui/` | Screens and components (`editor/`, `runner/`, `screens/`) |
| `src/config/` | Strings, audio constants, Google client ID |
| `tests/` | `domain`, `storage`, `sync` unit tests and `e2e` browser tests |
| `scripts/` | Schema compiler, icon builder, sub-path test server, size check, e2e build |
| `docs/` | Specification, later decisions, Google Cloud guide |
| `assets/` | Logo sources |

The JSON Schemas in `src/domain/schemas/` are compiled to `src/domain/generated/` (git-ignored). The app is served from a sub-path on GitHub Pages, so every path in the build is relative and routing uses the URL hash (`#/plans`).

## Manual checks before a release

Do these on a real phone, because they cannot be automated here:

1. **Android Chrome, installed app:** run a whole day. Beeps are on time; the screen stays awake; locking the screen and returning keeps the countdown right.
2. **iPhone, installed app:** same, with and without silent mode. Try the "Beep even when on silent" setting. Check the bottom button clears the home indicator.
3. **Google:** sign in on two devices, edit on both while one is offline, reconnect, and confirm both converge. Sign out with "keep data".
4. **Screen reader (TalkBack or VoiceOver):** open Today, start a day, complete a set. Controls should be announced with their meaning.
5. **Offline:** airplane mode, open the installed app, run a workout, turn the network back on and watch it sync.
6. **Zoom and large text:** 200 % text size still shows every control.

## Known gaps

- Rest-end notifications (PWA-7) rely on a timer in the background page. Without a push server a browser may pause a background app, so the alert can be late or missing. Keeping the screen on is the reliable option.
- Weights are in kilograms only.
- English only.
- Unknown fields in an imported file are refused with the path named rather than silently dropped.

## Troubleshooting

| Problem | What to do |
| --- | --- |
| GitHub Actions deploy fails with 404 | Settings → Pages → Source must be **GitHub Actions**. |
| Build fails after unzipping a new version | A file removed in the new version is still in your folder. Delete the files the release notes list. |
| No sound on iPhone | The phone is on silent. Turn on **Beep even when the phone is on silent** in Settings, or flip the switch. Tap the screen once after a reload to enable sound. |
| Sign-in says "Reconnect to sync" | Normal after an hour or a long pause. Tap **Reconnect**. |
| Google sign-in stops working after a week | The Google consent screen is still in Testing. Publish it (see the Google guide). |
| The app shows an old version | Tap "Reload" when the update banner appears, or close and reopen the installed app. |
| "Could not save" messages | Browser storage is full or blocked (private windows may block it). Free space or use a normal window, and export a backup. |

## Documentation

- [Functional specification](docs/specification.md) – what the app does and why
- [Later decisions](docs/decisions.md) – where the build departs from or adds to the specification
- [To do](docs/todo.md) – ideas noted for later
- [Google Cloud setup](docs/google-cloud-setup.md) – one-time sign-in setup
