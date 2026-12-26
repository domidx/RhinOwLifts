# RhinOwLifts: functional specification

Dec 16, 2026 · @domi

## 1. Overview and goals

RhinOwLifts is a mobile-first web app, installable as a PWA, for building multi-week training plans and running a training day: it shows each exercise, counts sets, runs a rest countdown and records what was actually lifted. It replaces the spreadsheet logbook “12-Week Squat & Weightlifting Cycle”, whose layout is the reference for the plan structure.

**Goals**

- Create, edit, import and export multi-week plans shaped like the reference spreadsheet: weeks, then days, then exercises, then sets.
- Schedule a plan from a chosen start date into a training log that dates every training day, and run several plans at once, for example a morning strength plan and an evening skill plan.
- Run one training day at the gym with large tap targets, one button per set and a rest timer that survives screen lock.
- Work fully offline and without an account. Optionally sign in with Google to store and sync data in the user’s own Google Drive.
- Ship as static files on GitHub Pages, with no backend of our own.

**Primary user.** One lifter managing their own plans. There are no coach, social or sharing features in v1; a plan is shared by sending its exported JSON file.

**Key scenarios**

1. Import a plan file, or build a plan in the editor.
2. Schedule the plan: choose a start date and the app creates a training log with every training day dated.
3. On a training day, open Today and run the workout: tap one button at the end of each set, change reps or weight when the day demands it, finish.
4. Skip or redo a training day when life gets in the way.
5. Review past sessions and see how a lift progressed.
6. Sign in with Google on a second device and find the same plans and history.

## 2. Scope

v1 covers plans, training logs, the workout runner, history, import and export, PWA installation and optional Google Drive sync. Requirement ids are used below; priorities are **Must**, **Should** and **Could**. Everything marked Must is needed for v1; Should is planned for v1 if time allows; Could is deferred.

**Out of scope for v1**

- Multiple users, coaching, social features or plan marketplaces.
- Nutrition, body measurements, wearables or video.
- A built-in exercise database. Exercises are defined by the user inside each plan.
- Automatic progression and percentage-of-max calculation. The data format leaves room for it; v1 stores every week fully expanded.
- Pounds. Weights are shown and entered in kilograms only.
- Importing spreadsheets, CSV or any format other than the app’s own JSON files.
- Native apps, server-side push notifications and any storage provider other than local and Google Drive.
- Languages other than English. Strings are still kept in one module so translation is possible later.

## 3. Platform and architecture

The app is a static single-page web app hosted on GitHub Pages. All logic runs in the browser; the only network calls are to Google for sign-in and Drive.

**Hard constraints**

- Hosting is GitHub Pages, usually as a project site under `/<repo-name>/`. Every URL must therefore be relative, and routing must use the URL hash (`#/plans`) because Pages cannot rewrite paths to `index.html`.
- Build and deploy with a GitHub Actions workflow that publishes the static output on every push to `main`.
- No server code and no secrets in the repository. The Google OAuth client id is public by design.
- The service worker scope and the manifest `start_url` and `scope` must work under the repo sub-path.

**Recommended technology** (change any of these before building; see open questions)

| Area | Recommendation | Reason |
| --- | --- | --- |
| Language | TypeScript | Types mirror the JSON schemas and catch data-shape errors. |
| Build | Vite, static output | Fast, simple Pages deployment, PWA plugin available. |
| UI | Preact with plain CSS | Small bundle, component model, no heavy framework. |
| Local storage | IndexedDB through a thin wrapper (`idb`) | Structured data, large quota, works offline. |
| Validation | JSON Schema compiled ahead of time (Ajv standalone) | Runtime Ajv uses `new Function`, which a strict content security policy blocks. |
| Service worker | Workbox via `vite-plugin-pwa` | Precaching and update flow handled. |
| Tests | Vitest for logic, Playwright for end-to-end | Covers the pure modules and the phone-sized flows. |

**Module layout**

| Module | Responsibility | Depends on |
| --- | --- | --- |
| `domain/` | Pure functions: schema validation, migrations, schedule builder, set formatter, rest resolution, timer maths, merge rules. No DOM, no storage. | nothing |
| `storage/` | `StorageProvider` interface with `LocalProvider` (IndexedDB) and `DriveProvider`. | `domain/` |
| `sync/` | Reconciles local and Drive data using the rules in section 10. | `storage/`, `domain/` |
| `services/` | Plan, run, workout-session, timer, notification and wake-lock services; they own state and call storage. | `domain/`, `storage/` |
| `ui/` | Screens and components. No business rules. | `services/` |

The rule that matters most: **all business rules live in `domain/` as pure, unit-tested functions.** The UI only displays state and sends user actions to services. The UI always reads from and writes to the local database; Drive sync runs in the background and never blocks it.

## 4. Data model

There are three kinds of stored data: **plans** (what to do), **training logs** (a plan scheduled from a start date, plus the sessions actually performed) and **settings**. The normative JSON Schemas are in Appendices A and C; an example plan is in Appendix B.

**How a plan becomes a training log**

1. The user builds a plan. It is stored as a plan file.
2. In the Scheduler the user picks the plan and a start date and taps Schedule. The app creates a training log that holds a full copy of the plan and the date of every training day.
3. Running workouts adds sessions to the log and changes nothing else in it.
4. Later edits to the plan do not change training logs that already exist. A log can be adjusted on its own (section 5).

A plan is a template that training never changes. A log is independent of its plan from the moment it is created, so history never shifts under the user.

**Conventions**

- JSON, UTF-8, camelCase keys. Weights are stored in kilograms as numbers; durations are in seconds; timestamps are ISO 8601 in UTC; calendar dates are `YYYY-MM-DD` strings in the user’s local time zone.
- Ids are UUID v4 strings. On import, nested ids (weeks, days, entries) are optional and are generated when missing. In storage, and in the plan copy inside a log, they are always present.
- Unknown extra fields are tolerated on import. They are not guaranteed to survive a round trip.

**File header** (every exported file)

| Field | Purpose |
| --- | --- |
| `schemaVersion` | Integer version of the file format, not of the plan. Bumped on any breaking change. The importer migrates older versions step by step (1 to 2 to 3) and refuses files with a newer version than the app knows, with a clear message. |
| `type` | What the file contains: `training-plan`, `training-log` or `backup`. The single Import button uses it to route the file and to reject a wrong file early. |
| `id` | Stable identity of the plan or log. It survives renames and detects duplicates on import: an existing id offers Replace or Import as copy (which generates new ids). |

**Value types**

- **Range**: a number (`90`) or an object `{ "min": 8, "max": 12 }`. Used for weight and rest. A plain number means exactly that value.
- **Count** (number of sets): a whole number of at least 1, or `{ "min": 3, "max": 4 }`. With a range, the first `min` sets are required and the sets up to `max` are optional extras.
- **Reps**: an integer, a `{ min, max }` range of integers, or an array of integers. An array describes a complex (several movements in one set) with one entry per movement, in the order of the exercise’s `parts`.

**Plan**

| Field | Type | Notes |
| --- | --- | --- |
| `name`, `description` | string | Description optional. |
| `updatedAt` | timestamp | Used for sync conflict handling. |
| `weekLengthDays` | integer 1 to 28 | Calendar days in one training week. Default 7. Drives the schedule (section 5). |
| `defaults.restSec` | Range | Plan-wide fallback rest. |
| `exercises` | map id to Exercise | The exercise library, defined once per plan. |
| `weeks` | array of Week | Ordered. A training week is not a calendar week. |

**Exercise** (library entry): `name`, optional `description`, optional `parts` (names of the movements in a complex, such as Clean and Jerk), optional `perSide` (true if each set is done on each side), optional `defaultRestSec` (Range).

**Week**: `id`, `label`, `kind` (`normal`, `deload` or `test`; default `normal`), optional `note`, `days`.

**Days.** `days` lists the calendar days of the week in order, starting at day 1. There are two kinds of entry:

- **Training day**: `id`, `label` (free text such as Day 1; a name, not a calendar weekday), optional `note`, `exercises` (at least one entry).
- **Rest day**: `{ "rest": true }`, with optional `id`, `label` and `note`. It occupies a calendar day and trains nothing.

A week may list fewer entries than `weekLengthDays`; the days after the last entry are rest days, so a three-day week in a 7-day cycle can be written as Day 1, rest, Day 2, rest, Day 3. More entries than `weekLengthDays` is an error. An empty `days` array is a rest week.

**Exercise entry** (one line of a training day; order in the array is the A, B, C order of the spreadsheet): `id`, `exercise` (key into the library), optional `note`, `sets` (array of set groups).

**Set group**

| Field | Type | Notes |
| --- | --- | --- |
| `type` | `warmup`, `work` or `attempt` | Default `work`. Drives styling and, for attempts, the made or missed prompt. |
| `count` | Count | Number of sets. Default 1. |
| `reps` | Reps | Required. |
| `weightKg` | Range | Optional. Omitted means the lifter chooses; the runner prefills the last weight used for that exercise. |
| `restSec` | Range | Optional. Overrides the exercise default. |
| `optional` | boolean | True for sets that may be skipped without failing the exercise. |
| `note` | string | Free text, such as “only if 3rd was clearly fast”. |

A uniform prescription such as `5 x 5 @ 102.5kg` is one set group. A warm-up ramp, a top set plus back-off sets, or a test-week attempt sequence is several groups in order.

**Rest resolution** (first that exists): set group `restSec`, exercise `defaultRestSec`, plan `defaults.restSec`, app setting `defaultRestSec`. A single number n means min = max = n.

**Training log**

| Field | Notes |
| --- | --- |
| `id`, `name` | `name` defaults to the plan name and is editable, for example “Morning strength”. |
| `planId`, `planName` | Link back to the plan the log was scheduled from. The plan may be deleted later; the log does not need it. |
| `plan` | The full copy of the plan taken at scheduling, in the plan format of Appendix A, with an id on every week, day and entry. |
| `startDate` | `YYYY-MM-DD`: the calendar date of day 1 of week 1. |
| `schedule` | One `{ dayId, date }` per training day, in plan order. Rest days are the gaps between dates. |
| `status` | `active`, `completed` or `abandoned`. |
| `sessions` | The sessions performed or skipped. |

A log is created by the Scheduler; it is never written by hand.

**Session**: `id`, `dayId`, `weekLabel` and `dayLabel` (snapshots), `date` (the actual date), `status` (`in-progress`, `completed`, `skipped` or `superseded`), `startedAt`, `finishedAt`, optional `note`, optional `sessionRpe` (1 to 10), `entries`, optional `runner` (live workout state, section 7), `updatedAt`.

- A day’s current status is the status of its newest session that is not `superseded`. A day with no session is planned.
- A `skipped` session has no entries and records that the user chose not to train that day.
- `superseded` marks a session replaced by Redo (section 7). It stays in history but is ignored by totals, personal bests and charts.
- When a session starts, its sets are created from the day in the log’s plan copy: one set per `count`, or `min` required sets plus `max` minus `min` optional sets for a range.

**Entry result**: `exerciseId`, `name` (snapshot), `skipped`, `note`, `sets`.

**Set result**: `type`, `optional`, `planned` (`reps`, `weightKg` copied from the plan), actual `reps` (integer, or array for a complex), actual `weightKg` (absent for bodyweight), `done`, `skipped` (an optional set the user skipped), `outcome` (`made` or `missed`, attempts only), `completedAt`, `intervalSec`, optional `rpe`, optional `note`, `extra` (true if added during the workout).

`intervalSec` is the time from the previous set’s completion to this one: the rest plus the set itself. The app never marks when a set starts, so true rest time is not recorded. The first set of a session has no `intervalSec`.

**Settings**: `unit` (always `kg` in v1), `defaultRestSec`, `sound`, `volume` (0 to 1), `vibration`, `keepScreenAwake`, `theme` (`system`, `light`, `dark`), `weightStepKg` (default 2.5), `restTimerForWarmups` (default true), `rpeEntry` (default false).

**Backup file** (`type: backup`): `exportedAt`, `appVersion`, `plans[]`, `logs[]`, `settings`. Each element of `plans[]` validates against Appendix A and each element of `logs[]` against Appendix C.

## 5. Scheduling and training logs

A plan describes a training week of fixed length, with rest days written into it. The Scheduler lays that week onto the calendar from a start date the user picks, so the same plan runs Monday, Wednesday, Friday, or Tuesday, Thursday, Saturday, or Wednesday, Friday, Sunday, depending only on the start day. There are no weekday pickers and no minimum-rest rules: the rest days are part of the plan.

**Plan layout**

- `weekLengthDays` is the number of calendar days in one training week. Default 7; the editor lets the user change it (1 to 28), for example to 8 for a cycle with two rest days at the end.
- A week’s `days` are those calendar days in order. Training days and rest days are entries; days after the last entry are rest days.
- A three-day week with a rest day between sessions in a 7-day cycle is: Day 1, rest, Day 2, rest, Day 3, and two implied rest days at the end.
- Validation: at most `weekLengthDays` entries per week, and `weekLengthDays` between 1 and 28.

**Scheduler.** A pure function `buildSchedule(plan, startDate)`. Entry k of week w (both counted from 0) falls on `startDate + w × weekLengthDays + k` days. Rest-day entries and implied rest days produce no schedule entry, so rest days are simply the gaps between dated training days.

Worked example with the sample plan (Appendix B), 7 training days:

| Start date | Planned dates |
| --- | --- |
| Mon 4 Jan 2027 | Mon 4, Wed 6, Fri 8 / Mon 11, Wed 13, Fri 15 / Mon 18 |
| Tue 5 Jan 2027 | Tue 5, Thu 7, Sat 9 / Tue 12, Thu 14, Sat 16 / Tue 19 |
| Wed 6 Jan 2027 | Wed 6, Fri 8, Sun 10 / Wed 13, Fri 15, Sun 17 / Wed 20 |

If `weekLengthDays` is not 7, weekdays drift from week to week; the review step shows the weekday next to every date so this is visible before the user confirms.

**Training log requirements**

- **LOG-1 (Must)** Scheduler screen: pick a plan, name the log (default: the plan name), pick a start date (default today, weekday shown), review the schedule week by week with weekday and date, then tap Schedule. This creates the training log (section 4) with a full copy of the plan.
- **LOG-2 (Must)** Any number of active logs at once. The same plan may be scheduled more than once. A log can be renamed, for example “Morning strength” and “Evening skill”.
- **LOG-3 (Must)** Plan edits never change an existing log. The plan editor says so when logs exist for that plan.
- **LOG-4 (Must)** Shift remaining days: move every unfinished day by a number of days (later or earlier), keeping the rest-day pattern. Offered automatically when the user starts a day on a date other than planned: “This day was planned for Tue 5 Jan. Shift the remaining days by 2 days?” with Shift and Keep.
- **LOG-5 (Must)** Log list and detail: rename, mark completed or abandoned, delete (with its sessions, after confirmation), export.
- **LOG-6 (Should)** Edit an upcoming day inside the log, with the same day editor as plans. It changes only the log’s copy; days that already have a session cannot be edited.
- **LOG-7 (Could)** Refresh unfinished days from the current plan: replace the log’s copy of every day that has no session with the plan’s current version, matched by day id. Days added to or removed from the plan are not handled automatically. 

**Behaviour during use**

- The schedule is written once when the log is created. Dates never change on their own.
- A day can be started on any date, before, on or after its planned date, and in any order. The session records the actual date.
- A skipped day is never rescheduled and does not move other days.
- Today (section 13) lists, for every active log, its next unfinished training day with the planned date: today, a later date, or overdue by some days. On a rest day it shows “Rest day” and the date of the next workout. Several logs appear together, ordered by planned date; two sessions planned for the same day both show.
- A training week is complete when all of its training days are completed or skipped.

## 6. Plans: management and editor

**Set notation.** Everywhere a set group is shown as text, the app uses the spreadsheet notation produced by one shared formatter function: `5 × 5 @ 102.5 kg`, `3–4 × 5 @ 87.5 kg`, `3 × 8–12`, `5 × (1+1) @ 65 kg`, `3 × 8–12 each side`, `1 × 1 @ 147.5–150 kg`. A missing weight is omitted.

- **PLN-1 (Must)** Plan list showing name, number of weeks, the number of active logs scheduled from it and last updated. Actions: open, schedule, duplicate, export, delete with confirmation.
- **PLN-2 (Must)** Create a blank plan, or create one by importing a file.
- **PLN-3 (Must)** Plan editor as a drill-down: plan, then weeks, then days, then exercise entries, then set groups. Add, remove and reorder at every level, with drag handles and also up and down buttons for accessibility. A week is edited as a grid of `weekLengthDays` cells, one per calendar day: tapping a cell adds a training day or marks the day as rest; empty cells after the last used one are rest days.
- **PLN-4 (Must)** Exercise picker backed by the plan’s exercise library: choose an existing exercise or create a new one inline. Editing a library entry (name, description, parts, per side, default rest) updates every use of it.
- **PLN-5 (Must)** Set group editor with fields for type, number of sets (a single number, or minimum and maximum), reps (single number, range, or one number per part for complexes), weight (empty, fixed or range), rest, optional flag and note, with a live preview in set notation.
- **PLN-6 (Must)** Duplicate a week and duplicate a day.
- **PLN-7 (Must)** Inline validation with plain messages: min greater than max, number of sets below 1, more days in a week than `weekLengthDays`, complex reps length not matching the exercise parts, empty names. Invalid data cannot be saved.
- **PLN-8 (Must)** Editing a plan changes only the plan. Training logs scheduled from it keep their own copy (section 5). When logs exist, the editor says so.
- **PLN-9 (Should)** “Duplicate week with adjustment”: apply a change in kilograms or percent to every fixed weight in the new week, rounded to a configurable step (default 2.5 kg). This is how the 3-week progression in the reference plan is produced.
- **PLN-10 (Should)** Plan settings screen for name, description, week length (default 7) and default rest.
- **PLN-11 (Should)** Changes autosave as they are made; leaving the editor never loses work. One level of undo for deletions.
- **PLN-12 (Should)** Week kind (normal, deload, test) selectable and shown as a tag.

## 7. Workout runner

The runner executes one training day: it shows each exercise, tracks sets, runs the rest countdown and records what was actually lifted. Every state change is saved immediately, so closing or killing the app loses nothing.

**Flow.** Today, then day preview, then Start, then one runner page per exercise (A, B, C in plan order), then the summary. The user can jump to any exercise at any time; the order is guidance.

**Runner page layout** (portrait, one-handed use at the gym): header with day label, elapsed workout time and “Exercise 2 of 3”; the exercise card with name, expandable description and note; the set list with the current set highlighted and editable; the countdown; one large primary button at the bottom within thumb reach; secondary actions below it.

### One button per set

The primary button has one job: it marks the end of the current set and restarts the rest countdown. There is no “start set” action. The countdown keeps running, into negative time, while the next set is performed, and restarts when that set ends. The countdown therefore always shows the time since the last set ended, measured against the resolved rest.

- **Label.** **Start rest** (a constant in the strings module).
- **Press.** Marks the current set done with the reps and weight shown (planned or edited), stores `completedAt` and `intervalSec`, restarts the countdown from the maximum rest resolved for the set just completed, and makes the next set current.
- **Before the first set** of a workout no countdown is running; the display reads “No rest running”. The first press starts it.
- **Last set of an exercise, more exercises follow.** Same press. The countdown then covers the break before the next exercise, using the rest of the set just finished, and the next exercise opens with its first set current.
- **Last set of the workout.** The label becomes **Finish workout**. No countdown starts and the summary opens.
- **Warm-up sets.** If the setting `restTimerForWarmups` is off, pressing on a warm-up set clears the countdown instead of restarting it.
- **Attempt sets** (test week). After the press, a Made or Missed choice appears; either one completes the set, stores `outcome` and restarts the countdown.
- **Per-side exercises.** The set row shows “each side”. One press covers the set; there are no left and right buttons.
- **Optional sets** (including the extra sets of a count range) are dimmed and have a **Skip** action. They never block an exercise from counting as complete.
- **Skip an exercise.** A **Skip** button on the exercise card leaves its remaining sets not done and opens the next exercise. The countdown is not affected.
- **Undo.** After a press, Skip or a set edit, a 5-second undo message restores the previous state, including the countdown exactly as it was. After skipping or removing an exercise or set it stays for 8 seconds.
- **Manual correction.** Tapping a row’s done mark toggles it and corrects the record without touching the countdown.

### Adjusting sets, reps and weight on the day

Plan values are defaults only. The user can change them at any moment, before or after a set is completed, without changing the plan or the log’s planned values.

- **RUN-1 (Must)** The current set shows reps and weight as steppers pre-filled from the plan, with the step set by `weightStepKg`. Tapping any set row opens the same editor. A weight prescribed in the plan can be changed in the same way, for example when the planned weight could not be lifted. A weight change offers “apply to remaining sets”, on by default.
- **RUN-2 (Must)** The number of sets can change: add a set, or remove a set that is not yet done. Added sets are stored with `extra: true`. With a count range, the minimum number of sets is required and the sets up to the maximum appear as optional extras.
- A complex has one number per part, so a missed jerk can be recorded as 1+0.
- The actual values are stored on each set and the planned values stay beside them, so History can show plan against actual.
- When the plan gives no weight, the field starts from the last weight used for that exercise, shown as “last: 20 kg”. A set may be completed with no weight (bodyweight work).

### Rest countdown

**Resolved rest** is a Range from the resolution order in section 4. A single number n is treated as min = max = n.

**Display.** The countdown starts at the **maximum** rest at each press and counts down, `remaining = max − elapsed`. It keeps running past zero into negative time, shown as `−0:12`, until the next press. Colour states: neutral until the minimum is reached; green with “Ready when you are” from the minimum to the maximum; amber after the maximum.

**Beeps.** The same pattern is applied around both the minimum and the maximum rest time. For each end point E (the minimum, then the maximum; one set only if they are equal):

- one beep 30 seconds before E,
- one beep 20 seconds before E,
- one beep 10 seconds before E,
- one beep every second for the last 5 seconds before E (5, 4, 3, 2, 1),
- a longer, higher-pitched end tone at E.

Beeps whose time falls at or before the start of the rest are dropped. Beeps that land on the same second are merged into one. There are no beeps in negative time. Because the countdown restarts at the end of every set, beeps can sound while the next set is being performed if the lifter starts early; that is accepted.

Worked example, minimum 60 s and maximum 120 s:

| Elapsed | Display | Sound |
| --- | --- | --- |
| 30 s | 1:30 | Beep (30 s before the minimum) |
| 40 s | 1:20 | Beep (20 s before the minimum) |
| 50 s | 1:10 | Beep (10 s before the minimum) |
| 55–59 s | 1:05–1:01 | Beep every second |
| 60 s | 1:00 | End tone: minimum reached, state turns green |
| 90 s | 0:30 | Beep (30 s before the maximum) |
| 100 s | 0:20 | Beep (20 s before the maximum) |
| 110 s | 0:10 | Beep (10 s before the maximum) |
| 115–119 s | 0:05–0:01 | Beep every second |
| 120 s | 0:00 | End tone: maximum reached, state turns amber |
| after 120 s | −0:01 and below | Silent; keeps counting until the next press |

**Button label.** The primary button reads “Start rest” when no rest is running. From the press until the countdown reaches 0:00 it reads “Resting…”, and after that it reads “Start rest” again. Only the label changes: the button can be pressed at any time and always marks the current set done and restarts the rest.

**Controls (Could).** +15 s and −15 s buttons shift both the minimum and maximum for the current rest and rebuild the beep schedule. Not needed for v1.

**Implementation requirements**

- Time is absolute. The live state stores `restStartedAt` (epoch milliseconds), `restMinSec` and `restMaxSec`; the display is computed from `now − restStartedAt` on a 250 ms tick while visible. Never count ticks.
- The beep schedule is a pure function `beepOffsets(minSec, maxSec)` returning elapsed-second offsets and end-tone times, unit-tested against the worked examples above and these cases: min equal to max; min below 30; max minus min below 10.
- On every press, cancel all scheduled sound and schedule every beep of the new rest on the Web Audio clock (`AudioContext.currentTime + offset`), so timing does not depend on throttled JavaScript timers. If the audio context is suspended, fall back to firing beeps from the tick.
- Create and resume the `AudioContext` inside the click handler of the primary button, as browsers require a user gesture. After a reload the context is suspended: show a “Tap to enable sound” banner.
- On returning from background or after a reload, recompute from `restStartedAt`, fire only beeps due within the last second, and schedule the remaining ones. Never replay missed beeps.
- Use the Screen Wake Lock API during a session (setting `keepScreenAwake`, default on) and re-acquire it when the page becomes visible again. Web apps cannot guarantee sound while a phone is locked, so keeping the screen awake is the supported way to run a workout; verify behaviour on the target devices.
- Vibrate on each beep where `navigator.vibrate` exists (not iOS Safari). Sound and vibration are separate settings.
- Beep tone and length, and the end-tone pitch and length, are constants in one config module.

### Skipping and redoing a whole day

- **RUN-3 (Must)** Skip day. From Today and from the day preview, “Skip day” marks the training day as skipped, with an optional note such as “busy week”. It creates a session with status `skipped` and no entries. The schedule does not shift and other days are unaffected. History and the overview show the day as skipped. “Unskip” on that day removes the skipped session so the day is planned again.
- **RUN-4 (Must)** Redo day. On a completed, skipped or in-progress day, Redo starts a fresh session from the log’s copy of the day, with every set reset to the planned values. The previous session is kept and marked `superseded`: it is shown dimmed in History and ignored by totals, personal bests and charts. Redo asks for confirmation.
- **RUN-5 (Should)** Discard an in-progress session, with confirmation. The session is deleted and the day is planned again.

### Persistence and resume

- **RUN-6 (Must)** Start a session from the next unfinished day of a log, or from any day chosen in the log’s overview. A session with status `in-progress` is created immediately.
- **RUN-7 (Must)** The live state is stored in the session as `runner`: `entryIndex`, `setIndex`, `restStartedAt`, `restMinSec`, `restMaxSec`. The countdown is running when `restStartedAt` is present. It is written on every change, with no debounce for set completion.
- **RUN-8 (Must)** If an in-progress session exists, Today shows a Resume card. Resuming restores the current set and the countdown from the stored timestamps.
- **RUN-9 (Must)** A header clock shows elapsed workout time computed from `startedAt`.

### Finishing

- **RUN-10 (Must)** Finish workout shows a summary: exercises completed, sets done versus planned, total volume (kg × reps) and duration, with an optional note and optional session RPE (1 to 10). Finishing with unfinished sets is allowed; they stay not done.
- **RUN-11 (Should)** Optional per-set RPE entry, switched on in settings.
- **RUN-12 (Should)** Highlight a personal best on the summary: the heaviest completed work or made-attempt set for an exercise, matched by exercise name.

## 8. History and progress

- **HIS-1 (Must)** History list of sessions, newest first, grouped by training log. Each row shows date, week and day label, sets done versus planned and duration. Skipped days appear with a Skipped tag; superseded sessions (replaced by Redo) are dimmed. Tapping a row opens the session detail: every exercise with planned versus actual reps and weight per set, interval between sets, notes and RPE.
- **HIS-2 (Must)** Edit a past session (correct a weight, mark a set done or not done, change the note) and delete a session, with confirmation.
- **HIS-3 (Must)** Training log overview: a grid of weeks and days showing completed, skipped, in progress and planned days with their planned dates, and rest days as gaps. Tapping a day opens its session or the day preview, where Skip day and Redo day live.
- **HIS-4 (Should)** Per-exercise history: every completed result for an exercise, newest first, with a simple line chart of the heaviest completed set over time. Exercises are matched across plans by normalised name (trimmed, lower-case), because ids differ between plans. Superseded sessions are ignored.
- **HIS-5 (Should)** Personal best marker on sets and in exercise history: the heaviest completed work set or made attempt for each exercise. Superseded sessions are ignored.
- **HIS-6 (Could)** After a test week, a “current maxes” panel listing the heaviest made attempt per lift.
- **HIS-7 (Could)** Calendar view of sessions.

## 9. Settings, import and export

**Settings** (stored locally and synced when signed in)

| Setting | Values | Default |
| --- | --- | --- |
| Default rest when a plan gives none | seconds | 90 |
| Weight stepper | kg | 2.5 |
| Sound | on, off, volume | on |
| Vibration | on, off | on |
| Keep screen awake during a workout | on, off | on |
| Rest timer after warm-up sets | on, off | on |
| Per-set RPE entry | on, off | off |
| Theme | system, light, dark | system |

Weights are kilograms only in v1.

**Import and export.** The app reads and writes only its own JSON files: plans, training logs and backups. Spreadsheets, CSV and other formats are not supported.

- **IMP-1 (Must)** Export a plan as `<plan-name>.plan.json` through a file download, and through the Web Share API with a file where the device supports it.
- **IMP-2 (Must)** Import from a file picker, drag and drop, or pasted JSON text. The flow is: parse, detect `type`, migrate by `schemaVersion`, validate, show a summary (name, weeks, days, warnings), resolve an id conflict (Replace or Import as copy), confirm, save.
- **IMP-3 (Must)** Validation errors are readable and name the location, for example `weeks[3].days[1].exercises[0].sets[0].reps: expected an integer, a range or an array of integers`. A failed import saves nothing.
- **IMP-4 (Must)** A file with a newer `schemaVersion` than the app supports is refused with a message to update the app. A file with an unknown `type` is refused.
- **IMP-5 (Must)** Export a training log as `<log-name>.log.json` (it contains the plan copy, the schedule and all sessions) and a full backup (`type: backup`: all plans, logs and settings).
- **IMP-6 (Must)** Round trip: exporting then importing yields identical data, except for ids regenerated by Import as copy.
- **IMP-7 (Should)** Normalisation on import: assign missing nested ids, trim strings, drop unknown fields.
- **IMP-8 (Should)** Restoring a backup offers Merge (union by id, rules in section 10) or Replace everything.
- **IMP-9 (Should)** A “Load sample plan” action on first run that imports the plan in Appendix B.
- **IMP-10 (Must)** Imported text is data. It is rendered as text only (never as HTML), never evaluated, and files above 5 MB are refused.

## 10. Accounts, Google Drive storage and sync

The app has two storage modes. **Local only** is the default and needs no account. **Signed in with Google** keeps the same data in the user’s own Google Drive and syncs it between devices. In both modes the UI reads and writes the local database; sync is a background process.

**Local mode**

- **ACC-1 (Must)** Everything works without signing in. Data lives in IndexedDB. The app calls `navigator.storage.persist()` and, on first run, tells the user that browser storage can be cleared and that export or signing in protects against that. Safari may evict site data that has not been used for about a week; an installed home-screen app is not affected by that rule. Verify on device.

**Sign-in**

- **ACC-2 (Must)** “Sign in with Google” uses Google Identity Services in the browser (token model, no backend, no client secret). Scopes: `https://www.googleapis.com/auth/drive.appdata` for storage, plus `openid`, `email` and `profile` to show the account name.
- **ACC-3 (Must)** Access tokens are kept in memory only and last about an hour. The browser flow gives no refresh token, so the app requests a new token silently when it needs one. If Google needs interaction, the app shows a “Reconnect” button and continues in local mode meanwhile; nothing is lost. The app stores only a signed-in flag and the account email as a hint.
- **ACC-4 (Must)** Sign out revokes the token and asks whether to keep the local copy (default) or clear it.
- **ACC-5 (Must)** The OAuth client id lives in one config file. A README section documents the Google Cloud setup: create a project, enable the Drive API, configure the consent screen, create a Web client id, and add the GitHub Pages origin and `http://localhost:<port>` as authorised JavaScript origins. The consent screen should be published, because test mode expires consents; `drive.appdata` is a non-sensitive scope, so verification should not be required. Confirm both points when setting up.

**Where data is stored.** Drive’s hidden **appDataFolder**: private to this app, not shown in the Drive web UI, removable by the user from their Google account settings. Users who want visible copies export plans and logs from the app and keep them wherever they like. One file per entity keeps uploads small and conflicts rare:

| File | Contents |
| --- | --- |
| `plan-<id>.json` | A plan, in the export format. |
| `log-<id>.json` | A training log: its plan copy, schedule and sessions. |
| `settings.json` | Settings. |

Files are the same JSON as exports and carry `updatedAt`. A deleted plan or log is kept as a tombstone (`{ schemaVersion, type: "tombstone", entity, id, deletedAt, updatedAt }`, content removed) and purged after 30 days, so deletions propagate to other devices.

**Sync behaviour**

- **SYN-1 (Must)** Offline-first. Every change is saved locally first and marked dirty. Sync runs on app start, after sign-in, about 5 seconds after the last change, when the page becomes visible, when the network returns, and on a manual “Sync now”.
- **SYN-2 (Must)** Pull: list the files in appDataFolder with their `modifiedTime` and compare with the stored sync metadata (`remoteFileId`, `remoteModifiedTime`, `dirty`). Download what changed. Push: upload dirty entities. Check `modifiedTime` just before overwriting a file to detect a concurrent change.
- **SYN-3 (Must)** Merge rules, never silently dropping data:
  - Training log: sessions are merged by session id; for the same id the version with the later `updatedAt` wins. Log-level fields (name, status, schedule and the plan copy) use the later `updatedAt`.
  - Plan: the later `updatedAt` wins, and the losing version is kept as a new plan named “\<name> (conflict \<date>)”.
  - Settings: later `updatedAt` wins.
  - Tombstone against edit: the edit wins if its `updatedAt` is later, otherwise the item is deleted.
- **SYN-4 (Must)** First sign-in with data on both sides asks: **Merge** (recommended), **Use cloud data** (discard this device’s data) or **Use this device’s data** (overwrite the cloud).
- **SYN-5 (Must)** A visible status: Synced, Syncing, Offline, Needs sign-in, Error with a retry action. Failures retry with exponential backoff; quota and rate-limit errors are shown plainly.
- **SYN-6 (Should)** A running workout is never interrupted by sync, and a session that is in progress on this device is pushed no more often than every 30 seconds.

**Privacy.** Data exists only in the user’s browser and in the user’s own Drive. There are no analytics, no third-party trackers and no server of our own. The app includes a short privacy note stating this.

## 11. PWA requirements

- **PWA-1 (Must)** Web app manifest: `name` RhinOwLifts, `short_name` RhinOwLifts, `start_url` `./`, `scope` `./`, `display` `standalone`, `theme_color` burgundy, `background_color`, icons at 192 and 512 pixels plus a 512 maskable icon. Until a logo exists, use a plain burgundy placeholder icon. A shortcut “Today’s workout” is a Should.
- **PWA-2 (Must)** Service worker precaches the app shell and all built assets so the app starts and runs fully offline. Google API requests are never cached.
- **PWA-3 (Must)** Update flow: a new version waits in the background and the app shows “Update available, reload”. The app never reloads itself while a workout is in progress.
- **PWA-4 (Must)** Installability: HTTPS (provided by GitHub Pages), valid manifest and service worker. Where the browser fires `beforeinstallprompt` (Chrome on Android), show an Install button in Settings. On iOS, which has no install prompt, show a one-time hint: Share, then Add to Home Screen.
- **PWA-5 (Must)** iOS home-screen support: `apple-touch-icon`, `apple-mobile-web-app-capable`, `viewport-fit=cover` and safe-area insets (`env(safe-area-inset-*)`) so the bottom button clears the home indicator.
- **PWA-6 (Must)** An offline indicator, and clear messages for features that need the network (only sign-in and sync).
- **PWA-7 (Should)** Local notifications at the end of a rest while the page is hidden. Permission is requested only after a user action, never at load.
- **PWA-8 (Must)** All paths in the build are relative so the app works under `/<repo-name>/` on GitHub Pages and at the root of a custom domain.

## 12. Non-functional requirements

| Area | Requirement |
| --- | --- |
| Performance | Initial JavaScript at most 300 KB gzipped. Interactive in under 2 seconds on a mid-range phone on 4G. Runner taps respond in under 100 ms. |
| Offline | Every feature except sign-in and sync works with no network. |
| Reliability | No data loss. Set completion is written to IndexedDB immediately; other edits within 500 ms. Abrupt app termination loses at most the last action. Storage quota errors are caught and shown. |
| Accessibility | WCAG 2.2 AA contrast. Touch targets at least 48 by 48 CSS pixels. Every control labelled for screen readers, for example “Set 3, 5 reps at 100 kilograms, not done”. Respects `prefers-reduced-motion` and `prefers-color-scheme`. The countdown is not conveyed by colour alone. |
| Browser support | Current and previous major versions of Chrome and Edge, Safari on iOS 16.4 or later (needed for wake lock in installed apps), Firefox. Primary targets: Chrome on Android and Safari on iOS, both as installed apps. |
| Security | A strict Content Security Policy allowing only the app’s own origin and the Google endpoints needed for sign-in and Drive. No inline scripts and no `eval`. User text is rendered with text nodes, never as HTML. No secrets in the repository. |
| Privacy | No analytics or third-party trackers. Data only in the browser and the user’s Drive. |
| Internationalisation | English only in v1. All user-visible strings in one module. Number and date formatting through `Intl`. |
| Scale | Plans up to 52 weeks of 7 days with 10 exercises per day, and five years of sessions, without noticeable slowdown. |
| Maintainability | Domain logic (validation, migration, scheduling, set formatting, beep schedule, merge rules) in pure functions with at least 80% line coverage. Linting and type checking in CI. |
| Build and release | GitHub Actions: install, lint, type check, test, build, deploy to Pages on push to `main`. A pull request build runs the same steps without deploying. |

## 13. Screens and navigation

Mobile-first, portrait. A bottom tab bar has four tabs: **Today**, **Plans**, **History** and **Settings**. The runner and the editors are full-screen and hide the tab bar. Routing uses URL hashes. Training logs live under History.

| Screen | Route | Purpose and key elements |
| --- | --- | --- |
| Today | `#/today` | A Resume card for an in-progress session. For every active log: its name, next unfinished training day, planned date and status (today, upcoming, overdue), the day’s exercises with editable sets, reps and weight with − and + (fixed values from the plan, ranges from the last session of the same day), the plates per side for barbell weights, and Start and Skip day. On a rest day: “Rest day” and the next workout date. With no active log: a prompt to schedule a plan or load the sample. |
| Plans | `#/plans` | Plan list with create, import, schedule, duplicate, export, delete. |
| Plan detail | `#/plans/:planId` | Schedule, then tabs: Weeks (rows of day cells for training and rest days, week kind tags), Progression (`/progression`), Load (`/load`), Manage (`/manage`: Edit, Export). |
| Scheduler | `#/plans/:planId/schedule` | Log name, start date with weekday, week-by-week review of dates and weekdays, Schedule. |
| Plan editor | `#/plans/:planId/edit/...` | Drill-down editor for weeks (grid of calendar days), days, entries and set groups; exercise library; plan settings including week length. |
| History | `#/history` | Training logs (active and finished) and the session list. |
| Training log | `#/history/logs/:logId` | Name, status and progress, then tabs: Weeks (days with planned dates and status, current maxes), Progression (`/progression`), Load (`/load`), Manage (`/manage`: rename, mark completed or abandoned; shift remaining days, mark days done up to, refresh from plan; export; delete). Changing tab adds no history step, so Back leaves the log or plan. |
| Day preview | `#/history/logs/:logId/days/:dayId` | Exercises and set notation for the day; Start, Skip day, Redo day, edit upcoming day. |
| Workout runner | `#/session/:sessionId` | Section 7. |
| Workout summary | `#/session/:sessionId/summary` | Totals, note, RPE, personal bests, Finish. |
| Session detail | `#/history/sessions/:sessionId` | Planned versus actual per set; edit and delete. |
| Exercise history | `#/history/exercise/:name` | Results list and progress chart. |
| Import and export | `#/settings/data` | Import (file, drop, paste), export plan, log or backup. |
| Settings | `#/settings` | Section 9 settings, install button, privacy note, version. |
| Account and sync | `#/settings/account` | Sign in or out, sync status, Sync now, first-sign-in merge choice. |

**Visual direction.** Burgundy is the brand colour, with a starting value of `#800020`. In the dark theme a lighter burgundy tint is used so text and controls keep WCAG AA contrast. The interface is high contrast with large type, readable in poor gym lighting. The primary runner button is the largest element on the screen and always reachable by the thumb. The logo comes later; v1 ships with a plain placeholder icon.

## 14. Milestones and build order

Each milestone ends with a working, deployed app. Sync comes last, but the storage abstraction exists from milestone 1, so adding Drive does not change the UI.

1. **Foundation.** Repository, TypeScript and Vite, CI deploying to GitHub Pages, installable offline app shell, IndexedDB storage layer behind `StorageProvider`, schema validation and migration module, sample plan loads. Exit: the empty app installs on a phone and opens offline.
2. **Plans.** Plan list, plan detail, import and export of plans, then the plan editor with the week grid. Exit: a plan equivalent to the reference spreadsheet can be built in the editor, exported and imported again unchanged.
3. **Scheduler and training logs.** Scheduler, log creation with the plan copy, `buildSchedule` with its unit tests, Today screen, shifting remaining days, several active logs. Exit: the scheduling table in section 5 is reproduced.
4. **Workout runner.** One-button set tracking, editing of reps, weight and sets, rest countdown with beeps, skip and redo day, persistence and resume, summary. Exit: a full day of the sample plan runs on a real phone, including a screen-on rest of 2 minutes with correct beeps.
5. **History and progress.** Session list and detail, log overview, exercise history, personal bests.
6. **Google sign-in and Drive sync.** Sign-in, appDataFolder storage, sync engine, merge rules and conflict copies, status UI. Exit: two devices converge after offline edits on both.
7. **Hardening.** Accessibility pass, offline and iOS testing, performance budget, privacy note, README and Google Cloud setup guide.

## 15. Acceptance scenarios

The sample plan in Appendix B has 3 weeks and 7 training days: week 1 (3 days), week 2 deload (3 days) and a test week (1 day), in a 7-day cycle. The scenarios below use it.

1. **Import and round trip.** Import the sample plan. It shows 3 weeks and 7 training days. Export it and import the file again as a copy: the data is identical except for ids.
2. **Invalid file.** Import a file where one `reps` value is a string. The error names the path (for example `weeks[0].days[0].exercises[1].sets[0].reps`) and nothing is saved.
3. **Newer format.** Import a file with `schemaVersion` 99. It is refused with a message to update the app.
4. **Scheduling.** Schedule the sample plan with start Tue 5 Jan 2027: planned dates are 5, 7, 9, 12, 14, 16 and 19 January. Start Mon 4 Jan gives 4, 6, 8, 11, 13, 15 and 18 January. Start Wed 6 Jan gives 6, 8, 10, 13, 15, 17 and 20 January. With the plan’s week length set to 8, the review step shows the weekdays drifting.
5. **Plan edits do not touch logs.** After scheduling, change a weight in the plan. The existing log still shows the old weight. A log scheduled afterwards shows the new one.
6. **Several logs.** Schedule the sample plan twice with different names and start times. Both appear on Today, and on a day when both are planned both are listed.
7. **Late start and shift.** Start Day 1 two days after its planned date. The app offers to shift the remaining days by 2 days. Shift moves every unfinished day; Keep leaves the dates.
8. **One button per set.** The runner shows one button, Start rest. While a rest is counting down (before 0:00) its label reads “Resting…”, and it goes back to “Start rest” at 0:00; pressing it works the same in both states. Pressing it after set 1 marks the set done and starts a countdown from the maximum rest. The countdown keeps running, and goes negative if the maximum passes, while set 2 is performed. Pressing again at the end of set 2 restarts it from the maximum.
9. **Rest beeps.** With min 60 s and max 120 s the beeps sound at elapsed 30 s, 40 s, 50 s, every second from 55 to 59 s, the end tone at 60 s, then 90 s, 100 s, 110 s, every second from 115 to 119 s and the end tone at 120 s. The end tones are longer and higher than the beeps. After 120 s the display goes negative and stays silent. With min equal to max (90 s) there is one sequence ending at 90 s.
10. **Timer survives interruption.** Start a rest, switch to another app for 45 seconds, return: the display shows the correct time, no missed beeps are replayed and later beeps still sound. Reload the page mid-rest: the countdown continues from the stored start time.
11. **Changes on the day.** On a set planned at 102.5 kg, change the weight to 100 kg with “apply to remaining sets”: the remaining sets show 100 kg, and History shows planned 102.5 and actual 100. Add an extra set, remove an unfinished set, and change the reps of a done set. For a plan with 3 to 4 sets, the fourth set is optional and has Skip.
12. **Skip an exercise.** After set 2 of 5, tap Skip on the exercise: sets 3 to 5 stay not done, the next exercise opens and the countdown is unaffected.
13. **Skip and redo a day.** Skip Day 2 with a note: it shows as skipped and no dates move. Redo a completed Day 1: a fresh session starts with planned values, the old one is dimmed in History and ignored by personal bests and charts.
14. **Special set types.** A per-side exercise shows “each side” and needs one press per set. A complex set shows “1 Clean + 1 Jerk” and allows 1+0 to be recorded. An attempt set asks Made or Missed.
15. **Offline workout.** With the network off, run and finish a full day. The session is in History.
16. **Sync.** Sign in on device A and B. Edit the same plan on both while offline, then go online: both devices show one winning plan and a conflict copy. Sessions recorded on both devices for the same log appear on both.
17. **Resume.** Kill the app mid-workout and reopen it: Today offers Resume at the same set with the countdown still running from its stored start.
18. **Install and update.** The app installs on Android Chrome and iOS Safari, starts offline, and shows “Update available” after a new deployment without reloading during a workout.

## 16. Decisions and open questions

**Decided**

- Name: RhinOwLifts. Burgundy is the brand colour; the logo comes later.
- Technology: TypeScript, Vite and Preact, built in GitHub Actions and published as static files on GitHub Pages.
- Training logs: scheduling copies the plan into a training log; plan edits never change existing logs.
- Several active logs at once are supported.
- One button per set (Start rest) and a continuously running, rolling rest countdown.
- Rest runs after the last set of an exercise as well.
- Beeps as specified in section 7, with a longer, higher-pitched end tone at the minimum and the maximum rest.
- Locked phone: the supported mode keeps the screen awake during a workout.
- Drive storage is the hidden appDataFolder. Users export plans and logs when they want visible copies.
- Kilograms only in v1.
- **Time between sets.** The app no longer marks when a set starts, so it records the interval between set completions (`intervalSec`), not the true rest.
- **Shifting.** A skipped day does not move other days, and a late start only shifts the schedule when the user agrees.

## Appendix A: Plan JSON Schema

JSON Schema draft 2020-12 for `type: training-plan`, `schemaVersion: 1`. The same schema is delivered as the file `plan.schema.json`. JSON Schema cannot express the following, so the importer must also check them in code (the semantic validation step) and report errors with a path:

- In every Range, and in every `{ min, max }` for sets, reps, weight and rest, `min` is at most `max`.
- Each entry’s `exercise` is a key of `exercises`.
- When `reps` is an array, the exercise has `parts` with the same number of entries.
- Each week lists at most `weekLengthDays` days (7 when absent).
- Ids are unique within the file. Nested ids are optional and generated on import.

A deleted entity in Drive is stored as a tombstone: `{ "schemaVersion": 1, "type": "tombstone", "entity": "training-plan" or "training-log", "id": "...", "deletedAt": "...", "updatedAt": "..." }`.

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "$id": "https://schemas.invalid/training-plan.v1.json",
  "title": "Training plan (schemaVersion 1)",
  "type": "object",
  "required": ["schemaVersion", "type", "id", "name", "exercises", "weeks"],
  "properties": {
    "schemaVersion": { "const": 1 },
    "type": { "const": "training-plan" },
    "id": { "type": "string", "minLength": 1 },
    "name": { "type": "string", "minLength": 1 },
    "description": { "type": "string" },
    "updatedAt": { "type": "string", "format": "date-time" },
    "weekLengthDays": { "type": "integer", "minimum": 1, "maximum": 28, "default": 7 },
    "defaults": {
      "type": "object",
      "properties": { "restSec": { "$ref": "#/$defs/Range" } }
    },
    "exercises": {
      "type": "object",
      "propertyNames": { "pattern": "^[A-Za-z0-9_-]+$" },
      "additionalProperties": { "$ref": "#/$defs/Exercise" }
    },
    "weeks": { "type": "array", "items": { "$ref": "#/$defs/Week" } }
  },
  "$defs": {
    "Range": {
      "description": "A number, or { min, max }. Semantic rule: min <= max.",
      "oneOf": [
        { "type": "number", "minimum": 0 },
        {
          "type": "object",
          "required": ["min", "max"],
          "properties": {
            "min": { "type": "number", "minimum": 0 },
            "max": { "type": "number", "minimum": 0 }
          },
          "additionalProperties": false
        }
      ]
    },
    "PosIntRange": {
      "description": "{ min, max } of whole numbers, both at least 1. Semantic rule: min <= max.",
      "type": "object",
      "required": ["min", "max"],
      "properties": {
        "min": { "type": "integer", "minimum": 1 },
        "max": { "type": "integer", "minimum": 1 }
      },
      "additionalProperties": false
    },
    "Count": {
      "description": "Number of sets: a whole number, or { min, max }. With a range the first min sets are required and the rest are optional.",
      "oneOf": [
        { "type": "integer", "minimum": 1 },
        { "$ref": "#/$defs/PosIntRange" }
      ]
    },
    "Reps": {
      "description": "An integer, a range, or an array of integers (a complex: one entry per exercise part).",
      "oneOf": [
        { "type": "integer", "minimum": 1 },
        { "$ref": "#/$defs/PosIntRange" },
        { "type": "array", "minItems": 2, "items": { "type": "integer", "minimum": 1 } }
      ]
    },
    "Exercise": {
      "type": "object",
      "required": ["name"],
      "properties": {
        "name": { "type": "string", "minLength": 1 },
        "description": { "type": "string" },
        "parts": { "type": "array", "minItems": 2, "items": { "type": "string", "minLength": 1 } },
        "perSide": { "type": "boolean" },
        "defaultRestSec": { "$ref": "#/$defs/Range" }
      }
    },
    "Week": {
      "type": "object",
      "required": ["label", "days"],
      "properties": {
        "id": { "type": "string" },
        "label": { "type": "string", "minLength": 1 },
        "kind": { "enum": ["normal", "deload", "test"], "default": "normal" },
        "note": { "type": "string" },
        "days": {
          "description": "Consecutive calendar days of the week, starting at day 1. At most weekLengthDays entries; days after the last entry are rest days.",
          "type": "array",
          "items": { "$ref": "#/$defs/Day" }
        }
      }
    },
    "Day": {
      "oneOf": [
        { "$ref": "#/$defs/TrainingDay" },
        { "$ref": "#/$defs/RestDay" }
      ]
    },
    "TrainingDay": {
      "type": "object",
      "required": ["label", "exercises"],
      "properties": {
        "id": { "type": "string" },
        "label": { "type": "string", "minLength": 1 },
        "note": { "type": "string" },
        "rest": { "const": false },
        "exercises": { "type": "array", "minItems": 1, "items": { "$ref": "#/$defs/ExerciseEntry" } }
      }
    },
    "RestDay": {
      "type": "object",
      "required": ["rest"],
      "properties": {
        "id": { "type": "string" },
        "label": { "type": "string" },
        "note": { "type": "string" },
        "rest": { "const": true }
      },
      "additionalProperties": false
    },
    "ExerciseEntry": {
      "type": "object",
      "required": ["exercise", "sets"],
      "properties": {
        "id": { "type": "string" },
        "exercise": { "type": "string", "minLength": 1 },
        "note": { "type": "string" },
        "sets": { "type": "array", "minItems": 1, "items": { "$ref": "#/$defs/SetGroup" } }
      }
    },
    "SetGroup": {
      "type": "object",
      "required": ["reps"],
      "properties": {
        "type": { "enum": ["warmup", "work", "attempt"], "default": "work" },
        "count": { "$ref": "#/$defs/Count", "default": 1 },
        "reps": { "$ref": "#/$defs/Reps" },
        "weightKg": { "$ref": "#/$defs/Range" },
        "restSec": { "$ref": "#/$defs/Range" },
        "optional": { "type": "boolean", "default": false },
        "note": { "type": "string" }
      }
    }
  }
}
```

## Appendix B: Example plan

The sample plan used by the acceptance scenarios and shipped as the first-run “Load sample plan” (also delivered as `sample-plan.json`). It uses a 7-day week with rest days written between the training days (`{ "rest": true }`; the last two days of each week are implied rest), a library with a complex (`clean-jerk`) and a per-side exercise (`db-row`), a range of reps, a range of sets (`front-squat`, 3 to 4), a deload week, and a test week with a warm-up ramp, attempts and an optional attempt. Nested ids are left out on purpose; the importer generates them.

```json
{
  "schemaVersion": 1,
  "type": "training-plan",
  "id": "6b1f1d3e-3c1a-4b6e-9a57-2f0d6a1b7c11",
  "name": "Sample 3-day strength plan",
  "description": "Two training weeks (the second a deload) and a one-day test week.",
  "updatedAt": "2026-12-17T09:00:00Z",
  "weekLengthDays": 7,
  "defaults": { "restSec": { "min": 90, "max": 150 } },
  "exercises": {
    "snatch": {
      "name": "Snatch",
      "description": "Bar from the floor to overhead in one movement. Keep the bar close."
    },
    "back-squat": {
      "name": "Back squat",
      "description": "High bar, full depth.",
      "defaultRestSec": { "min": 150, "max": 210 }
    },
    "clean-jerk": {
      "name": "Clean & jerk",
      "description": "One clean and one jerk per set, without putting the bar down.",
      "parts": ["Clean", "Jerk"]
    },
    "front-squat": { "name": "Front squat" },
    "ring-row": { "name": "Ring rows", "defaultRestSec": 60 },
    "db-row": { "name": "One-arm dumbbell row", "perSide": true, "defaultRestSec": 60 }
  },
  "weeks": [
    {
      "label": "Week 1",
      "kind": "normal",
      "days": [
        {
          "label": "Day 1",
          "exercises": [
            { "exercise": "snatch", "sets": [{ "count": 6, "reps": 2, "weightKg": 50 }] },
            {
              "exercise": "back-squat",
              "note": "Heavy",
              "sets": [{ "count": 5, "reps": 5, "weightKg": 102.5 }]
            }
          ]
        },
        { "rest": true },
        {
          "label": "Day 2",
          "exercises": [
            { "exercise": "clean-jerk", "sets": [{ "count": 5, "reps": [1, 1], "weightKg": 65 }] },
            { "exercise": "front-squat", "sets": [{ "count": { "min": 3, "max": 4 }, "reps": 5, "weightKg": 87.5 }] }
          ]
        },
        { "rest": true },
        {
          "label": "Day 3",
          "exercises": [
            { "exercise": "ring-row", "sets": [{ "count": 3, "reps": { "min": 8, "max": 12 } }] },
            { "exercise": "db-row", "sets": [{ "count": 3, "reps": { "min": 8, "max": 12 } }] },
            {
              "exercise": "back-squat",
              "note": "Volume",
              "sets": [{ "count": 4, "reps": 8, "weightKg": 90 }]
            }
          ]
        }
      ]
    },
    {
      "label": "Week 2 (deload)",
      "kind": "deload",
      "days": [
        {
          "label": "Day 1",
          "exercises": [
            { "exercise": "snatch", "sets": [{ "count": 4, "reps": 2, "weightKg": 50 }] },
            { "exercise": "back-squat", "sets": [{ "count": 3, "reps": 5, "weightKg": 90 }] }
          ]
        },
        { "rest": true },
        {
          "label": "Day 2",
          "exercises": [
            { "exercise": "clean-jerk", "sets": [{ "count": 3, "reps": [1, 1], "weightKg": 62.5 }] },
            { "exercise": "front-squat", "sets": [{ "count": 3, "reps": 3, "weightKg": 77.5 }] }
          ]
        },
        { "rest": true },
        {
          "label": "Day 3",
          "exercises": [
            { "exercise": "ring-row", "sets": [{ "count": 2, "reps": { "min": 8, "max": 12 } }] },
            { "exercise": "db-row", "sets": [{ "count": 2, "reps": { "min": 8, "max": 12 } }] }
          ]
        }
      ]
    },
    {
      "label": "Test week",
      "kind": "test",
      "days": [
        {
          "label": "Squat test",
          "exercises": [
            {
              "exercise": "back-squat",
              "sets": [
                { "type": "warmup", "reps": 3, "weightKg": 80 },
                { "type": "warmup", "reps": 2, "weightKg": 100 },
                { "type": "warmup", "reps": 1, "weightKg": 115 },
                { "type": "attempt", "reps": 1, "weightKg": 140 },
                { "type": "attempt", "reps": 1, "weightKg": 145 },
                {
                  "type": "attempt",
                  "reps": 1,
                  "weightKg": { "min": 147.5, "max": 150 },
                  "note": "If 145 was fast"
                },
                {
                  "type": "attempt",
                  "reps": 1,
                  "optional": true,
                  "note": "Only if the 3rd was clearly fast"
                }
              ]
            }
          ]
        }
      ]
    }
  ]
}
```

## Appendix C: Training log JSON Schema

JSON Schema draft 2020-12 for `type: training-log`, `schemaVersion: 1`, also delivered as `training-log.schema.json`. It references the plan schema of Appendix A as `training-plan.v1.json`, so load that schema first (register it under its `$id`) before compiling this one. A log holds a full copy of its plan, the date of every training day and the sessions; each session copies names and planned values so history does not depend on the plan staying unchanged. In the plan copy every week, day and entry has an `id`, and every `schedule[].dayId` is the `id` of a training day in that copy; JSON Schema cannot check that, so the importer does. The `runner` object exists only while a session is `in-progress`.

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "$id": "https://schemas.invalid/training-log.v1.json",
  "title": "Training log (schemaVersion 1)",
  "type": "object",
  "required": ["schemaVersion", "type", "id", "name", "planId", "startDate", "status", "plan", "schedule", "sessions", "updatedAt"],
  "properties": {
    "schemaVersion": { "const": 1 },
    "type": { "const": "training-log" },
    "id": { "type": "string", "minLength": 1 },
    "name": { "type": "string", "minLength": 1 },
    "planId": { "type": "string", "minLength": 1 },
    "planName": { "type": "string" },
    "startDate": { "$ref": "#/$defs/Date" },
    "status": { "enum": ["active", "completed", "abandoned"] },
    "createdAt": { "type": "string", "format": "date-time" },
    "updatedAt": { "type": "string", "format": "date-time" },
    "plan": {
      "description": "Full copy of the plan taken when the log was scheduled. Every nested id is present. Upcoming days may be edited in the log without changing the plan.",
      "$ref": "training-plan.v1.json"
    },
    "schedule": {
      "description": "One entry per training day, in plan order. Rest days are the gaps between dates.",
      "type": "array",
      "items": {
        "type": "object",
        "required": ["dayId", "date"],
        "properties": {
          "dayId": { "type": "string", "minLength": 1 },
          "date": { "$ref": "#/$defs/Date" }
        }
      }
    },
    "sessions": { "type": "array", "items": { "$ref": "#/$defs/Session" } }
  },
  "$defs": {
    "Date": { "type": "string", "pattern": "^\\d{4}-\\d{2}-\\d{2}$" },
    "Reps": {
      "oneOf": [
        { "type": "integer", "minimum": 0 },
        {
          "type": "object",
          "required": ["min", "max"],
          "properties": {
            "min": { "type": "integer", "minimum": 0 },
            "max": { "type": "integer", "minimum": 0 }
          },
          "additionalProperties": false
        },
        { "type": "array", "minItems": 2, "items": { "type": "integer", "minimum": 0 } }
      ]
    },
    "Range": {
      "oneOf": [
        { "type": "number", "minimum": 0 },
        {
          "type": "object",
          "required": ["min", "max"],
          "properties": {
            "min": { "type": "number", "minimum": 0 },
            "max": { "type": "number", "minimum": 0 }
          },
          "additionalProperties": false
        }
      ]
    },
    "Session": {
      "type": "object",
      "required": ["id", "dayId", "date", "status", "entries", "updatedAt"],
      "properties": {
        "id": { "type": "string", "minLength": 1 },
        "dayId": { "type": "string", "minLength": 1 },
        "weekLabel": { "type": "string" },
        "dayLabel": { "type": "string" },
        "date": { "$ref": "#/$defs/Date" },
        "status": { "enum": ["in-progress", "completed", "skipped", "superseded"] },
        "startedAt": { "type": "string", "format": "date-time" },
        "finishedAt": { "type": "string", "format": "date-time" },
        "note": { "type": "string" },
        "sessionRpe": { "type": "number", "minimum": 1, "maximum": 10 },
        "runner": { "$ref": "#/$defs/Runner" },
        "entries": { "type": "array", "items": { "$ref": "#/$defs/EntryResult" } },
        "updatedAt": { "type": "string", "format": "date-time" }
      }
    },
    "Runner": {
      "description": "Live workout state, kept only while a session is in progress. The countdown is running when restStartedAt is present.",
      "type": "object",
      "required": ["entryIndex", "setIndex"],
      "properties": {
        "entryIndex": { "type": "integer", "minimum": 0 },
        "setIndex": { "type": "integer", "minimum": 0 },
        "restStartedAt": { "type": "integer", "description": "Epoch milliseconds." },
        "restMinSec": { "type": "number", "minimum": 0 },
        "restMaxSec": { "type": "number", "minimum": 0 }
      }
    },
    "EntryResult": {
      "type": "object",
      "required": ["exerciseId", "name", "sets"],
      "properties": {
        "exerciseId": { "type": "string" },
        "name": { "type": "string" },
        "skipped": { "type": "boolean" },
        "note": { "type": "string" },
        "sets": { "type": "array", "items": { "$ref": "#/$defs/SetResult" } }
      }
    },
    "SetResult": {
      "type": "object",
      "required": ["type", "done"],
      "properties": {
        "type": { "enum": ["warmup", "work", "attempt"] },
        "optional": { "type": "boolean" },
        "extra": { "type": "boolean" },
        "planned": {
          "type": "object",
          "properties": {
            "reps": { "$ref": "#/$defs/Reps" },
            "weightKg": { "$ref": "#/$defs/Range" }
          }
        },
        "reps": {
          "description": "Actual reps: an integer, or an array for a complex.",
          "oneOf": [
            { "type": "integer", "minimum": 0 },
            { "type": "array", "minItems": 2, "items": { "type": "integer", "minimum": 0 } }
          ]
        },
        "weightKg": { "type": "number", "minimum": 0 },
        "done": { "type": "boolean" },
        "skipped": { "type": "boolean" },
        "outcome": { "enum": ["made", "missed"] },
        "completedAt": { "type": "string", "format": "date-time" },
        "intervalSec": {
          "type": "number",
          "minimum": 0,
          "description": "Seconds since the previous set of this session was completed (rest plus the set itself). Absent for the first set."
        },
        "rpe": { "type": "number", "minimum": 1, "maximum": 10 },
        "note": { "type": "string" }
      }
    }
  }
}
```
