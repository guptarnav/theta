# lockin

A local-first accountability tracker for CS and math students: one-tap logging, daily targets, streaks, group leaderboards, and a mental math trainer that reproduces arithmetic.zetamac.com and drills weak fact families.

Live: https://guptarnav.github.io/lockin/

## What it does

- One tap on a track tile logs that track's usual session (the last amount used, or about half its daily target), with Undo and Change. The log sheet (`L`, or `+` on mobile) picks a track and an amount with chips and a 15-minute stepper; a note is optional. Nothing requires typing.
- Shows today's remaining time, a composite daily ring, per-track progress for today and for the term, a streak, and a heatmap.
- Group leaderboards (optional, Supabase): sign in, create or join a group with an invite code, and rank by hours, problems, Zetamac best, or streak for today, this week, or the term. Only daily totals are shared.
- Tracks unit progress: LeetCode (NeetCode 150 with spaced re-solves), probability problems (with review of wrong answers), outreach emails (with follow-up flags), and milestone checklists (with a public GitHub commit count where configured).
- Runs a Zetamac clone with per-problem logging, score and latency statistics, a weakness model, and a weakness drill.
- Stores everything in IndexedDB and syncs JSON files to a private GitHub repository.

It is not a focus timer: sessions are logged after the fact in one tap.

## Setup

Requirements: Node 20 or later.

```bash
git clone https://github.com/guptarnav/lockin.git
cd lockin
npm install
npm run dev          # http://localhost:5173/lockin/
```

Tests:

```bash
npm test             # Vitest unit tests
npx playwright install chromium
npm run e2e          # Playwright, desktop 1440px and Pixel 7
```

### Deploy

Pushing to `main` runs `.github/workflows/deploy.yml`: unit tests, build, and deploy to GitHub Pages. In the repository settings, set Pages to "GitHub Actions" (or run `gh api -X POST repos/OWNER/lockin/pages -f build_type=workflow`). The base path is taken from the repository name.

### Data repository and token

1. Create a private repository, for example `lockin-data`, and copy the contents of `data-repo/` into it. That folder holds the weekly report workflow and its script.
2. Create a fine-grained personal access token: GitHub, Settings, Developer settings, Fine-grained tokens. Repository access: only the data repository. Permissions: Contents, read and write. Nothing else.
3. In the app, open Settings, GitHub sync. Enter `owner/lockin-data` and the token, then Save.

The token is stored only in the browser's IndexedDB. It is never written to the repository, the export file, or logs.

On a new device, enter the same settings and use "Restore from GitHub".

## Leaderboards (Supabase)

Leaderboards are optional; without configuration the Friends screen explains how to enable them and the rest of the app is unaffected.

1. Create a free project at supabase.com.
2. In the SQL editor, run `supabase/schema.sql`. It creates `profiles`, `groups`, `group_members`, and `daily_stats` with row-level security, plus the `create_group`, `join_group`, and `leaderboard` functions.
3. Authentication, URL configuration: set the Site URL to the deployed app (for example `https://guptarnav.github.io/lockin/`) and add it to the redirect URLs. Email sign-in works by default; GitHub and Google need their providers enabled.
4. Project settings, API: copy the project URL and the anon public key. In the GitHub repository, Settings, Secrets and variables, Actions, Variables: add `SUPABASE_URL` and `SUPABASE_ANON_KEY`. Redeploy. A copy without build variables can instead enter them in Settings, Leaderboard server.

What is shared, per user per day: total minutes, problems solved (LeetCode solves and re-solves plus probability problems), best 120-second Zetamac score, and streak length. Group members can read each other's rows; nobody else can. Notes, problem names, companies, and raw logs stay on the device and in the private data repository. Totals are published a few seconds after any log or game while signed in.

## Sync

Writes go to IndexedDB immediately. Sync runs on load, every 10 minutes while online, when the browser comes back online, and on demand (tap the status dot, or Settings, Sync now).

- Each record has `id` and `updatedAt`. Deletes are kept as tombstones (`deleted: true`).
- A sync reads each affected file, merges remote and local records by `id` (newer `updatedAt` wins), writes the result with the SHA it read, and retries on a SHA conflict. Merged records are written back locally, so changes from other devices arrive.
- If anything fails, nothing local is discarded: records stay marked as pending and are retried on the next run.
- Status dot: green synced, gray pending or no token, red error (tap for the message).

## Data format

All files are JSON arrays of records.

| Path | Contents |
|---|---|
| `data/logs/YYYY-MM-DD.json` | Hour logs: `trackId`, `minutes`, `note`, `ts` (UTC ms, end time), `day`, `tz`, `source` (`manual` or `zetamac`) |
| `data/zetamac/YYYY-MM-DD.json` | Games: `ts`, `day`, `mode` (`standard` or `drill`), `settings`, `seed`, `score`, `durationS`, `drillFamilies`, `problems` |
| `data/leetcode.json` | One record per problem slug: `status` (`todo`, `alone`, `help`), `minutes`, `date`, `resolveDue`, `history` |
| `data/probability.json` | `source`, `chapter`, `number`, `topic`, `correct`, `minutes`, `day`, `reviewDue` |
| `data/outreach.json` | `company`, `founder`, `date`, `status` (`sent`, `replied`, `call`, `rejected`, `no reply`), `followedUp` |
| `data/milestones.json` | `trackId`, `text`, `done`, `doneDay`, `order` |
| `data/reviews.json` | One record per ISO week (`id` like `2026-51`): `worked`, `didnt`, `change` |
| `data/config.json` | The active term config |
| `reports/week-YYYY-WW.md` | Weekly report written by the Action |

Each Zetamac problem stores `i` (index in the game), `a`, `b`, `op`, `answer`, `ms` (time to correct), `wrong` (wrong keystrokes), `ts`, `seed`, and `family`. Problem `i` of a game is reproducible from the game seed.

Settings also offers a full JSON export and import of every table.

## Days and time zones

Timestamps are stored in UTC. A day ends at the configured boundary hour (default 4:00 local), so work at 1:30 AM counts toward the previous date. The day key is computed when a record is written, in the time zone of the device at that moment, and stored with the record. Moving between time zones therefore never moves past work to a different day. Times are displayed in the browser's current time zone.

## Zetamac

Defaults match arithmetic.zetamac.com:

- Addition: (2 to 100) + (2 to 100)
- Subtraction: addition problems in reverse, `(x + y) - x`
- Multiplication: (2 to 12) x (2 to 100)
- Division: multiplication problems in reverse, `(x * y) / x`
- 120 seconds. An answer is accepted the moment the typed value is correct. Score is the number correct.

Ranges, operations, and duration (30, 60, 120, 300 s) are configurable. Problems come from a seeded mulberry32 generator; `?seed=N` in the URL fixes the seed. Esc abandons a game without saving it.

Only 120-second standard games count toward the score chart, personal best, baseline (mean of the first three such games), and the target (baseline + 10). All games and drills feed latency statistics and log their minutes to the mental math track.

A wrong keystroke is one that lengthens the input and leaves it not a prefix of the answer.

### Fact families

| Family | Rule |
|---|---|
| `add-carry`, `add-nocarry` | Addition where any column carries, or none does |
| `sub-borrow`, `sub-noborrow` | Subtraction where any column borrows, or none does |
| `mul-2` to `mul-12` | Multiplication by the factor from the small range |
| `div-2` to `div-12` | Division by the divisor |
| `mul-big`, `div-big` | Factor or divisor above 12 (custom ranges only) |

Defined in `src/lib/zetamac.ts` (`familyOf`).

### Weakness formula

For each solved problem p in family f, with age a in days relative to today:

```
w_p  = 0.5 ^ (a / 5)                                 half-life of 5 days
L_f  = sum(w_p * ln(ms_p)) / sum(w_p)                recency-weighted mean log latency
E_f  = sum(w_p * [wrong_p > 0]) / sum(w_p)           recency-weighted error rate
```

Only families with `sum(w_p) >= 3` are scored. Across those families:

```
zL_f = (L_f - mean(L)) / sd(L)
zE_f = (E_f - mean(E)) / sd(E)                       (z = 0 when sd = 0)
W_f  = 0.7 * zL_f + 0.3 * zE_f
```

A family is weak when `W_f > 0.5` and it has not graduated. It graduates when, on 3 separate days, its median latency that day was at most 1.2 times that day's overall median latency. A day above 1.2 times resets the count. Defined in `src/lib/weakness.ts`.

### Drill

A drill is a 2-minute session in which 70% of problems are sampled from weak families (weighted by `W_f`) and 30% are standard. If no family is weak yet, the top three families by positive score are used. The header lists the families being drilled.

## Statistics

- Pace: `expected = target * full days elapsed / term length`; `need per day = (target - done) / days left including today`.
- Projection: completion on the end date at the trailing 7-day rate.
- Streak: consecutive days with at least the configured minimum hours (default 4). An unfinished today does not break it.
- The daily insight line is generated only from logged data and is hidden when there is not enough.

## Weekly report

`data-repo/.github/workflows/weekly-report.yml` runs hourly through Sunday and early Monday UTC. `scripts/report.mjs` writes `reports/week-YYYY-WW.md` only when it is Sunday 21:00 in `reportTimezone` from `data/config.json`, so no cron change is needed when the time zone changes. Run the workflow manually to write a report immediately.

The script is generated from this repository so the report and the Review screen use the same code:

```bash
npm run build:report   # writes data-repo/scripts/report.mjs
```

Copy the result into the data repository after changing `src/lib/report.ts`.

## Creating a new term config

A term is a JSON file such as `config/winter-2026.json`:

```json
{
  "id": "spring-2027",
  "name": "Spring 2027",
  "start": "2027-01-12",
  "end": "2027-05-01",
  "timezone": "America/New_York",
  "reportTimezone": "America/New_York",
  "dayBoundaryHour": 4,
  "streakMinHours": 3,
  "accent": "#22C55E",
  "tracks": [
    { "id": "leetcode", "name": "LeetCode", "kind": "leetcode", "unitTarget": 150, "unitLabel": "problems",
      "daily": [{ "from": "2027-01-12", "hours": 1 }] }
  ]
}
```

- `kind` is one of `generic`, `milestones`, `leetcode`, `probability`, `outreach`, `zetamac`. It selects the track page and how units are counted.
- `unitTarget` is the term target in units, or `null` for milestone tracks (the checklist size is the target).
- `daily` is a schedule: each entry applies from its date until the next entry.
- `milestones` (optional) seeds the checklist the first time the track is loaded.
- `githubRepo` (optional, `owner/name`) shows daily commit counts for a public repository.

Four ways to create one, none requiring code changes:

1. Settings, Tracks, "Add from a template": one tap adds a preset track (LeetCode, Mental math, Probability, Problem sets, Proofs, Side project, Internship apps, Reading, Competitive programming, Research, Lecture review, Gym).
2. Settings, Terms, "New term from current": copies the current tracks starting at the current end date. Then edit the dates and targets and Save.
3. Settings, Data, "Import term config": load a JSON file in the format above.
4. Edit tracks directly in Settings (add, remove, reorder, change targets and schedules).

Logged data is shared across terms; each term shows its own date range.

## Keyboard

| Key | Action |
|---|---|
| `L` | Log sheet |
| `Z` | Start a Zetamac game |
| `1` to `7` | Today, Tracks, Zetamac, Friends, Stats, Review, Settings |
| `Cmd K` / `Ctrl K` | Command palette |
| `Esc` | Close a dialog, or abandon a game |

## Project layout

```
config/            term configs
src/lib/           domain logic (day, zetamac, weakness, stats, sync, report)
src/screens/       one file per screen
src/components/    shared UI
src/data/          NeetCode 150
tests/unit/        Vitest
tests/e2e/         Playwright
data-repo/         files for the private data repository
supabase/          leaderboard schema and policies
scripts/           icon generation, report bundling
```

Design and implementation choices are recorded in `DECISIONS.md`.
