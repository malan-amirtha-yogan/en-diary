-- En Diary — migration 010
--
-- Adds what money was FOR. `category` says what the day was about, which is a
-- different question: petrol and vegetables are both "maintenance" or "other"
-- there, so a spending summary built on it says nothing. This column answers
-- "what did this rupee buy" and is set only on events that carry an amount.
--
-- Plain TEXT with no CHECK, deliberately, for the reason written into
-- REPAIRABLE_COLUMNS in database.ts: a CHECK is what failed to survive on a
-- real device during migration 006, and the allowed values are enforced in
-- code on every path that writes this column.
--
-- Nothing else happens here. Migration 006 put its ALTER TABLE and its
-- backfill in one batch, the batch was prepared against the schema as it stood
-- before the ALTER, and the migration could not run at all. The index and the
-- backfill are 011 for that reason and no other.
ALTER TABLE events ADD COLUMN expense_category TEXT;

PRAGMA user_version = 10;
