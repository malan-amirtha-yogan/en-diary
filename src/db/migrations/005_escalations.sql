-- En Diary — migration 005
--
-- Adds escalations: one row per question that a retrieval tier could not
-- answer on its own.
--
-- Required by the retrieval design. Tier 1 is meant to grow, and the only
-- honest source of what it is still missing is the questions it actually
-- failed on, in the user's own words. Without this the parser gets extended
-- by guesswork.
--
-- The question is stored raw. It is the user's own text, it never leaves the
-- phone, and a normalised version would lose exactly the phrasing that makes
-- the log useful.

CREATE TABLE escalations (
    id           INTEGER PRIMARY KEY AUTOINCREMENT,
    question     TEXT    NOT NULL,
    -- The tier that ended up answering. 0 means nothing could.
    answered_by  INTEGER NOT NULL,
    -- Why the tier below this one declined: 'unresolved', 'ambiguous', or a
    -- short parser reason. This is what turns the log into a to-do list.
    reason       TEXT    NOT NULL,
    created_at   TEXT    NOT NULL
);

CREATE INDEX idx_escalations_created ON escalations (created_at DESC);

PRAGMA user_version = 5;
