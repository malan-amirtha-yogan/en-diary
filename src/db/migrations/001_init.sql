-- En Diary — migration 001
--
-- Run this once, inside a transaction, after opening the database.
-- Two pragmas must be set on EVERY connection, not here:
--     PRAGMA journal_mode = WAL;
--     PRAGMA foreign_keys = ON;
-- SQLite ships with foreign keys OFF by default, so without that second
-- line every REFERENCES clause below is a comment.

-- ---------------------------------------------------------------------------
-- entries
-- ---------------------------------------------------------------------------
-- entry_date is the LOCAL calendar date (YYYY-MM-DD), stored directly.
-- Never derive it from a UTC timestamp at read time — that produces
-- off-by-one days for anything written late at night.
--
-- No UNIQUE on entry_date: multiple entries per day are allowed.

CREATE TABLE entries (
    id                INTEGER PRIMARY KEY AUTOINCREMENT,
    entry_date        TEXT    NOT NULL,
    raw_text          TEXT    NOT NULL,
    cleaned_text      TEXT,
    title             TEXT,
    summary           TEXT,

    status            TEXT    NOT NULL DEFAULT 'saved'
                              CHECK (status IN ('draft', 'saved', 'deleted')),
    processing_status TEXT    NOT NULL DEFAULT 'idle'
                              CHECK (processing_status IN (
                                  'idle', 'queued', 'summarizing',
                                  'ready', 'failed', 'waiting_connection')),
    processing_attempts INTEGER NOT NULL DEFAULT 0,
    processing_error  TEXT,

    -- Provenance: which prompt and which model produced the derived fields.
    -- Needed to reprocess selectively when either changes.
    prompt_version    TEXT,
    extraction_model  TEXT,
    processed_at      TEXT,

    created_at        TEXT    NOT NULL,
    updated_at        TEXT    NOT NULL
);

CREATE INDEX idx_entries_date   ON entries (entry_date DESC);
CREATE INDEX idx_entries_status ON entries (processing_status)
    WHERE processing_status IN ('queued', 'summarizing', 'waiting_connection');

-- ---------------------------------------------------------------------------
-- entities  +  entity_aliases
-- ---------------------------------------------------------------------------
-- canonical_name is the normalized form (lowercased, articles and possessives
-- stripped, singularized). Resolution matches on this, never on `name`.
-- Every surface form the user has written gets a row in entity_aliases, so
-- "my bike", "the bike" and "Bike" all resolve to one entity.

CREATE TABLE entities (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    name           TEXT    NOT NULL,
    canonical_name TEXT    NOT NULL,
    type           TEXT    NOT NULL
                           CHECK (type IN ('person', 'place', 'vehicle',
                                           'object', 'project',
                                           'organization', 'activity')),
    first_seen_at  TEXT    NOT NULL,
    last_seen_at   TEXT    NOT NULL,
    UNIQUE (canonical_name, type)
);

CREATE TABLE entity_aliases (
    entity_id INTEGER NOT NULL REFERENCES entities (id) ON DELETE CASCADE,
    alias     TEXT    NOT NULL,
    PRIMARY KEY (entity_id, alias)
);

CREATE INDEX idx_entity_aliases_alias ON entity_aliases (alias);

-- ---------------------------------------------------------------------------
-- events
-- ---------------------------------------------------------------------------
-- The structure that makes deterministic answers possible.
--
-- Time is stored in three columns because precision must be preserved
-- exactly as written:
--     "at 6:40pm"        -> time_value='18:40', granularity='exact', period=NULL
--     "evening walk"     -> time_value=NULL,    granularity='period', period='evening'
--     "gave the bike in" -> time_value=NULL,    granularity='none',   period=NULL
-- The UI shows a clock ONLY when granularity='exact'.
--
-- source_text is the span of the entry this was extracted from. It is what
-- makes an extracted fact auditable, and it is not optional.

CREATE TABLE events (
    id               INTEGER PRIMARY KEY AUTOINCREMENT,
    entry_id         INTEGER NOT NULL REFERENCES entries (id) ON DELETE CASCADE,
    entity_id        INTEGER REFERENCES entities (id) ON DELETE SET NULL,

    action           TEXT    NOT NULL,
    category         TEXT    NOT NULL DEFAULT 'other'
                             CHECK (category IN ('work', 'family', 'personal',
                                                 'finance', 'health', 'travel',
                                                 'maintenance', 'pets',
                                                 'tasks', 'other')),

    amount           REAL,
    currency         TEXT,

    event_date       TEXT    NOT NULL,
    time_value       TEXT,
    time_granularity TEXT    NOT NULL DEFAULT 'none'
                             CHECK (time_granularity IN ('exact', 'period', 'none')),
    period           TEXT    CHECK (period IS NULL OR period IN
                                    ('morning', 'afternoon', 'evening', 'night')),

    source_text      TEXT    NOT NULL,
    confidence       REAL,

    -- Set to 1 when the user edits the event. On reprocessing, rows with
    -- is_user_verified = 1 are preserved and everything else is replaced.
    is_user_verified INTEGER NOT NULL DEFAULT 0 CHECK (is_user_verified IN (0, 1)),

    created_at       TEXT    NOT NULL
);

CREATE INDEX idx_events_entry    ON events (entry_id);
CREATE INDEX idx_events_entity   ON events (entity_id, event_date DESC);
CREATE INDEX idx_events_date     ON events (event_date DESC);
CREATE INDEX idx_events_category ON events (category, event_date DESC);

-- ---------------------------------------------------------------------------
-- tags
-- ---------------------------------------------------------------------------
-- Open vocabulary, no colour. Tags filter; categories colour.

CREATE TABLE tags (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    name       TEXT    NOT NULL UNIQUE,
    created_at TEXT    NOT NULL
);

CREATE TABLE entry_tags (
    entry_id INTEGER NOT NULL REFERENCES entries (id) ON DELETE CASCADE,
    tag_id   INTEGER NOT NULL REFERENCES tags (id)    ON DELETE CASCADE,
    PRIMARY KEY (entry_id, tag_id)
);

CREATE INDEX idx_entry_tags_tag ON entry_tags (tag_id);

-- ---------------------------------------------------------------------------
-- embeddings
-- ---------------------------------------------------------------------------
-- vector is a JSON array of floats. Fine at journal scale; loaded into memory
-- once at app start and compared with cosine similarity in JS.
-- model and dimensions are stored so a provider change tells you exactly
-- which vectors are stale and need re-embedding.

CREATE TABLE embeddings (
    entry_id   INTEGER PRIMARY KEY REFERENCES entries (id) ON DELETE CASCADE,
    vector     TEXT    NOT NULL,
    model      TEXT    NOT NULL,
    dimensions INTEGER NOT NULL,
    created_at TEXT    NOT NULL
);

-- ---------------------------------------------------------------------------
-- full-text search
-- ---------------------------------------------------------------------------
-- Tier 2 of retrieval: exact-word lookup, works offline, costs nothing.
-- External-content table — it indexes `entries` rather than duplicating it.

CREATE VIRTUAL TABLE entries_fts USING fts5 (
    title,
    raw_text,
    content    = 'entries',
    content_rowid = 'id',
    tokenize   = 'unicode61 remove_diacritics 2'
);

CREATE TRIGGER entries_fts_insert AFTER INSERT ON entries BEGIN
    INSERT INTO entries_fts (rowid, title, raw_text)
    VALUES (new.id, new.title, new.raw_text);
END;

CREATE TRIGGER entries_fts_delete AFTER DELETE ON entries BEGIN
    INSERT INTO entries_fts (entries_fts, rowid, title, raw_text)
    VALUES ('delete', old.id, old.title, old.raw_text);
END;

CREATE TRIGGER entries_fts_update AFTER UPDATE ON entries BEGIN
    INSERT INTO entries_fts (entries_fts, rowid, title, raw_text)
    VALUES ('delete', old.id, old.title, old.raw_text);
    INSERT INTO entries_fts (rowid, title, raw_text)
    VALUES (new.id, new.title, new.raw_text);
END;

-- ---------------------------------------------------------------------------
-- settings
-- ---------------------------------------------------------------------------
-- Small key/value store so there's no need for AsyncStorage. Secrets live in
-- SecureStore, not here.

CREATE TABLE settings (
    key   TEXT PRIMARY KEY,
    value TEXT NOT NULL
);

PRAGMA user_version = 1;
