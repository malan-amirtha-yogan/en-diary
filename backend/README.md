# En Diary gateway

A stateless AI gateway. It reads an entry, returns structure, and forgets it.
There is no database here and there must never be one - the phone is the
source of truth.

## Run locally

```bash
cd backend
python -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt
cp .env.example .env      # fill in GEMINI_API_KEY and API_SECRET
uvicorn app.main:app --reload --port 8000
```

## Endpoints

`GET /health` - no auth, reports the configured model.

`POST /process-entry` - bearer auth plus rate limiting.

```bash
curl -X POST http://localhost:8000/process-entry \
  -H "Authorization: Bearer $API_SECRET" \
  -H 'Content-Type: application/json' \
  -d '{"raw_text":"Gave the bike for service at Anna Nagar, 1200. Evening walk with Amma.",
       "entry_date":"2026-09-02",
       "known_tags":["family","maintenance"]}'
```

## Contracts that matter

- **Sentinels, not nulls.** Gemini omits nullable fields unpredictably, so the
  response schema asks for `"unspecified"` and `-1`, and `normalize.py` turns
  them back into real nulls. A sentinel must never reach the app.
- **`normalize.py` re-checks precision.** `time_granularity` is downgraded when
  the value backing it did not survive, so an "exact" time can never ship
  without a clock value the writer actually wrote.
- **The category enum is duplicated** from `src/constants/categories.ts`. That
  file is the source of truth. Change it there first, then here, then write a
  migration that rebuilds the SQL CHECK.
- **Model names come from env vars only.** Never hardcode one, and never put a
  key in the app.
