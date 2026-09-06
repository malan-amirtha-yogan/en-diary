-- En Diary — migration 006
--
-- Adds events.amount_direction: whether money moved out or in.
--
-- Why: amount carried no direction, so every number the writer mentioned was
-- counted as spending. "Salary credited 30000" and "spent 30000" produced the
-- same row, and Day detail, Insights and the tier-1 "how much did I spend"
-- answer all reported money coming in as money going out. A total that is
-- wrong by twice the amount is worse than no total.
--
-- ADD COLUMN rather than a table rebuild: this adds a CHECK on a new column,
-- which SQLite allows, instead of altering an existing one, which it does not.
--
-- NOTHING ELSE BELONGS IN THIS FILE. The runner hands a whole migration to
-- one execAsync, and expo-sqlite prepares that batch before it runs it, so a
-- statement naming a column the batch itself is about to add fails to prepare
-- against the schema as it stands now. The backfill and the index reference
-- amount_direction, so they wait for 007, by which point this has committed.

ALTER TABLE events ADD COLUMN amount_direction TEXT
    CHECK (amount_direction IS NULL OR amount_direction IN ('spent', 'received'));

PRAGMA user_version = 6;
