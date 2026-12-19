# RhinOwLifts

Mobile-first, offline-capable training planner and workout runner. Static files on GitHub Pages, no backend.

- [Specification](docs/specification.md)
- [Later decisions](docs/decisions.md)

## Deploy to GitHub Pages

1. Create an empty repository on GitHub (no README or licence).
2. In the repository, open **Settings → Pages** and set **Source** to **GitHub Actions**.
3. From the unzipped project folder:

   ```sh
   git init -b main
   git add .
   git commit -m "Milestone 1: foundation"
   git remote add origin https://github.com/<user>/<repo>.git
   git push -u origin main
   ```

4. Watch the run under **Actions**. The app is then at `https://<user>.github.io/<repo>/`.

Use git rather than drag and drop in the browser, which can leave out the hidden `.github` folder that holds the build workflow.

All project sites of one account share the origin `<user>.github.io`, and therefore browser storage rules. A custom domain gives the app its own.

## Screens and layout

Phones get a top bar and bottom tabs. Wide screens (900 px and up, such as a computer browser on the GitHub Pages site) get a side navigation rail and wider content, with the same data and features. The plan editor hides the bottom tabs on phones.

## Scheduling

On a plan, tap **Schedule**, name the log, pick a start date and review the dates week by week. The log keeps its own copy of the plan, so later plan edits never change it. Today lists every active log with its next day; Start on another date than planned offers to shift the remaining days.

## Check on the phone

1. Open the URL in Chrome on Android and choose **Settings → Install app** (or the browser menu).
2. Open the installed app and tap **Load sample plan**.
3. Turn on airplane mode, close the app and open it again: it starts, and the plan is under **Plans**.

## Google sign-in and sync

Optional. Without it the app works fully offline. To turn it on, follow [docs/google-cloud-setup.md](docs/google-cloud-setup.md) and paste your client ID into `src/config/google.ts`.

## Develop

Needs Node 22.

| Command | What it does |
| --- | --- |
| `npm ci` | Install dependencies |
| `npm run dev` | Development server |
| `npm test` | Unit tests with coverage |
| `npm run lint`, `npm run typecheck` | Static checks |
| `npm run build` | Production build in `dist/` |
| `npm run e2e` | Browser tests against the build (first run: `npx playwright install chromium`) |

## Layout

| Folder | Contents |
| --- | --- |
| `src/domain/` | Pure rules: validation, migration, import. No DOM, no storage. |
| `src/storage/` | `StorageProvider` and its IndexedDB implementation |
| `src/services/` | State and storage access used by the UI |
| `src/ui/` | Screens and components |
| `src/config/` | Strings and, later, tunable constants |

The JSON Schemas in `src/domain/schemas/` are compiled to `src/domain/generated/` by `npm run gen`, which the other scripts run when needed.
