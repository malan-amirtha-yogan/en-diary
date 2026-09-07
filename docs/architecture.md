# En Diary

A private, local-first journaling app for Android. The user writes a paragraph
about their day; the app derives a title, summary, tags and structured events
from it, and lets them ask questions about their past that are answered from
their own entries with a link back to the source.

The positioning that decides most design arguments: **this is a personal
temporal knowledge base, not a RAG chatbot.** RAG is the fallback, not the
product.

---

## Non-negotiables

Violating any of these is a bug, not a preference.

1. **Never invent precision the user didn't write.** If they wrote "evening
   walk", the event is `time_granularity='period', period='evening'`. Never a
   clock time. The UI shows a clock only when `time_granularity='exact'`.
   The same applies to amounts, people, places and dates.
2. **The entry is saved to SQLite before any network call.** An API failure
   must never cost the user their writing.
3. **Processing is non-blocking.** Tapping Summarize returns the user to Home
   immediately with a status badge on the entry. Nothing is modal on the
   network.
4. **Never block the user waiting on a title.** If they don't pick one, the
   first suggestion is applied automatically and stays editable.
5. **Rules before LLM at read time.** Answer deterministically whenever
   possible (see Retrieval below). Never call an LLM to phrase an answer SQL
   can phrase itself.
6. **Every AI answer carries source chips** linking to the entries it used.
   No answer without provenance.
7. **The phone is the source of truth.** The backend is stateless and stores
   nothing. Never add a server-side journal database.
8. **Colour never carries meaning alone.** Every category dot is accompanied
   by a label or icon somewhere in the same view.
9. **Extracted events are always editable.** Setting a value by hand sets
   `is_user_verified = 1`, which protects it from being overwritten on
   reprocessing.

---

## Stack

- Expo (SDK 57) + React Native + TypeScript, Expo Router. All source lives
  under `src/` and is imported through the `@/*` alias, never by a relative
  path from the repo root.
- Android is the only supported target. `app.json` still carries the
  template's static web output, and `src/hooks/use-color-scheme.web.ts`
  survives from the template; they are untested and are not a target.
- Styling: StyleSheet with typed tokens in `src/constants/theme.ts`
  (`Colors`, `Fonts`, `Spacing`, `Radius`, `Typography`). **Not NativeWind.**
  The template's `src/global.css` is a web-only leftover imported by
  `theme.ts` - do not extend it, and do not add a third styling system.
- Local storage: `expo-sqlite` (all structured data), `expo-secure-store`
  (API secret only). **No AsyncStorage** — small settings go in the
  `settings` table.
- State: Zustand. Not installed yet - the only cross-screen state so far is
  the processing queue's change counter, which `src/hooks/use-processing.ts`
  exposes through `useSyncExternalStore`. One integer with one writer does not
  need a store. Add Zustand when something actually does.
- Dates: `date-fns`
- Backend: FastAPI + Pydantic, deployed on Render. Stateless AI gateway only.
- AI: Gemini — Flash tier for extraction/routing/answers. Model names live in
  backend env vars, never in the app. **`gemini-2.5-flash` is retired for new
  API keys** (404 with a pointer to `gemini-3.6-flash`). `models.list()`
  returns 501 on this key, so probe a candidate with a one-word
  `generate_content` call rather than enumerating.
- Extraction, answering and question understanding all run on
  `EXTRACTION_MODEL`, currently `gemini-flash-lite-latest`. Chosen on
  availability, not on quality: `gemini-3.6-flash` and `gemini-flash-latest`
  (today `gemini-3.8-flash`) answered `503 UNAVAILABLE` on roughly two of
  every three calls and took 17-70s when they did answer, which the app
  surfaces as "The model could not process this entry". The lite model
  answered every call in about 2s. `gemini-pro-latest` is 429 on this key.
  It is one env var - move back if the flash tier frees up.
- The model names ending `-latest` are aliases Google repoints without
  notice, so what runs can change generation with no deploy here. `/health`
  reports whatever `EXTRACTION_MODEL` says, not what actually served.

Installed: `expo-sqlite`, `date-fns`, `@expo/vector-icons`. Still to add
when the phase that needs it starts: `expo-secure-store`, `zustand`.

---

## Project structure

```
src/              `@/x` resolves here
  app/            expo-router routes only, thin — no business logic
    index.tsx (Home)  timeline.tsx  search.tsx  settings.tsx
    write.tsx  review.tsx  calendar.tsx  day/[id].tsx  insights.tsx
  components/     ui/ diary/ timeline/ calendar/ search/ insights/
  db/             database.ts  migrations/  repositories/
  lib/            date.ts  streak.ts
  services/
    ai/           extraction.ts  embeddings.ts  answer.ts
    processing/   queue.ts
    search/       parser.ts  sql.ts  fts.ts  semantic.ts  router.ts
  store/          journal.ts  processing.ts  settings.ts
  constants/      theme.ts  categories.ts
  hooks/
  types/
assets/           `@/assets/x`
```

That is the target shape. Phase 1 built `src/app` (index, timeline, search,
settings, write), `src/components` (`ui/`, `diary/`), `src/constants`,
`src/db`, `src/lib` and `src/types`; `services/` and `store/` are created as
their phase arrives.

`src/lib/` is not in the original plan and holds pure helpers with no React
and no SQL - currently `date.ts`, which owns the local-date rules.

Tabs are a hand-rolled `src/components/app-tabs.tsx` mounted by
`src/app/_layout.tsx`, not an expo-router `(tabs)` group. Add screens there.
Do not introduce a `(tabs)` directory alongside it. It wraps `Tabs` from
`expo-router/js-tabs` (the bare `expo-router` export is deprecated in SDK 57,
and the SDK 57 template's `NativeTabs` cannot take vector icons).

**Five tabs, per the flow reference:**
`Home · Timeline · ＋ · Search · Settings`, labels visible. The ＋ is the
`write` route drawn as a raised accent circle; entering it hides the bar.
`Search` is the `search.tsx` route (titled "Ask your diary").

Calendar, Insights and day detail are NOT tabs - they are siblings hidden
with `href: null` and reached by pushing: Calendar and Insights from the two
shortcut cards on Home, day detail from any entry row. Timeline and Settings
are tab roots, so they carry no back button.

Insights lives on a Home card because the flow reference gives it no other
entry point. The reference's second Home card is "Last year / Highlights",
which belongs to Phase 5; it takes that slot when it is built.

`day/[id]` takes an **entry id, not a date**. Multiple entries per day are
allowed and delete is per entry, so a date-keyed route cannot address them.

Typed routes are generated into `.expo/types/router.d.ts` by the dev server,
not by `expo export`. After adding a route, run `npm start` once or `tsc`
will reject `router.push` to it.

Screens never touch SQL. Repositories own queries; screens call repositories.

---

## Data model

The schema lives in `src/db/migrations/001_init.sql`. Read it rather than
reconstructing it from memory.

Metro cannot import a `.sql` file, so `scripts/build-migrations.mjs` bundles
every `src/db/migrations/*.sql` into the generated `src/db/migrations/
generated.ts` that `database.ts` imports. It runs automatically before
`npm start` and `npm run android`. The `.sql` file is the source of truth;
never edit `generated.ts`.

Each migration stamps its own `PRAGMA user_version` as its final statement.
The runner only reads that number to decide where to resume, so the file that
defines a schema version also owns its number.

Key points:

- `entries.entry_date` is a **local** calendar date string (`YYYY-MM-DD`),
  stored directly. Never derive it from a UTC timestamp.
- Multiple entries per day are allowed. There is no unique constraint on date.
- `entries.status` (does the entry exist) and `entries.processing_status`
  (what the AI is doing) are separate and must not be conflated.
- Entities are resolved through `entity_aliases` before an event is inserted.
  "my bike", "the bike" and "Bike" must all resolve to one entity row.
  Without this, entity queries silently return partial history.
- `events.source_text` is required — it's what makes a fact auditable.
- `PRAGMA foreign_keys = ON` and `PRAGMA journal_mode = WAL` must run on
  every connection. Foreign keys are off by default in SQLite.

Known gaps in 001, to be closed by the phase that needs them - each needs a
migration, since SQLite cannot alter a CHECK in place:

- **No escalation-log table.** Retrieval requires logging every escalation
  with the raw question; Phase 4 must add it.
- **`events.event_date` is `NOT NULL`.** "I should service the bike sometime"
  has no date, and NOT NULL pressures the extractor into inventing one -
  which is exactly non-negotiable 1. Phase 3 should either make it nullable
  or add a `date_granularity` column mirroring the time trio.
- **`entities` is unique on `(canonical_name, type)`.** If the model types
  "bike" as `vehicle` once and `object` next time, one entity silently
  becomes two and history splits. Resolution must match on `canonical_name`
  alone and reconcile the type.
- **`events.currency` is nullable and unconstrained.** Phase 5 sums detected
  spending, which is undefined across unknown or mixed currencies.

Categories are a **closed** set of 10, defined in `src/constants/categories.ts`
and enforced by a SQL CHECK in `events.category`. The colour pairs match the
legend in the flow reference; Pets and Tasks are not in that legend and take
the two hues it leaves free. They are fixed:

`work` `family` `personal` `finance` `health` `travel` `maintenance` `pets`
`tasks` `other`

Entity types are also closed: `person` `place` `vehicle` `object` `project`
`organization` `activity` `animal`. `animal` was added by migration 002 -
without it every pet resolved to `object`.

`other` is the fallback for anything the model returns outside the enum, and
stays last. Adding an eleventh means editing that file AND writing a migration
that rebuilds the CHECK - SQLite cannot alter a constraint in place. Tags are
open, model-proposed, and carry no colour.

---

## Processing

`services/processing/queue.ts` is serial: one entry at a time, oldest first.
There are no background tasks, so `resume()` runs on app start and on every
foreground. It **closes out** anything stranded in `queued`, `summarizing` or
`waiting_connection` by a kill, marking it `failed` — it does not re-send it.
The model is called from Summarize and from nowhere else, so an app that was
killed mid-flight never quietly spends another request on the user's behalf.
Reaching the gateway again is always a deliberate tap.

- **One attempt, then done.** A failed entry is not retried automatically and
  there is no backoff schedule. Waiting and retrying only ever produced a badge
  that never moved, so the attempt ends and the reason goes to the processing
  log for the user to read in Settings. `ExtractionError` still carries a
  `retryable` flag — 429 and 5xx are recorded as a gateway problem, 4xx as a
  rejection — but the flag labels the log line rather than scheduling anything.
- Events and tags are written **before** the entry is marked `ready`, so
  `ready` never describes an entry whose structure is half written.
- `applyExtraction` sets the title with `COALESCE(title, ?)`, so the first
  suggestion lands immediately and a title the user already chose is never
  overwritten. The other suggestions live in `entries.suggested_titles`
  (migration 003) so review can still offer them days later.
- A hand edit in the event editor sets `is_user_verified = 1`, and
  `replaceEventsForEntry` deletes only rows where it is 0.

---

## Retrieval — four tiers, in order

A question escalates only when the tier above it can't resolve it.

1. **Deterministic parse → SQL → templated answer.** Match the question
   against known entity names and aliases, tags, categories, and date
   expressions. No network, no LLM, and the answer is a format string over
   SQL rows so it cannot fabricate.
2. **FTS5 keyword match → SQL → templated answer with snippets.** Also
   offline.
3. **Semantic search → LLM synthesis** with source chips. Network.
4. **LLM query understanding → SQL → LLM synthesis.** Network. Hard
   questions only.

The tier-1 parser must **abstain rather than guess**. Three outcomes:
resolved (one unambiguous reading), ambiguous (ask the user which entity
they meant — a one-tap clarification, not an LLM guess), or unresolved
(escalate). A confident wrong match is worse than an escalation.

Log every escalation with the raw question. That log is the roadmap for
growing tier 1.

Rules own dates, entities, aggregations and category filters. Rules never
touch sentiment, comparison or open-ended synthesis.

---

## Build phases

Work one phase at a time. Do not start the next phase's work early.

- **Phase 1 (done)** — Expo foundation, tab navigation, theme tokens
  (light and dark), SQLite with migrations, entries repository, Home and
  Write screens with autosave. Timeline, Search and Settings are placeholder
  screens with empty states. **No AI in this phase.**
  Milestone: write an entry, see it listed, kill the app, reopen it and it's
  still there.
- **Phase 2 (done)** — Calendar with Week/Month/Year, Day detail, Timeline
  grouped by month, soft delete, JSON export via the share sheet, Settings
  carrying the export and the user's name. Export landed here so entries are
  never trapped during later migrations.

  Two decisions taken at the start of Phase 2:

  **Delete is soft.** Deleting sets `entries.status = 'deleted'`; the row
  survives so the action stays undoable. `ON DELETE CASCADE` therefore never
  fires, so the repository must delete that entry's `events`, `embeddings`
  and `entry_tags` explicitly, in the same transaction as the status update.
  Skipping that orphans them and poisons Phase 4 retrieval. Every list query
  filters `status != 'deleted'`; `getEntryById` deliberately does not, so a
  deleted entry can still be resolved.

  **Calendar dots are neutral in Phase 2.** A dot means the day has entries,
  drawn in the theme's text colour, not a category colour - `category` lives
  only on `events`, and Phase 2 has no AI and therefore no events. Colour
  arrives in Phase 3. Do not invent a category to colour it with.
- **Phase 3 (done)** — the FastAPI gateway, the extraction client behind an
  interface, the serial processing queue, entity resolution, `review.tsx`,
  day detail with summary, events and tags, and status badges.

  Left open at the end of Phase 3: the neutral dots on the calendar and the
  neutral tile on each Home/Timeline row, both waiting on a dominant category
  per day. The calendar dots were coloured in Phase 4.2 (below). The
  Home/Timeline tile is still neutral.
- **Phase 4 (done)** — Embeddings, the four-tier retrieval router, Ask screen,
  source chips, the escalation log.
- **Phase 4.1 (done)** — Trash and restore, and the escalation log viewer.
  Both close a loop that was already half built: delete was soft but had no
  way back, and escalations were written but never read.

  **Restore returns the writing, not the structure.** `deleteEntry` removes
  the entry's `events`, `embeddings`, `entry_tags` and `processing_log` rather
  than soft-deleting them, so there is nothing to bring back. `restoreEntry`
  therefore sets `processing_status = 'idle'` and clears the attempt count:
  leaving it at `ready` would claim a summary whose events no longer exist.
  The title and summary live on the `entries` row, survived the delete, and
  are kept. A Summarize rebuilds the rest.

  **Purging is the only destructive path in the app.** `purgeEntry` and
  `purgeDeletedEntries` are the sole callers of `DELETE FROM entries`. Both
  are guarded on `status = 'deleted'` so a live entry cannot be dropped by a
  stale id, and both rely on `ON DELETE CASCADE` and the FTS triggers to take
  the children and the search index with them.

  **The escalation viewer groups on `LOWER(TRIM(question))`** and joins back
  to the newest row in each group, so the list shows a phrasing the user
  really typed rather than the normalised key. Ordered by frequency, because
  a question asked once is noise and the same question asked eleven times is
  the next parser rule to write.
- **Phase 4.2 (done)** — money direction, and the reference UI pass.

  **`events.amount_direction`** (migration 006) is the one that mattered.
  `amount` carried no direction, so every number the writer mentioned counted
  as spending: "salary credited 30000" and "spent 30000" produced identical
  rows, and one real entry read as 30780 spent where the truth was 280 spent
  and 30000 received. Three values — `spent`, `received`, `NULL`.

  **NULL is a state, not a gap.** An amount the entry never gave a direction
  to stays out of both totals and is reported on its own. Defaulting it to
  `spent` is precisely the bug, so the prompt is told to answer
  "unspecified" rather than guess, and `normalize.py` drops anything that is
  not one of the two words. `expenseByCategory`, `spendByCategory` and the
  tier-1 `sum` answer all filter to `spent`.

  Existing rows were backfilled to `spent`: that is what they were extracted
  as and what the user has already been shown, so inventing uncertainty after
  the fact would silently change totals they have seen. Reprocessing corrects
  the ones that were credits.

  **Calendar dots are coloured now**, by the day's dominant category —
  `listDayCategories` derives it as the most frequent category among the
  day's events rather than denormalising a column, with ties broken
  alphabetically so a day does not change colour between reads. A day that is
  written but not yet summarized keeps the neutral dot rather than being
  given a category it has not earned. A legend under the grid names every
  colour drawn, with each category's own icon, because colour never carries
  meaning alone.

  Also: the Home 2×2 grid and prompt banner, the Settings appearance picker
  and `SettingsRow`, the Ask screen's real-vocabulary suggestions, and a
  connection test that times out in 7 seconds and checks the secret against
  the gateway's new gated `GET /verify`.
- **Phase 5** — Insights, entity pages, tag management.
- **Phase 6, with the installable build** — app lock and reminders. Both are
  deliberately held back: an app lock is theatre while the app runs inside
  Expo Go, whose data any other Expo project on the device can reach, and
  local notifications need a real package identity to schedule against. They
  land with the APK or not at all.

---

## Conventions

- TypeScript strict. No `any`. Use the exported union types from
  `src/constants/categories.ts` rather than raw strings.
- Files and directories are kebab-case (`entry-card.tsx`, `use-entries.ts`),
  matching the template. Components stay PascalCase inside the file.
- Comments explain **why**, never what. Don't narrate obvious code.
- Repository functions return typed domain objects, not raw SQLite rows.
- All user-facing copy in sentence case, no exclamation marks, no
  "successfully". Errors say what happened and what to do.
- Empty states are designed, not afterthoughts — every list screen needs one.
- Write unit tests for `src/services/search/parser.ts`. Determinism that
  isn't tested is just a claim. The LLM paths don't need tests. No test
  runner is configured yet; add `jest-expo` when Phase 4 starts.

## Don't

- Don't add a vector database. Embeddings are a JSON array in SQLite,
  compared with cosine similarity in JS. A few hundred entries is not a
  scaling problem.
- Don't add a reranking step.
- Don't put an API key in the app. Ever.
- Don't add auth, accounts, or sync. There is one user.
- Don't add a rich-text toolbar to the editor.
- Don't show a percentage for LLM progress. Use step states.

---

## Backend

Lives in `backend/`, runs on Render, and **stores nothing**. It reads an
entry, returns structure, and forgets it. Never add a database here.

- **Currency is always INR.** En Diary is single currency, so the model is
  never asked to identify one: it returns the number, and `normalize.py`
  stamps `INR` on any event carrying an amount. "1200", "Rs. 840",
  "200 rupees" and "paid 200" all work. The amount itself is still only set
  when a number was actually written - "spent a lot" has none.
- `POST /process-entry` takes `raw_text`, `entry_date` (the phone's local
  date - the server has no idea what timezone the phone is in) and
  `known_tags`, and returns three titles, a summary, cleaned text, tags and
  events.
- **Sentinels, not nulls.** Gemini omits nullable fields unpredictably, so the
  declared response schema asks for `"unspecified"` and `-1`, and
  `app/normalize.py` turns them into real nulls. A sentinel must never reach
  the app.
- `normalize.py` also **re-enforces non-negotiable 1**: it downgrades
  `time_granularity` when the value backing it did not survive, so an "exact"
  time can never ship without a clock value the writer actually wrote. The
  prompt forbids inventing precision; this makes it structural.
- The category enum in `app/schemas.py` and `app/gemini.py` is **duplicated**
  from `src/constants/categories.ts`. That file is the source of truth: change
  it there, then here, then write a migration rebuilding the SQL CHECK.
- Auth is one shared secret as a bearer header, compared in constant time,
  plus an in-memory per-client rate limit. The limiter runs before auth, so
  unauthenticated floods are capped too.
- The gateway URL lives in the `settings` table; the secret lives in
  SecureStore. Never the reverse, and never a Gemini key in the app.
- `backend/.env` holds the real key and is gitignored. `backend/.env.example`
  is the committed template and must never gain a real value.

Local run: `uv venv backend/.venv && uv pip install --python
backend/.venv/bin/python -r backend/requirements.txt`, then
`cd backend && ./.venv/bin/uvicorn app.main:app --reload`. `python3-venv` is
not installed on this machine, so `python -m venv` fails - use `uv`.

---

## Commands

```bash
npm start                  # Metro; scan the QR with Expo Go on the phone
npm run android            # build straight to a connected device or emulator
npm run typecheck          # tsc --noEmit
npm run lint               # expo lint
npm run migrations:build   # regenerate generated.ts from the .sql files
```

Export writes `en-diary-<date>.json` to the cache directory and hands it to
the system share sheet; the payload is `{ app, version, exportedAt, entries }`
and excludes soft-deleted entries.

`prestart` and `preandroid` run `migrations:build`, so the generated file is
current whenever the app starts. Run it by hand after editing a `.sql`
migration if you only intend to typecheck.
