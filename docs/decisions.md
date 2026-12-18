# Decisions made after the specification

These override `specification.md` where they differ.

| Topic | Decision |
| --- | --- |
| Primary phone | Android (Chrome, installed app). iOS stays supported. |
| Beeps and silent mode | A setting, `soundInSilentMode` (default off): off keeps music playing, on beeps even when an iPhone is silenced. |
| Google tokens (ACC-3) | No silent refresh. The user taps Reconnect; no backend. |
| Wake lock (section 12) | An installed app on iOS needs 18.4 or later. |
| PWA-7 rest-end notifications | Dropped: not reliable without a push server. |
| Deleted sessions | The log records `deletedSessions` so that merging cannot restore them. |
| Import size limit (IMP-10) | 5 MB for plans, 50 MB for logs and backups. |
| Apply to remaining sets | Applies within the same set group only. |
| Prefill from a range | Minimum weight, maximum reps. |
| Volume | Counts both sides of a per-side exercise and every part of a complex. |
| Acceptance scenario 6 | "Start times" means start dates. |
| Layout | Responsive: phone layout with bottom tabs, side rail from 900 px wide for computer browsers. |
| Reordering (PLN-3) | Up and down buttons for now; drag handles are still to do (hardening). |
| Plan normalisation (IMP-7) | Not yet; unknown fields are tolerated on import. |
