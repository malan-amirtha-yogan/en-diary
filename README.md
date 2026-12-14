# En Diary

A private, local-first journaling app for Android. You write a paragraph about
your day; the app derives a title, summary, tags and structured events from it,
and lets you ask questions about your past that are answered from your own
entries, with a link back to the source entry.

It is a personal temporal knowledge base, not a chatbot.

<p align="center">
  <img src="docs/en-diary-promo.webp" width="640" alt="En Diary promo: write a paragraph with @mentions, see the day summarised with money spent and people met, browse the month, ask questions answered from your own entries, and keep every entry as a plain Markdown file">
</p>
<p align="center"><sub>The web version, <a href="https://github.com/RavanaYogan/nyabagam">Nyabagam</a>, shown with made-up entries.</sub></p>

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

## Who it is for, and where it is going

**Right now this is built for one person: its owner.** Every decision so far
assumes a single user on a single phone — one shared secret instead of accounts,
a gateway that stores nothing instead of a backend that knows who you are, and a
database that lives on the device and nowhere else.

That is deliberate, and it is the first stage rather than the final shape.

The plan is to **live with it first and generalise it second.** The owner uses
it daily, finds out which parts actually earn their place, and only then opens
it up for other people to use. Building the multi-user version before knowing
which single-user version is worth keeping would mean carrying the wrong
abstractions into it.

So, while the project is in this stage:

- **Features are judged by daily use, not by completeness.** Something that
  sounds good on paper waits until it is missed in practice.
- **Single-user assumptions are allowed** — but they are written down where they
  are made, so the later work knows what it has to undo. The clearest of them is
  in [docs/architecture.md](docs/architecture.md#dont): no auth, no accounts, no
  sync. That entry is a statement about this stage, not a permanent rule.
- **Nothing that would be hard to reverse gets built for a hypothetical second
  user.** No server-side journal database, in particular — the phone stays the
  source of truth.

When the app is opened up, the parts that will need real work are already known:
accounts and per-user isolation, sync and multi-device conflict handling, and a
key model where each user's Gemini usage is metered separately. None of that is
started, and none of it should be started early.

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
- **Undo a delete** - deleting moves an entry to a trash you can restore from.
  Restoring returns what you wrote; the summary and events are rebuilt by
  summarizing again.
- **Learn from hard questions** - every question the offline answer could not
  handle is logged and shown grouped by frequency, so the repeated ones become
  the next rules to teach it.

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
| 4.1 - Trash and restore, escalation log viewer | Done |
| 5 - Insights, entity pages, tag management | In progress |
| 6 - App lock and reminders, with the installable build | Planned |

App lock and reminders wait for the APK on purpose. A lock is theatre while the
app runs inside Expo Go, and local notifications need a real package identity to
schedule against.

---

Copyright (c) 2026 Ravana Yogan. All rights reserved.
