-- En Diary — migration 008
--
-- Repairs event_date values that are not a date. The extraction prompt asked
-- the model to set event_date "when the writer stated a different day" and
-- never said in what format, so it returned what the writer wrote: "today",
-- "12th", "last Sunday". normalize.py passed those straight through - it has
-- an ISO check, but only the question path used it.
--
-- Every Insights query filters `event_date BETWEEN start AND end`. A row
-- holding "12th" matches no range that exists, so those events were counted
-- nowhere: not in the totals, not in the category split, not in money in or
-- out, not in top entities. They were not lost, only invisible.
--
-- The entry's own date is the only honest replacement. The day the writer
-- meant is not recoverable from "12th" - which month, which year - and the
-- entry date is what an event with no stated day already gets.
UPDATE events
   SET event_date = (SELECT en.entry_date FROM entries en WHERE en.id = events.entry_id)
 WHERE event_date NOT GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]';

PRAGMA user_version = 8;
