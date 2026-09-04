-- En Diary — migration 003
--
-- Adds entries.suggested_titles: a JSON array of the titles the model
-- proposed, so the review screen can offer them after the fact.
--
-- Needed because non-negotiable 4 applies the first suggestion immediately
-- and never blocks the user on choosing. The other two have to survive
-- somewhere until they open review, which may be days later or never.
--
-- ADD COLUMN needs no table rebuild, so this one is not touching a CHECK.

ALTER TABLE entries ADD COLUMN suggested_titles TEXT;

PRAGMA user_version = 3;
