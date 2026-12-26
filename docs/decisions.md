# Decisions made after the specification

These override `specification.md` where they differ.

| Topic | Decision |
| --- | --- |
| Primary phone | Android (Chrome, installed app). iOS stays supported. |
| Beeps and silent mode | A setting, `soundInSilentMode` (default off): off keeps music playing, on beeps even when an iPhone is silenced. |
| Google tokens (ACC-3) | Silent renewal is attempted first (no window); if Google refuses it, the user taps Reconnect. No backend. |
| Wake lock (section 12) | An installed app on iOS needs 18.4 or later. |
| PWA-7 rest-end notifications | Dropped: not reliable without a push server. |
| Deleted sessions | The log records `deletedSessions` so that merging cannot restore them. |
| Import size limit (IMP-10) | 5 MB for plans, 50 MB for logs and backups. |
| Apply to remaining sets | Applies within the same set group only. |
| Prefill from a range | Minimum weight, maximum reps. |
| Volume | Counts both sides of a per-side exercise and every part of a complex. |
| Acceptance scenario 6 | "Start times" means start dates. |
| Layout | Responsive: phone layout with bottom tabs, side rail from 900 px wide for computer browsers. |
| Reordering (PLN-3) | Drag handles plus up and down buttons for weeks and for exercises in a day. Set groups and days inside a week use the buttons only (a week is a grid, set groups sit between other cards). |
| Plan normalisation (IMP-7) | Done in part: every string is trimmed and missing ids are assigned. Unknown fields are not silently dropped: where the schema has a fixed shape they are refused with the path named, so a typo never goes unnoticed. |
| Starting on another date (LOG-4) | Offered for any date other than the planned one, earlier or later. Shift moves every day without a session; the day being started keeps its planned date. |
| Today rest day | Shown when the next unfinished day is in the future and the log has already begun; before its start date the log shows "Upcoming". |
| Log import | Training logs import like plans: Replace or Import as copy (new log id). |
| LOG-6, LOG-7 | Superseded: refresh from plan and editing a day in a log are built (see below). |
| Version number | `package.json` version is raised with each milestone (0.1.4 for milestone 4, 0.1.5 for 5, and so on) and shown in Settings. |
| Dark theme | Burgundy-tinted dark palette (not pink). Theme setting: follow device, light or dark, via `data-theme`. |
| Rest used per set | Resolved at session start (set group, then exercise default, then plan default) and stored as `planned.restSec`; the settings value is the last fallback and is applied when a set is completed. |
| Rest countdown | Counts down from the maximum of the set just finished; neutral until the minimum, then "Ready when you are", then "Rest is over". State is written as text as well as colour. |
| Beeps | Cues are scheduled on the Web Audio clock inside the tap that starts the rest, cancelled on every press, undo and exit, and re-planned when the app returns to the front. If the browser keeps audio suspended, a "Tap to enable sound" button appears; vibration fires from the on-screen tick. |
| Attempt sets | Made and Missed buttons replace the single press (one tap instead of press then choose). |
| Last set | The button reads "Finish workout", records the set, starts no rest and opens the summary. "End workout" leaves early; unfinished sets are saved as not done. |
| Undo | Five seconds after a press, restoring the set and the previous countdown. |
| Weight when the plan has none | Last weight used in this session, else in the latest completed session, shown as "Last time: X kg". |
| Redo | The earlier session is kept in the log as `superseded`; a new in-progress session starts. |
| Personal bests | Heaviest done work set (or made attempt) per exercise name, compared with earlier completed sessions; a first time is not a record. |
| Update banner | Hidden while a workout is open, so the page never reloads mid-workout (PWA-3). |
| Beeps (changed after milestone 4) | Per end point: 30 s, 20 s and 10 s before, then every second for the last 5 s (5, 4, 3, 2, 1), and the end tone. Spec section 7 and acceptance scenario 9 updated. |
| Primary button label | "Resting…" from the press until the countdown reaches 0:00, then "Start rest" again. Label only: the button works the same in both states. |
| Apply to remaining sets | On by default in the set editor on the day, as RUN-1 says. |
| Exercise matching | By normalised name (trimmed, lower-case, single spaces) for personal bests, last weights, exercise history and the chart. |
| Session list | History shows sessions grouped by log (most recently active log first, newest session first, first group open). Skipped, replaced (superseded) and in-progress sessions carry a tag; replaced ones are dimmed. |
| Personal-best marker | One set per exercise: the heaviest done work set or made attempt across completed, non-replaced sessions; on a tie the first one to reach it. Shown on session detail and exercise history. |
| Exercise history | Lists completed results newest first. The chart plots the heaviest counted set per day and appears from two workouts. |
| Editing a past session | Reps, weight, done or not done, RPE per set and the session note. Skipping and redoing live on the day page. In-progress sessions are edited in the runner. |
| Deleting a session | Allowed for any session, with confirmation; the log records it in `deletedSessions`. |
| Current maxes (HIS-6) | Panel on the log overview: heaviest made attempt per lift in the log's test weeks. |
| Calendar view (HIS-7) | Superseded: built in 1.1 (see below). |
| Starting early (after milestone 5) | The "Start on a different date?" dialog has Cancel, Keep dates and Shift. Cancel starts nothing. |
| Drive files (milestone 6) | In the hidden app folder: `plan-<id>.json`, `log-<id>.json` and `settings.json` (a wrapper with `updatedAt`). A deletion is a small tombstone file under the same name, purged after 30 days. |
| Sync triggers | App start (silent token), 5 s after a local change, when the app becomes visible, when the connection returns, "Sync now", and after the editor closes. A running workout is uploaded at most every 30 s. |
| Merging | Plans: the later `updatedAt` wins, the other version is kept as a copy named "<name> (conflict YYYY-MM-DD)". Logs: sessions merge one by one by `updatedAt`; log-level fields (name, dates) come from the device that changed last. A rename can be lost when both devices change the same log. Settings: the later change wins. |
| Edit versus deletion | A change made after the deletion keeps the item; otherwise the deletion wins. |
| Missing in Drive | If a synced item is gone from Drive without a tombstone, it is uploaded again rather than deleted here. |
| Plan in the editor | Sync leaves the open plan alone until the editor is closed. |
| First sign-in | If both sides hold data: Merge (recommended), Use cloud data, or Use this device's data. The two destructive choices ask for confirmation. Cancel signs out. |
| Sign-out | Keep the data here (default) or clear the device. Keeping forgets the sync bookkeeping, so the next sign-in counts as a first sign-in. |
| Token handling | The access token lives in memory only. The account's email is remembered as a hint for silent renewal. If renewal fails, the status shows "Reconnect to sync" and one tap fixes it. |
| Client ID | In `src/config/google.ts` (public by design). Empty means the app works offline-only and Settings says Google sign-in is not set up. |
| End-to-end builds | `npm run e2e` builds `dist-e2e` with a fake client ID and stubs Google and Drive. The deployed `dist` never contains the fake ID. |
| Version | 0.1.6. |
| Logo (milestone 7) | The logo sits top right in the header on every screen. |
| Backup (IMP-5, IMP-8) | `Settings → Import and export → Export backup` writes `RhinOwLifts backup <date>.backup.json` (plans, logs, settings). Restoring offers Merge (sync rules; a differing plan keeps the later version and a conflict copy) or Replace everything (plans and logs not in the backup are deleted through the normal delete calls, so a signed-in device also deletes them in Drive). Each item in a backup is validated like a single file and errors name `plans[i]` or `logs[i]`. |
| Backup settings | Unknown or invalid values fall back to the defaults. |
| Refresh from plan (LOG-7) | Log page → "Refresh from plan": every day without a session is replaced by the plan's current day with the same id, and the library entries it uses are updated. Added or removed days are not handled. |
| Editing a day inside a log (LOG-6) | Superseded: built in 1.1 (see below). |
| Rest-end notifications (PWA-7) | Superseded: built in 1.1 (see below). |
| Shortcut | The installed app has a "Today's workout" shortcut (long-press the icon on Android). |
| Accessibility checks | Automated: axe (WCAG 2.2 A and AA, including contrast) runs in the end-to-end tests on every main screen in light and dark. Manual checks (screen reader, iOS) are listed in the README. |
| Reduced motion | `prefers-reduced-motion` switches animations and transitions off. |
| Performance budget | `npm run check:size` fails CI if the start-up JavaScript exceeds 300 KB gzipped (currently about 80 KB). A unit test builds a 52-week, 10-exercise plan and five years of sessions and checks that validation and summaries stay under two seconds. |
| Version | 0.1.7. |
| Action rows (after milestone 7) | On the Plans list and a session, actions sit on one row: as many buttons as fit, in order, then a "⋯" button whose menu holds the rest (keyboard: arrows, Escape). The first action is the main one, the destructive one is last. Fit is measured, so it adapts to width and text size. |
| GitHub link | Settings → About links to the project. On a GitHub Pages address `https://<user>.github.io/<project>/` the link is derived (`https://github.com/<user>/<project>`); on any other address (custom domain, local) it uses the fallback in `src/config/links.ts`. |
| Beeps (version 1) | A beep 10 s before each end point was added: 30, 20, 10, then every second for the last 5, then the end tone. Spec section 7 and acceptance scenario 9 updated. |
| Dark theme (version 1) | Filled buttons use a deeper burgundy (`#78142e`). Outlined buttons keep a burgundy border and use the normal text colour, so they no longer look pink. |
| Version | 1.0.0. First release; the phase-one scope is complete apart from the gaps listed in the README. |
| Mark as done (1.1) | A planned day can be recorded as completed without running it. Sets are done as planned (range reps → top, weight range → bottom, optional sets left undone unless the whole day is optional). Dated by the chosen date, defaulting to the planned date if past, else today; no start time; other days do not shift. A log action records every due day on its planned date. The date of any non-superseded session is editable in Session detail. |
| Exercise progression (1.1) | Per exercise, one row per training day that contains it, from the plan (prescribed only) or the log's own plan copy (done sets for completed days, prescription otherwise). Exercises are grouped by library id within one plan or log. |
| LOG-6 (1.1) | A planned day of an active log is edited with the plan's day editor on the log's plan copy, autosaving when valid. New exercises are added to the log's library; the exercise library screen is not offered. A started day is locked. |
| HIS-7 (1.1) | Month calendar across all logs, Monday first. Replaced sessions are hidden; planned days show for active logs only. |
| PWA-7 (1.1) | Setting `restNotifications` (default off); permission requested from the toggle. When the page becomes hidden during a rest, a timer is set for the minimum rest end and cancelled when the page is visible again. It is shown through the service worker registration, with `Notification` as fallback. No push server, so delivery depends on the browser keeping the page alive. |
| Version | 1.1.0. |
| Emptied weight (1.1.1) | While the field is being retyped it stays empty. Left empty, the set shows the planned (or last used) weight again, which is what gets recorded. A weight that is not a number is never stored; one stored by an earlier version is dropped when read. |
| Copy of a log (1.1.1) | "Import as copy" gives the log and each of its sessions new ids, because screens find a session by its id. |
| Sync and local saves (1.1.1) | Sync never overwrites or deletes something saved after it looked at it; it looks again and merges. The first sign-in answer is remembered only once that sync succeeds. |
| Version | 1.1.1. |
| Exercises on Today (1.2) | The next workout's card lists its exercises with sets, reps and weight, on training days only (not on the rest-day card). |
| Plate guide (1.2) | The runner shows the plates for one end of the bar for the current set, what to change from the last done set, and the same beside the set dialog. Fewest plates, heaviest first, never over the set weight; a shortfall is stated. Settings: show on/off, bar (default 20 kg), each collar (default 0), available plates (25 to 0.5 kg including 1.25). Pairs are unlimited. "Not a barbell exercise" hides it for that exercise name. These settings sync and are in backups. |
| Discarding a redo (1.2) | The result the redo replaced counts again (completed, or skipped when it has no entries). |
| Undo (1.2) | Skipping an exercise or a set and removing a set can be undone for 8 seconds. Undo disappears once anything else is changed, because it restores the whole earlier state. |
| Backup reminder (1.2) | On Today, when not signed in, a workout was finished since the last backup, and that backup (or, with none, the first workout) is over 14 days old. "Remind me later" hides it for 7 days. The dates are kept per device and do not sync. Closing the share sheet does not count as a backup. |
| Weekly load (1.2) | Per plan week of a log or plan: volume and average weight per repetition, planned and done, for all exercises or one. Warm-ups and optional sets are not planned work; reps ranges use the top and weight ranges the bottom; one-sided volume is doubled. A table gives sets and reps too. |
| Numbers on Today (1.2.1) | The day about to be trained shows sets, reps and weight per set group as editable fields; the workout starts with them. The session keeps the plan's prescription beside them and the log's plan copy is not changed. Fixed values default to the plan. Ranges default to the first set done under the matching prescription, and the number of sets done, in the latest completed session of the same day (same day name, else same place in the week) in any log of the same plan; with none, the top of a reps range, the bottom of a weight range and the minimum sets. A weight the plan leaves open uses that session, else the last weight used. Unstarted changes are kept on this device only. |
| Version | 1.2.1. |
| Today steppers and plates (1.3) | − and + beside each number on Today, as in the workout; weight moves by the weight step from Settings. Each barbell weight shows the plates per side, what changes from the set group before, and any shortfall. Show plates and "Not a barbell exercise" apply here too. |
| Views as tabs (1.3) | A plan and a log have Weeks, Progression, Load and Manage tabs instead of an action row, which on a phone showed only its first button. Manage lists every action, grouped, with Delete last. Renaming is a dialog. Tabs replace the history entry, so Back leaves the log or plan. |
| Version | 1.3.0. |
