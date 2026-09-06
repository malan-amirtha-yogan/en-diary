import type { Category } from '@/constants/categories';
import { getDatabase } from '@/db/database';
import type { LocalDate } from '@/lib/date';

/**
 * Everything Insights shows is counted by SQL over a date range. No model is
 * involved and none is needed - these are facts about what was written, not
 * interpretations of it.
 */

export type DateRange = { start: LocalDate; end: LocalDate };

export type Totals = {
  entries: number;
  days: number;
  words: number;
  events: number;
};

export async function countTotals(range: DateRange): Promise<Totals> {
  const db = await getDatabase();

  const row = await db.getFirstAsync<{
    entries: number;
    days: number;
    words: number;
  }>(
    `SELECT COUNT(*) AS entries,
            COUNT(DISTINCT entry_date) AS days,
            -- Spaces plus one. Approximate on purpose: SQLite has no
            -- tokenizer, and a headline word count does not need one. It can
            -- read a little high where an entry has double spaces.
            COALESCE(SUM(LENGTH(TRIM(raw_text)) - LENGTH(REPLACE(TRIM(raw_text), ' ', '')) + 1), 0)
              AS words
     FROM entries
     WHERE status != 'deleted' AND entry_date BETWEEN ? AND ?`,
    range.start,
    range.end,
  );

  const events = await db.getFirstAsync<{ total: number }>(
    `SELECT COUNT(*) AS total FROM events e
     JOIN entries en ON en.id = e.entry_id
     WHERE en.status != 'deleted' AND e.event_date BETWEEN ? AND ?`,
    range.start,
    range.end,
  );

  return {
    entries: row?.entries ?? 0,
    days: row?.days ?? 0,
    words: row?.entries ? (row.words ?? 0) : 0,
    events: events?.total ?? 0,
  };
}

export type CategoryCount = { category: Category; count: number };

/** Ordered by count, so the shape of the period reads at a glance. */
export async function countByCategory(range: DateRange): Promise<CategoryCount[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{ category: Category; count: number }>(
    `SELECT e.category, COUNT(*) AS count
     FROM events e
     JOIN entries en ON en.id = e.entry_id
     WHERE en.status != 'deleted' AND e.event_date BETWEEN ? AND ?
     GROUP BY e.category
     ORDER BY count DESC`,
    range.start,
    range.end,
  );
  return rows;
}

export type CategorySpend = { category: Category; total: number };

/**
 * Only rupees. The app is single currency by design, so anything carrying a
 * different currency is left out rather than added to a total that would
 * then mean nothing.
 *
 * Spending only. Before `amount_direction` existed this summed every amount,
 * so a credited salary appeared as the biggest expense of the month.
 */
export async function spendByCategory(range: DateRange): Promise<CategorySpend[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{ category: Category; total: number }>(
    `SELECT e.category, SUM(e.amount) AS total
     FROM events e
     JOIN entries en ON en.id = e.entry_id
     WHERE en.status != 'deleted'
       AND e.event_date BETWEEN ? AND ?
       AND e.amount IS NOT NULL
       AND e.amount_direction = 'spent'
       AND e.currency = 'INR'
     GROUP BY e.category
     ORDER BY total DESC`,
    range.start,
    range.end,
  );
  return rows;
}

export type MoneyFlow = { spent: number; received: number; unclear: number };

/**
 * The month in two figures. Kept apart on purpose: one number covering both
 * directions is the bug this column was added to fix, and an amount the entry
 * never gave a direction to belongs in neither.
 */
export async function moneyFlow(range: DateRange): Promise<MoneyFlow> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<MoneyFlow>(
    `SELECT
       COALESCE(SUM(CASE WHEN e.amount_direction = 'spent'    THEN e.amount END), 0) AS spent,
       COALESCE(SUM(CASE WHEN e.amount_direction = 'received' THEN e.amount END), 0) AS received,
       COALESCE(SUM(CASE WHEN e.amount_direction IS NULL      THEN e.amount END), 0) AS unclear
     FROM events e
     JOIN entries en ON en.id = e.entry_id
     WHERE en.status != 'deleted'
       AND e.event_date BETWEEN ? AND ?
       AND e.amount IS NOT NULL
       AND e.currency = 'INR'`,
    range.start,
    range.end,
  );
  return row ?? { spent: 0, received: 0, unclear: 0 };
}

export type DayCategory = { date: LocalDate; category: Category };

/**
 * The category that ran through each day, for the calendar's dots. Phase 3
 * left them neutral because an entry has no category of its own - categories
 * live on events - and inventing one to colour a dot with would have been a
 * claim the data did not support. This derives it instead of storing it: the
 * most frequent category among the day's events, and nothing at all for a day
 * whose entries are not summarized yet.
 *
 * Ties break on the alphabetically first category, so the same day always
 * draws the same colour rather than flickering between two on each read.
 */
export async function listDayCategories(range: DateRange): Promise<DayCategory[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{ date: string; category: Category }>(
    `SELECT en.entry_date AS date, e.category, COUNT(*) AS hits
     FROM events e
     JOIN entries en ON en.id = e.entry_id
     WHERE en.status != 'deleted'
       AND en.entry_date BETWEEN ? AND ?
     GROUP BY en.entry_date, e.category
     ORDER BY en.entry_date, hits DESC, e.category ASC`,
    range.start,
    range.end,
  );

  // The first row per date wins: the ORDER BY above already put the most
  // frequent category first within each day.
  const seen = new Map<string, Category>();
  for (const row of rows) {
    if (!seen.has(row.date)) seen.set(row.date, row.category);
  }
  return [...seen.entries()].map(([date, category]) => ({ date, category }));
}

export type EntityCount = { id: number; name: string; count: number };

export async function topEntities(range: DateRange, limit = 8): Promise<EntityCount[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{ id: number; name: string; count: number }>(
    `SELECT en2.id, en2.name, COUNT(*) AS count
     FROM events e
     JOIN entries en ON en.id = e.entry_id
     JOIN entities en2 ON en2.id = e.entity_id
     WHERE en.status != 'deleted' AND e.event_date BETWEEN ? AND ?
     GROUP BY en2.id
     ORDER BY count DESC, en2.last_seen_at DESC
     LIMIT ?`,
    range.start,
    range.end,
    limit,
  );
  return rows;
}

export type TagCount = { name: string; count: number };

export async function topTags(range: DateRange, limit = 10): Promise<TagCount[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{ name: string; count: number }>(
    `SELECT t.name, COUNT(*) AS count
     FROM entry_tags et
     JOIN tags t ON t.id = et.tag_id
     JOIN entries en ON en.id = et.entry_id
     WHERE en.status != 'deleted' AND en.entry_date BETWEEN ? AND ?
     GROUP BY t.id
     ORDER BY count DESC, t.name
     LIMIT ?`,
    range.start,
    range.end,
    limit,
  );
  return rows;
}
