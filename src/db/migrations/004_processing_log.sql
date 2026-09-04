-- En Diary — migration 004
--
-- Adds processing_log: one row per processing attempt that did not produce a
-- summary, with what the gateway said.
--
-- Needed because the entry rows now only ever read as in flight. A transient
-- failure keeps the entry queued and never surfaces on Home, so the reason it
-- is still waiting has to be recorded somewhere the user can go and read it.
-- entries.processing_error only holds the last message; this keeps the trail.

CREATE TABLE processing_log (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    entry_id   INTEGER NOT NULL REFERENCES entries (id) ON DELETE CASCADE,
    attempt    INTEGER NOT NULL,
    message    TEXT    NOT NULL,
    -- Whether the queue is going to try this one again, so a permanent
    -- rejection reads differently from a wait.
    retryable  INTEGER NOT NULL DEFAULT 1,
    created_at TEXT    NOT NULL
);

CREATE INDEX idx_processing_log_created ON processing_log (created_at DESC);

PRAGMA user_version = 4;
