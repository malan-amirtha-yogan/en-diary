-- En Diary — migration 006
--
-- Makes events.currency structural instead of hopeful.
--
-- SQLite cannot alter a CHECK constraint, so the table is rebuilt. The runner
-- turns foreign keys OFF around the migration and runs PRAGMA foreign_key_check
-- afterwards, which is SQLite's documented procedure -- events references both
-- entries(id) and entities(id).
--
-- Why: the gateway stamps INR on every amount it returns, but the event editor
-- wrote an amount without one, so a hand-typed 800 landed with currency NULL.
-- Insights required currency = 'INR' and dropped it; day detail accepted NULL
-- and counted it; tier 1 of Ask filtered on neither. Three screens, three
-- totals for the same money. En Diary is single currency, so the fix is to say
-- so in the schema: an amount always carries a currency, and it is always INR.

CREATE TABLE events_new (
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
    currency         TEXT    CHECK (currency IS NULL OR currency = 'INR'),

    event_date       TEXT    NOT NULL,
    time_value       TEXT,
    time_granularity TEXT    NOT NULL DEFAULT 'none'
                             CHECK (time_granularity IN ('exact', 'period', 'none')),
    period           TEXT    CHECK (period IS NULL OR period IN
                                    ('morning', 'afternoon', 'evening', 'night')),

    source_text      TEXT    NOT NULL,
    confidence       REAL,

    is_user_verified INTEGER NOT NULL DEFAULT 0 CHECK (is_user_verified IN (0, 1)),

    created_at       TEXT    NOT NULL,

    -- An amount with no currency is what split the totals. A currency with no
    -- amount says nothing, so it is cleared rather than carried.
    CHECK ((amount IS NULL AND currency IS NULL)
           OR (amount IS NOT NULL AND currency IS NOT NULL))
);

INSERT INTO events_new (id, entry_id, entity_id, action, category, amount, currency,
                        event_date, time_value, time_granularity, period,
                        source_text, confidence, is_user_verified, created_at)
    SELECT id, entry_id, entity_id, action, category, amount,
           CASE WHEN amount IS NULL THEN NULL ELSE 'INR' END,
           event_date, time_value, time_granularity, period,
           source_text, confidence, is_user_verified, created_at
    FROM events;

DROP TABLE events;

ALTER TABLE events_new RENAME TO events;

CREATE INDEX idx_events_entry    ON events (entry_id);
CREATE INDEX idx_events_entity   ON events (entity_id, event_date DESC);
CREATE INDEX idx_events_date     ON events (event_date DESC);
CREATE INDEX idx_events_category ON events (category, event_date DESC);

PRAGMA user_version = 6;
