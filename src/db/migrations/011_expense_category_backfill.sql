-- En Diary — migration 011
--
-- Indexes the column 010 added, and gives a purpose to amounts already on
-- file. Everything in the diary predates this column, so without a backfill
-- the new Spend summary opens with every rupee sitting under "Uncategorised" -
-- technically honest, practically useless.
--
-- The words the writer used are the only evidence available, so that is what
-- this reads, most specific pattern first. Where the words say nothing the row
-- stays NULL and the screen shows it as Uncategorised rather than inventing a
-- purpose for it.
--
-- Only rows with an amount, because a purpose without money is not spending,
-- and never a row the user already edited by hand.
CREATE INDEX IF NOT EXISTS idx_events_expense
    ON events (expense_category, event_date DESC);

-- Money coming in is classified FIRST, before any spending pattern gets a look
-- at it. "Got a refund of 300 from Amazon" otherwise matches the shopping
-- pattern on the word Amazon and files an incoming refund as an outgoing
-- purchase, which is the direction bug this whole column has to avoid.
UPDATE events SET expense_category = 'refunds'
 WHERE amount IS NOT NULL AND expense_category IS NULL AND is_user_verified = 0
   AND amount_direction = 'received'
   AND (LOWER(source_text) LIKE '%refund%' OR LOWER(source_text) LIKE '%cashback%');

UPDATE events SET expense_category = 'income'
 WHERE amount IS NOT NULL AND expense_category IS NULL AND is_user_verified = 0
   AND amount_direction = 'received';

UPDATE events SET expense_category = 'fuel'
 WHERE amount IS NOT NULL AND expense_category IS NULL AND is_user_verified = 0
   AND (LOWER(source_text) LIKE '%petrol%' OR LOWER(source_text) LIKE '%diesel%'
     OR LOWER(source_text) LIKE '%fuel%'   OR LOWER(source_text) LIKE '%bunk%');

UPDATE events SET expense_category = 'groceries'
 WHERE amount IS NOT NULL AND expense_category IS NULL AND is_user_verified = 0
   AND (LOWER(source_text) LIKE '%grocer%'    OR LOWER(source_text) LIKE '%vegetable%'
     OR LOWER(source_text) LIKE '%provision%' OR LOWER(source_text) LIKE '%kirana%'
     OR LOWER(source_text) LIKE '%supermarket%' OR LOWER(source_text) LIKE '%milk%');

UPDATE events SET expense_category = 'dining'
 WHERE amount IS NOT NULL AND expense_category IS NULL AND is_user_verified = 0
   AND (LOWER(source_text) LIKE '%hotel food%' OR LOWER(source_text) LIKE '%restaurant%'
     OR LOWER(source_text) LIKE '%swiggy%'    OR LOWER(source_text) LIKE '%zomato%'
     OR LOWER(source_text) LIKE '%tea%'       OR LOWER(source_text) LIKE '%coffee%'
     OR LOWER(source_text) LIKE '%snack%'     OR LOWER(source_text) LIKE '%breakfast%'
     OR LOWER(source_text) LIKE '%lunch%'     OR LOWER(source_text) LIKE '%dinner%'
     OR LOWER(source_text) LIKE '%biryani%'   OR LOWER(source_text) LIKE '%parotta%'
     OR LOWER(source_text) LIKE '%poratta%'   OR LOWER(source_text) LIKE '%dosa%'
     OR LOWER(source_text) LIKE '%idli%'      OR LOWER(source_text) LIKE '%meals%');

UPDATE events SET expense_category = 'health'
 WHERE amount IS NOT NULL AND expense_category IS NULL AND is_user_verified = 0
   AND (LOWER(source_text) LIKE '%medicine%' OR LOWER(source_text) LIKE '%tablet%'
     OR LOWER(source_text) LIKE '%pharmac%'  OR LOWER(source_text) LIKE '%medical%'
     OR LOWER(source_text) LIKE '%doctor%'   OR LOWER(source_text) LIKE '%hospital%'
     OR LOWER(source_text) LIKE '%clinic%'   OR LOWER(source_text) LIKE '%scan%');

UPDATE events SET expense_category = 'pets'
 WHERE amount IS NOT NULL AND expense_category IS NULL AND is_user_verified = 0
   AND (LOWER(source_text) LIKE '%vet%'      OR LOWER(source_text) LIKE '%pet food%'
     OR LOWER(source_text) LIKE '%dog%'      OR LOWER(source_text) LIKE '%cat %'
     OR LOWER(source_text) LIKE '%puppy%'    OR LOWER(source_text) LIKE '%grooming%');

UPDATE events SET expense_category = 'vehicle'
 WHERE amount IS NOT NULL AND expense_category IS NULL AND is_user_verified = 0
   AND (LOWER(source_text) LIKE '%service%'  OR LOWER(source_text) LIKE '%puncture%'
     OR LOWER(source_text) LIKE '%mechanic%' OR LOWER(source_text) LIKE '%spare%'
     OR LOWER(source_text) LIKE '%insurance%' OR LOWER(source_text) LIKE '%tyre%');

UPDATE events SET expense_category = 'transport'
 WHERE amount IS NOT NULL AND expense_category IS NULL AND is_user_verified = 0
   AND (LOWER(source_text) LIKE '%bus %'   OR LOWER(source_text) LIKE '%train%'
     OR LOWER(source_text) LIKE '%ticket%' OR LOWER(source_text) LIKE '%auto%'
     OR LOWER(source_text) LIKE '%cab%'    OR LOWER(source_text) LIKE '%uber%'
     OR LOWER(source_text) LIKE '%ola%'    OR LOWER(source_text) LIKE '%toll%'
     OR LOWER(source_text) LIKE '%parking%' OR LOWER(source_text) LIKE '%flight%');

UPDATE events SET expense_category = 'bills'
 WHERE amount IS NOT NULL AND expense_category IS NULL AND is_user_verified = 0
   AND (LOWER(source_text) LIKE '%recharge%'  OR LOWER(source_text) LIKE '%bill%'
     OR LOWER(source_text) LIKE '%current%'   OR LOWER(source_text) LIKE '%electricity%'
     OR LOWER(source_text) LIKE '%rent%'      OR LOWER(source_text) LIKE '%fees%'
     OR LOWER(source_text) LIKE '%fee %'      OR LOWER(source_text) LIKE '%subscription%');

UPDATE events SET expense_category = 'shopping'
 WHERE amount IS NOT NULL AND expense_category IS NULL AND is_user_verified = 0
   AND (LOWER(source_text) LIKE '%amazon%'  OR LOWER(source_text) LIKE '%flipkart%'
     OR LOWER(source_text) LIKE '%ordered%' OR LOWER(source_text) LIKE '%shirt%'
     OR LOWER(source_text) LIKE '%dress%'   OR LOWER(source_text) LIKE '%shop%'
     OR LOWER(source_text) LIKE '%gift%');

-- Money handed to a person with nothing said about what it was for. This is
-- last on the spending side so a named purpose always wins over it.
UPDATE events SET expense_category = 'transfers'
 WHERE amount IS NOT NULL AND expense_category IS NULL AND is_user_verified = 0
   AND (LOWER(source_text) LIKE '%gave%' OR LOWER(source_text) LIKE '%sent%'
     OR LOWER(source_text) LIKE '%transfer%' OR LOWER(source_text) LIKE '%gpay%'
     OR LOWER(source_text) LIKE '%upi%'   OR LOWER(source_text) LIKE '%lent%');

PRAGMA user_version = 11;
