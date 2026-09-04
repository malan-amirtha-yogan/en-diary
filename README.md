# En Diary

A private, local-first journaling app for Android. You write a paragraph about
your day; the app derives a title, summary, tags and structured events from it,
and lets you ask questions about your past that are answered from your own
entries, with a link back to the source entry.

It is a personal temporal knowledge base, not a chatbot.

---

## Ownership and terms

**This project is not free software and it is not for everyone.**

En Diary was designed and built from scratch by **Ravana Yogan** - the concept,
the data model, the retrieval design, the gateway and the app code.

- No licence to use, copy, modify, run, redistribute or derive from this code is
  granted by the act of reading it.
- **Permission is determined solely by the owner, Ravana Yogan.** If you did not
  receive written permission from the owner, you do not have it.
- Access to this repository is not permission. Neither is a fork, a clone or a
  download.
- Commercial use, resale and republishing are refused by default.

The repository is **private while the project is in progress.** Once it is
entirely complete, the owner may switch it to public. That change of visibility
is not a change of licence: the terms above continue to apply until the owner
replaces them in writing.

See [LICENSE](LICENSE) for the full notice.

---

## What it does

- **Write** - one paragraph a day, autosaved to the phone as you type.
- **Process** - the entry is sent to a stateless gateway that returns three
  title suggestions, a summary, tags and structured events (what happened, with
  whom, where, when, how much).
- **Review** - every extracted event is editable. A hand edit is protected from
  being overwritten when the entry is reprocessed.
- **Browse** - Home, Timeline grouped by month, Calendar in week / month / year
  views, and a day detail screen per entry.
- **Ask** - questions are answered from your own entries, deterministically
  wherever SQL can answer them, and every AI answer carries source chips back to
  the entries it used.
- **Export** - the whole journal as JSON through the system share sheet.

## Principles the code holds to

1. Never invent precision the writer did not write. "Evening walk" stores a
   period, never a clock time. The same for amounts, people, places and dates.
2. The entry is written to SQLite before any network call. An API failure can
   never cost you your writing.
3. Processing never blocks the UI. Nothing is modal on the network.
4. Rules before AI at read time. Nothing calls a model to phrase an answer that
   SQL can phrase itself.
5. No answer without provenance.
6. The phone is the source of truth. The gateway stores nothing, ever.
7. No API key ships inside the app.

## Stack

| Layer | Choice |
| --- | --- |
| App | Expo SDK 57, React Native, TypeScript (strict), Expo Router |
| Target | Android only |
| Storage | expo-sqlite for all structured data, expo-secure-store for the gateway secret |
| Styling | StyleSheet with typed tokens in `src/constants/theme.ts` |
| Dates | date-fns |
| Gateway | FastAPI + Pydantic, stateless, deployed on Render |
| AI | Gemini Flash tier, model names in gateway env vars only |

## Setup

Setup, run and troubleshooting steps live in **[WORKBENCH.md](WORKBENCH.md)**.

## Project status

| Phase | State |
| --- | --- |
| 1 - Foundation, navigation, theme, SQLite, Write and Home | Done |
| 2 - Calendar, day detail, Timeline, soft delete, JSON export | Done |
| 3 - Gateway, extraction, processing queue, entity resolution, review | Done |
| 4 - Embeddings, four-tier retrieval, Ask screen, source chips | Done |
| 5 - Insights, Highlights, entity pages | Done |
| App lock and reminders | Not built, by choice |

---

Copyright (c) 2026 Ravana Yogan. All rights reserved.
