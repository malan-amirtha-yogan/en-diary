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

## 7. Verify the install

1. Write an entry and leave the screen - it autosaves.
2. Tap Summarize. You return to Home immediately with a status badge.
3. When the badge turns ready, open the entry: title, summary, tags and events
   are filled in.
4. Kill the app and reopen it. Everything is still there.
5. Settings, Export - the share sheet offers `en-diary-<date>.json`.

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
- SQLite cannot alter a `CHECK` constraint in place. Changing the category or
  entity-type enum means a migration that rebuilds the table.

To start from a clean database during development, uninstall the app from the
phone (or clear Expo Go's data for it) and reopen it. There is no reset button
inside the app, deliberately.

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
| Entry stuck on `summarizing` | The queue requeues stranded entries on the next app start or foreground. Reopen the app. |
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
- The category enum is duplicated in `backend/app/schemas.py` and
  `backend/app/gemini.py`. `src/constants/categories.ts` is the source of truth:
  change it there, then the gateway, then write the migration.

The full architecture, data model, retrieval design and phase plan are in
[docs/architecture.md](docs/architecture.md).
