-- En Diary — migration 006
--
-- Adds events.amount_direction: whether money moved out or in.
--
-- Why: amount carried no direction, so every number the writer mentioned was
-- counted as spending. "Salary credited 9355" and "spent 760 on the bus fare"
-- produced the same row, and Day detail, Insights and the tier-1 "how much did
-- I spend" answer all reported money coming in as money going out. A total
-- that is wrong by twice the amount is worse than no total.
--
-- NO CHECK CONSTRAINT, deliberately. The first version of this statement
-- carried CHECK (amount_direction IN ('spent','received')) and on a real
-- device it did not apply - while this migration's own PRAGMA user_version
-- committed, leaving a database that claimed version 6 with no such column
-- and every later migration failing against it. The values are enforced where
-- they are produced instead: normalize.py on the gateway, toAmountDirection
-- in the app, and the importer's parser. A constraint that silently does not
-- apply is worth less than one the code actually holds to.
--
-- NOTHING ELSE BELONGS IN THIS FILE. The runner hands a whole migration to
-- one execAsync, and a statement naming a column the same batch is adding
-- fails to prepare against the schema as it stands. The index waits for 007.

ALTER TABLE events ADD COLUMN amount_direction TEXT;

PRAGMA user_version = 6;
