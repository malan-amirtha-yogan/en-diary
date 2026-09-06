-- En Diary — migration 007
--
-- Indexes events.amount_direction. Separate from 006 because it names the
-- column 006 adds, and a migration is prepared as one batch against the
-- schema as it stands before it runs.
--
-- IT DOES NOT BACKFILL. An earlier version stamped every existing amount as
-- 'spent', on the reasoning that spending is what those rows had already been
-- displayed as. That reasoning was wrong, and the diary it was about to run
-- against proves it: of three amounts on file, one is "9355 credited to my
-- account for Salary". Blanket 'spent' would have reported over ten thousand
-- rupees of spending on a day the writer was paid - the very bug this column
-- exists to fix, reintroduced by the migration meant to fix it.
--
-- So old amounts keep a NULL direction, which is what they honestly are: the
-- model was never asked which way they went. NULL is counted in neither
-- total and reported on its own, and the event editor can set it by hand.
-- Never invent precision the writer did not write.

CREATE INDEX IF NOT EXISTS idx_events_direction
    ON events (amount_direction, event_date DESC);

PRAGMA user_version = 7;
