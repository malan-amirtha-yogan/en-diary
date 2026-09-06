-- En Diary — migration 007
--
-- Backfills events.amount_direction and indexes it. Separate from 006 because
-- both statements name the column 006 adds, and a migration is prepared as one
-- batch against the schema as it stands before it runs.
--
-- Every existing amount was extracted as spending and displayed as spending,
-- so 'spent' is what the user has already been shown. Leaving them NULL would
-- be more honest about what the model was never asked, but it would silently
-- change totals they have already seen, which is worse. Reprocessing an entry
-- re-reads the direction from the text and corrects the rows that were credits.
--
-- Only rows that carry an amount. A row with no amount has no direction to
-- have, and stamping one would invent a fact about money that was never
-- mentioned.

UPDATE events SET amount_direction = 'spent'
    WHERE amount IS NOT NULL AND amount_direction IS NULL;

-- Spending questions filter on this before they sum, so it is worth indexing
-- next to the date every such query already orders by.
CREATE INDEX IF NOT EXISTS idx_events_direction
    ON events (amount_direction, event_date DESC);

PRAGMA user_version = 7;
