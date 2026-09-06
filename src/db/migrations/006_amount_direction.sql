-- En Diary — migration 006
--
-- Adds events.amount_direction: whether money moved out or in.
--
-- Why: `amount` carried no direction, so every number the writer mentioned was
-- counted as spending. "Salary credited 30000" and "spent 30000" produced the
-- same row, and Day detail, Insights and the tier-1 "how much did I spend"
-- answer all reported money coming in as money going out. A total that is
-- wrong by twice the amount is worse than no total.
--
-- NULL means an amount whose direction is unknown, which is what an old row
-- would honestly be. It is not left NULL here though: every existing amount
-- was both extracted and displayed as spending, so 'spent' is what the user
-- has already been shown, and inventing uncertainty after the fact would
-- change totals they have seen. Reprocessing an entry re-reads the direction
-- from the text and corrects the rows that were actually credits.
--
-- ADD COLUMN rather than a table rebuild: this adds a CHECK on a new column,
-- which SQLite allows, instead of altering an existing one, which it does not.

ALTER TABLE events ADD COLUMN amount_direction TEXT
    CHECK (amount_direction IS NULL OR amount_direction IN ('spent', 'received'));

UPDATE events SET amount_direction = 'spent' WHERE amount IS NOT NULL;

-- Spending questions filter on this before they sum, so it is worth indexing
-- next to the date every such query already orders by.
CREATE INDEX idx_events_direction ON events (amount_direction, event_date DESC);

PRAGMA user_version = 6;
