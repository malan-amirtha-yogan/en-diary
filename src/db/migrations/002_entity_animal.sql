-- En Diary — migration 002
--
-- Adds 'animal' to entities.type.
--
-- SQLite cannot alter a CHECK constraint, so the table is rebuilt. The runner
-- turns foreign keys OFF around the migration and runs PRAGMA foreign_key_check
-- afterwards, which is SQLite's documented procedure for this kind of change --
-- entity_aliases and events both reference entities(id).
--
-- Why: 'pets' is a category, but every animal was resolving to type 'object',
-- so "Kutty" and "the white pigeon" could not be told apart from a chair.

CREATE TABLE entities_new (
    id             INTEGER PRIMARY KEY AUTOINCREMENT,
    name           TEXT    NOT NULL,
    canonical_name TEXT    NOT NULL,
    type           TEXT    NOT NULL
                           CHECK (type IN ('person', 'place', 'vehicle',
                                           'object', 'project',
                                           'organization', 'activity',
                                           'animal')),
    first_seen_at  TEXT    NOT NULL,
    last_seen_at   TEXT    NOT NULL,
    UNIQUE (canonical_name, type)
);

INSERT INTO entities_new (id, name, canonical_name, type, first_seen_at, last_seen_at)
    SELECT id, name, canonical_name, type, first_seen_at, last_seen_at FROM entities;

DROP TABLE entities;

ALTER TABLE entities_new RENAME TO entities;

PRAGMA user_version = 2;
