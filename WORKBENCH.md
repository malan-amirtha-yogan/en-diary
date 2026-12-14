# Workbench

Everything needed to get En Diary running on a machine and a phone, in order.
Follow it top to bottom the first time.

Owner: Ravana Yogan. Running this project requires the owner's permission - see
[README.md](README.md#ownership-and-terms).

---

## 1. Prerequisites

| Tool | Version | Notes |
| --- | --- | --- |
| Node.js | 20 LTS or newer | ships npm |
| Python | 3.11 or newer | for the gateway |
| uv | latest | Python env manager, `pip install uv` or `curl -LsSf https://astral.sh/uv/install.sh \| sh` |
| Android phone | Android 8+ | with **Expo Go** installed, on the same Wi-Fi as the machine |
| Gemini API key | - | from Google AI Studio |

Android Studio is only needed if you want an emulator or a native build.
Expo Go on a real phone is enough for day-to-day work.

`python -m venv` is not assumed to work on every machine, so the gateway env is
created with **uv**.

---

## 2. Clone and install the app

```bash
git clone <repository-url> En-Diary
cd En-Diary
npm install
```

## 3. Create the gateway environment

From the repository root:

```bash
uv venv backend/.venv
uv pip install --python backend/.venv/bin/python -r backend/requirements.txt
```

On Windows the interpreter path is `backend/.venv/Scripts/python.exe`.

`npm start` looks for exactly this path. If it is missing, Metro still starts
but the gateway does not, and the app reports that the gateway is unreachable.

## 4. Configure the gateway secrets

```bash
cp backend/.env.example backend/.env
```

Then fill in `backend/.env`:

| Variable | Meaning |
| --- | --- |
| `GEMINI_API_KEY` | your Google AI Studio key |
| `EXTRACTION_MODEL` | `gemini-3.6-flash` |
| `EMBEDDING_MODEL` | `gemini-embedding-001` |
| `API_SECRET` | any long random string you invent; the app sends it as a bearer token |
| `RATE_LIMIT_REQUESTS` | requests allowed per client per window, default `30` |
| `RATE_LIMIT_WINDOW_SECONDS` | window length in seconds, default `60` |

A usable secret:

```bash
python -c "import secrets; print(secrets.token_urlsafe(32))"
```

**`backend/.env` is gitignored and must stay that way.** `backend/.env.example`
is the committed template and must never receive a real value. The Gemini key
never leaves the gateway - it is never put in the app, and never committed.

## 5. Start both halves

```bash
npm start
```

That single command runs the migration bundler, starts the FastAPI gateway on
`0.0.0.0:8000`, and starts Metro with its QR code. The gateway line printed at
startup gives the LAN address to type into the app:

```
[gateway] http://192.168.x.x:8000 - put this in Settings
```

Scan the QR code with Expo Go on the phone.

To build straight to a connected device or emulator instead:

```bash
npm run android
```

## 6. Point the app at the gateway

On the phone, open **Settings** and enter:

- **Gateway URL** - the `http://192.168.x.x:8000` line printed above. Not
  `localhost`: the phone is not on the machine's loopback.
- **Shared secret** - the same `API_SECRET` value from `backend/.env`.

Tap the connection test. It calls `GET /health` and tells you which of the two
is wrong if it fails. The URL is stored in the SQLite `settings` table; the
secret is stored in the device keystore through expo-secure-store, never in the
database and never in the source.

**The connection test does not check the secret.** `/health` is unauthenticated,
and the test sends no `Authorization` header, so a wrong secret still passes it
and shows up later as a `401` on the first Summarize. See
[Known open items](#known-open-items).

## 7. Verify the install

1. Write an entry and leave the screen - it autosaves.
2. Tap Summarize. You return to Home immediately with a status badge.
3. When the badge turns ready, open the entry: title, summary, tags and events
   are filled in.
4. Kill the app and reopen it. Everything is still there.
5. Settings, Export - the share sheet offers `en-diary-<date>.json`. Open it:
   it has an `events` array as well as `entries`. Export with no events in it
   is not a backup, because a restore from it rebuilds nothing.
6. Settings, Import, and pick that same file back. It should add nothing and
   say every entry is already here - importing twice must change nothing the
   second time.
7. Delete an entry, then Settings, Trash - it is listed. Restore it and it is
   back on Home, with the badge reset to unprocessed.
8. Ask a question the app cannot answer offline, then Settings, Hard questions
   - it is on the list.

If step 3 never completes, work through [Troubleshooting](#troubleshooting).

---

## Commands

```bash
npm start                  # gateway + Metro, with the QR code
npm run android            # build to a connected device or emulator
npm run typecheck          # tsc --noEmit
npm run lint               # expo lint
npm test                   # jest
npm run migrations:build   # regenerate generated.ts from the .sql files
```

`prestart` and `preandroid` run `migrations:build` automatically, so the
generated migration file is current whenever the app starts. Run it by hand
after editing a `.sql` file if you only intend to typecheck.

Gateway on its own, without Metro:

```bash
cd backend && ./.venv/bin/uvicorn app.main:app --reload --port 8000
```

---

## Database migrations

- The `.sql` files under `src/db/migrations/` are the source of truth.
- Metro cannot import `.sql`, so `scripts/build-migrations.mjs` bundles them into
  the generated `src/db/migrations/generated.ts`. **Never edit that file.**
- Each migration stamps its own `PRAGMA user_version` as its final statement.
  The runner reads only that number to decide where to resume, so the file that
  defines a schema version also owns its number.
- **A migration file is one `execAsync`, and expo-sqlite prepares that batch
  before it runs it.** So a statement may not name a column, table or index
  that an earlier statement *in the same file* creates - it is prepared against
  the schema as it stands beforehand, fails there, and rolls the whole
  migration back. The version stamp goes with it, so the app retries on every
  launch and fails identically forever; what you see is a bare `no such column`
  from whichever query needed it. This is why `006` only adds
  `events.amount_direction` and `007` does the backfill and the index. **Adding
  a column and using it means two files.**
- Make a migration safe to re-run where it costs nothing: `CREATE INDEX IF NOT
  EXISTS`, and a backfill narrowed with `AND <column> IS NULL`. A migration
  that half-applied once should not be the reason the next launch fails too.
- `getDatabase()` verifies the real columns against `REQUIRED_COLUMNS` after
  migrating, because `user_version` is a number a migration writes about
  itself: it can say 7 while the schema is at 6. Add a column the app cannot
  run without, add it there.
- SQLite cannot alter a `CHECK` constraint in place. Changing the category or
  entity-type enum means a migration that rebuilds the table.

To start from a clean database during development, uninstall the app from the
phone (or clear Expo Go's data for it) and reopen it. There is no reset button
inside the app, deliberately.

---

## What is in Settings

Settings is the app's back room. Everything that is not writing or reading
entries lives there, in this order.

| Section | What it does |
| --- | --- |
| Profile | Name, photo, current streak. |
| Appearance | System / Light / Dark. |
| Summarizing | Gateway URL, shared secret, connection test. |
| | **Prepare search** - embeds entries written before embedding existed. Entries with no vector are invisible to semantic search until this runs. |
| Queue | What is waiting, summarizing or failed, and **Clear queue** to send it all back to unprocessed. Nothing written is deleted. |
| Log | Why each failed attempt failed, newest first, and **Clear log**. |
| Answering | **Hard questions** - the escalation log, grouped by frequency. |
| Data | **Export** to JSON via the share sheet, and **Trash**. |

### Trash

Deleting an entry sets `entries.status = 'deleted'`; the row survives, so the
action stays undoable. Settings, Trash lists them newest-deleted first, with
**Restore** and **Delete forever** on each, and **Empty trash** at the bottom.

Restore brings back **what you wrote, not what the model worked out**. The
delete removed the entry's events, tags, embedding and processing log outright,
so there is nothing to bring back; the entry returns with its title and summary
intact and its badge reset to unprocessed. Tap Summarize to rebuild the rest.

Delete forever is the only path in the app that destroys writing. It is guarded
on `status = 'deleted'`, so a live entry can never be dropped by a stale id.

### Hard questions

Every time a retrieval tier declines a question, the raw question is written to
the `escalations` table. Settings, Hard questions reads it back **grouped by
frequency**, most repeated first, showing how many times each was asked, which
tier eventually answered it, and why the tier below gave up.

That list is the roadmap for tier 1. A question asked once is noise; the same
question asked eleven times is the next parser rule to write in
`src/services/search/parser.ts`. Grouping is case-insensitive and
whitespace-trimmed, but the phrasing shown is one the user really typed - the
wording matters more than the count.

---

## Known open items

Found by review, not yet fixed. Listed so they are not rediscovered as bugs.

| Item | Detail |
| --- | --- |
| `google-genai` is pinned to `0.5.0` | Latest is 2.x. Two majors back, against a `gemini-3.6-flash` model name. `client.models.embed_content` and `result.text` both changed shape since 0.x, so bump and re-verify `backend/app/gemini.py` end to end. https://github.com/googleapis/python-genai |
| Rate limit collapses to one bucket on Render | `rate_limit.py` reads `request.client.host`; without `--proxy-headers` on the start command every client resolves to the proxy IP. |
| Gemini calls block the event loop | `app/gemini.py` is synchronous and is awaited from `async def` endpoints, so one in-flight call stalls the whole worker. |
| No reprocess button | `is_user_verified` protects hand-edited events from being overwritten on reprocess, but nothing in the UI triggers one. Sync only picks up entries that never produced a summary, so a `ready` entry cannot be rebuilt from the UI at all. |
| Entries stuck `queued` after a kill | `resume()` closes them out as `failed` rather than draining them. Deliberate - the model is only ever called from Summarize - but it means a queued entry needs a second tap. |
| `dev.mjs` starts uvicorn without `--reload` | A change to a prompt or an endpoint needs `npm start` again before the app sees it. |
| No retry on a 429 or a 5xx | One attempt, then the reason goes to the log. Gemini answers `503 UNAVAILABLE ... high demand` often enough that this is worth revisiting. |

### Fixed in `fix/audit`

Kept here because each one is a trap that could be walked back into, and every
one of them is now held by a test.

| Was | Why it happened |
| --- | --- |
| Sync reported its own successes as failures | `drain()` returned early when a drain was already running. Right for `enqueue`, wrong for `syncAll`, which awaited it and then read back entries that were still being processed. `drain()` now returns the in-flight promise so a second caller joins it. |
| Sync could hang forever | `backfillEmbeddings` guarded its loop on a running total instead of per-batch progress, so a full batch that saved nothing re-fetched the same rows and re-sent them for good. |
| Export was a lossy backup | It wrote entries and no events, so a restore brought back the writing and none of the structure - and the entries still said `ready`, so Insights was empty and Sync agreed there was nothing to do. Export is version 2 and carries events; an import from a file with no events array downgrades `ready` to `idle`. |
| An import could abort half-finished | `events` has CHECK constraints on `category`, `time_granularity` and `period`, and the parser passed the file's own strings straight to them. One odd value raised a constraint error inside the insert loop, after earlier entries had been written. Everything is narrowed in `parse.ts` now, and `schema.test.ts` replays the migrations and inserts a hostile file for real. |
| An imported event could be invisible | `event_date` fell through to `''`, which satisfies NOT NULL and matches no `BETWEEN` - migration 008's bug, reintroducible by import. It falls back to the owning entry's date. |
| One rupee, two answers | Day detail counts a null currency and Insights does not, so an imported amount with no currency showed in one and not the other. An amount always carries `INR`, the same rule `normalize.py` applies. |
| The recovery backup could be stale | Every connection is WAL, so the `.db` file alone is only current as of the last checkpoint. `shareDatabaseFile` checkpoints first and reports any bytes it could not fold in. |
| Two events naming one new person failed the entry | Entity resolution ran under `Promise.all`; both missed the look-up and both inserted, and the second hit `UNIQUE (canonical_name, type)`. Resolution is serial and the insert is an upsert. |
| The whole diary started on 2 September 2026 | A hard-coded date, used as if it were the earliest that could exist. An entry dated earlier - one tap in the editor - was counted by the queries and excluded from the range, so the headline tiles under-reported and the spend strip vanished for earlier months. Read from `MIN(entry_date)` now. |
| A mistyped amount became ₹0 | `Number('')` is 0, not NaN, so stripping the non-digits from "abc" and checking `isFinite` waved it through. |
| A failed read looked like an empty diary | Day detail, Review, Trash, Insights and both spend screens logged the error and drew their empty state - or a confident ₹0. They show the real message, and an unknown figure is a dash. |

---

## Deploying the gateway

The gateway is stateless and stores nothing, so deployment is a plain web
service on Render:

- **Build command** - `pip install -r backend/requirements.txt`
- **Start command** - `uvicorn app.main:app --host 0.0.0.0 --port $PORT`, with
  `backend` as the root directory
- **Environment** - the same six variables as `backend/.env`, set as dashboard
  env vars. Never commit them.

Then change the Gateway URL in the app's Settings to the Render URL. Nothing
else in the app changes.

Do not add a database to the gateway. The phone is the source of truth.

---

## Troubleshooting

| Symptom | Cause and fix |
| --- | --- |
| `[gateway] not started` at boot | `backend/.venv` is missing. Redo step 3. |
| Entry stuck on `summarizing` | Reopen the app. Anything the app was killed in the middle of is closed out as `failed` on the next start or foreground - it is never re-sent on its own. Tap Summarize again to retry. |
| Entry says `Couldn't process` | One attempt, then done - there is no automatic retry. The reason is in Settings, Log. Fix it, then Summarize again. |
| "Add your gateway URL and secret in Settings" | One of the two is empty. Step 6. |
| Gateway answered `401` | The secret in Settings does not match `API_SECRET` in `backend/.env`. |
| Gateway answered `404` | Wrong URL, usually `localhost` instead of the LAN IP, or a missing port. |
| Gateway answered `429` | The gateway's own rate limit. Wait for the window, or raise `RATE_LIMIT_REQUESTS`. |
| Gemini `404` naming a model | The configured model is retired for this key. Set `EXTRACTION_MODEL` to a current Flash model. `models.list()` returns `501` on these keys, so probe a candidate with a one-word `generate_content` call instead of enumerating. |
| Phone cannot reach Metro or the gateway | Phone and machine are on different networks, or the machine's firewall blocks 8081/8000. |
| `router.push` to a new route fails typecheck | Typed routes are generated by the dev server, not by `expo export`. Run `npm start` once after adding a route. |
| Port 8000 still busy after Ctrl+C | A stray uvicorn survived. Kill it, then restart. |

---

## Conventions when working in this repo

- TypeScript strict, no `any`. Use the exported union types from
  `src/constants/categories.ts` rather than raw strings.
- Files and directories are kebab-case; components stay PascalCase in the file.
- Screens never touch SQL. Repositories own the queries; screens call
  repositories.
- Imports go through the `@/*` alias, never a relative path from the root.
- Comments explain **why**, never what.
- User-facing copy is sentence case, with no exclamation marks and no
  "successfully". Errors say what happened and what to do next.

### Rules the audit turned into invariants

Each of these was a real bug before it was a rule. Breaking one does not fail
the typecheck, so they are written down.

- **A failed read never renders as an empty one.** Catch it, keep the message,
  show `LoadFailure`. A number that could not be counted is a dash, never a
  zero - `0` and `₹0` are claims about the user's diary.
- **A write that might fail is awaited before the UI acts on it.** Optimistic
  removal plus an unhandled promise is an action that lies about its outcome.
  This mattered most in Trash, where the whole point is getting an entry back.
- **Anything crossing into `events` is narrowed first.** The table has CHECK
  constraints on `category`, `time_granularity` and `period`, and a value that
  fails one aborts the statement rather than the row. The gateway narrows in
  `normalize.py`, the importer in `parse.ts`, and both apply the same three
  time-coherence rules - a granularity is only honoured when the value backing
  it survived.
- **An amount always carries `INR`, and a `NULL` direction stays `NULL`.** The
  currency is a fixed property of the app, not something read from the entry;
  every money query filters on it, so an amount without one is invisible to
  half the app. Direction is the opposite: guessing it is the original bug.
- **Every `event_date` is a real date.** `''` and `'12th'` satisfy NOT NULL and
  match no range, so the row is counted as saved and appears nowhere.
- **Two awaits around a look-up-then-insert is a race.** Resolve serially, or
  make the insert an upsert. Preferably both.
- **A loop's exit guard measures this pass, not the total so far.** A running
  total only grows, so it stops being a progress check after the first success.
- **Export is a real backup or it is not a backup.** It has to round-trip
  through import without losing events, entities, or the truth about whether an
  entry has been summarized.
- **Copying the database file means checkpointing the WAL first.** Otherwise
  the copy is current as of the last checkpoint and silently misses the rest.
- The category enum is duplicated in `backend/app/schemas.py` and
  `backend/app/gemini.py`. `src/constants/categories.ts` is the source of truth:
  change it there, then the gateway, then write the migration.
- The same goes for `AMOUNT_DIRECTIONS`, which lives in four places: the
  constant, the SQL `CHECK` in migration 006, `AmountDirection` in
  `schemas.py`, and the response-schema enum in `gemini.py`. The gateway's
  enum carries a third value, `"unspecified"` - that is the sentinel the model
  answers with when the entry does not say which way the money went, and
  `normalize.py` turns it into a real `null`. It must never reach the app.
- **Money has a direction and the two are never added together.** Anything
  that sums `events.amount` must filter on `amount_direction` first. A credit
  counted as spending is wrong by twice the amount, which is the bug migration
  006 exists to fix - see [architecture.md](docs/architecture.md#build-phases).

The full architecture, data model, retrieval design and phase plan are in
[docs/architecture.md](docs/architecture.md).
