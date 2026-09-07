-- En Diary — migration 009
--
-- Gives a direction to amounts that never got one. Migration 007 deliberately
-- left them NULL rather than stamping every old amount 'spent', and that was
-- right: a credited salary counted as spending is wrong by twice the amount.
-- But the consequence is that every amount written before the column existed,
-- and every amount imported from an export that predates it, counts in
-- neither total. Insights shows Spent 0 and Received 0 while the money sits
-- in the "unclear" line.
--
-- So this reads the words the writer actually used instead of guessing from
-- nothing. "Credited", "salary", "refund", "cashback", "got paid", "paid me",
-- "gave me" and "sent me" are money coming in. Anything else carrying an
-- amount is money going out, which is what the overwhelming majority of diary
-- amounts are.
--
-- The two traps this had to be written around, both real:
--   "gave 1000 to Amma" is money going OUT. Only "gave ME" is money coming in,
--   so the pattern is the two words together and never "gave" alone.
--   "paid the credit card bill" is money going OUT. Matching "credit" would
--   have made it income, so the pattern is "credited" and never "credit".
-- "Returned" was dropped entirely: "returned 500 to Ravi" and "the shop
-- returned 500" go opposite ways and the word cannot tell them apart.
--
-- This IS a guess, and the user asked for it knowing that. It is a guess with
-- a correction path: the event editor now sets amount_direction by hand, and
-- editing a row marks it is_user_verified so reprocessing cannot undo the
-- correction. Rows already verified by hand are left alone here.
UPDATE events
   SET amount_direction = 'received'
 WHERE amount IS NOT NULL
   AND amount_direction IS NULL
   AND is_user_verified = 0
   AND (LOWER(source_text) LIKE '%credited%'
     OR LOWER(source_text) LIKE '%salary%'
     OR LOWER(source_text) LIKE '%refund%'
     OR LOWER(source_text) LIKE '%cashback%'
     OR LOWER(source_text) LIKE '%got paid%'
     OR LOWER(source_text) LIKE '%paid me%'
     OR LOWER(source_text) LIKE '%gave me%'
     OR LOWER(source_text) LIKE '%sent me%'
     OR LOWER(source_text) LIKE '%received%');

UPDATE events
   SET amount_direction = 'spent'
 WHERE amount IS NOT NULL
   AND amount_direction IS NULL
   AND is_user_verified = 0;

-- An amount with no currency is filtered out of every money total, so a row
-- repaired above would still be invisible. The app is single currency by
-- design: an amount on file is rupees.
UPDATE events
   SET currency = 'INR'
 WHERE amount IS NOT NULL
   AND currency IS NULL;

PRAGMA user_version = 9;
