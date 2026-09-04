import { getDatabase } from '@/db/database';
import { listEntriesOnMonthDay } from '@/db/repositories/entries';
import type { Category } from '@/constants/categories';
import type { LocalDate } from '@/lib/date';
import { SPEND_FILTER } from '@/lib/expense';
import type { Entry } from '@/types/entry';

/**
 * What the diary can say about itself without a model: the same day in
 * earlier years, and the few days a period will be remembered by. Every
 * number here is counted in SQL, so a highlight cannot describe something
 * that was not written.
 */

export type OnThisDay = { yearsAgo: number; entries: Entry[] };

/** Grouped by how long ago, because that is how the screen reads them out. */
export async function onThisDay(today: LocalDate): Promise<OnThisDay[]> {
  const thisYear = Number(today.slice(0, 4));
  const entries = await listEntriesOnMonthDay(today.slice(5), today.slice(0, 4));

  const byYear = new Map<number, Entry[]>();
  for (const entry of entries) {
    const yearsAgo = thisYear - Number(entry.entryDate.slice(0, 4));
    byYear.set(yearsAgo, [...(byYear.get(yearsAgo) ?? []), entry]);
  }

  return [...byYear.entries()]
    .map(([yearsAgo, entries]) => ({ yearsAgo, entries }))
    .sort((a, b) => a.yearsAgo - b.yearsAgo);
}

export type DateRange = { start: LocalDate; end: LocalDate };

export type Highlight = {
  kind: 'longest' | 'busiest' | 'biggest-spend' | 'first';
  entryId: number;
  entryDate: LocalDate;
  title: string | null;
  /** The one fact that earned this entry its place, already phrased. */
  detail: string;
};

/** The longest thing written in the period, by word count. */
async function longestEntry(range: DateRange): Promise<Highlight | null> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{
    id: number;
    entry_date: string;
    title: string | null;
    words: number;
  }>(
    `SELECT id, entry_date, title,
            LENGTH(TRIM(raw_text)) - LENGTH(REPLACE(TRIM(raw_text), ' ', '')) + 1 AS words
     FROM entries
     WHERE status != 'deleted' AND entry_date BETWEEN ? AND ? AND TRIM(raw_text) != ''
     ORDER BY words DESC
     LIMIT 1`,
    range.start,
    range.end,
  );
  if (!row) return null;
  return {
    kind: 'longest',
    entryId: row.id,
    entryDate: row.entry_date,
    title: row.title,
    detail: `${row.words} ${row.words === 1 ? 'word' : 'words'}`,
  };
}

/** The entry that turned into the most events. */
async function busiestEntry(range: DateRange): Promise<Highlight | null> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{
    id: number;
    entry_date: string;
    title: string | null;
    events: number;
  }>(
    `SELECT en.id, en.entry_date, en.title, COUNT(e.id) AS events
     FROM entries en
     JOIN events e ON e.entry_id = en.id
     WHERE en.status != 'deleted' AND en.entry_date BETWEEN ? AND ?
     GROUP BY en.id
     ORDER BY events DESC, en.entry_date DESC
     LIMIT 1`,
    range.start,
    range.end,
  );
  if (!row || row.events < 2) return null;
  return {
    kind: 'busiest',
    entryId: row.id,
    entryDate: row.entry_date,
    title: row.title,
    detail: `${row.events} things happened`,
  };
}

/** The single largest amount actually written down. */
async function biggestSpend(range: DateRange): Promise<Highlight | null> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{
    id: number;
    entry_date: string;
    title: string | null;
    action: string;
    amount: number;
    category: Category;
  }>(
    `SELECT en.id, en.entry_date, en.title, e.action, e.amount, e.category
     FROM events e
     JOIN entries en ON en.id = e.entry_id
     WHERE en.status != 'deleted' AND e.event_date BETWEEN ? AND ? AND ${SPEND_FILTER}
     ORDER BY e.amount DESC
     LIMIT 1`,
    range.start,
    range.end,
  );
  if (!row) return null;
  return {
    kind: 'biggest-spend',
    entryId: row.id,
    entryDate: row.entry_date,
    title: row.title,
    detail: row.action,
  };
}

/** Where the diary starts. Shown once the diary is old enough to have one. */
async function firstEntry(): Promise<Highlight | null> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ id: number; entry_date: string; title: string | null }>(
    `SELECT id, entry_date, title FROM entries
     WHERE status != 'deleted'
     ORDER BY entry_date ASC
     LIMIT 1`,
  );
  if (!row) return null;
  return {
    kind: 'first',
    entryId: row.id,
    entryDate: row.entry_date,
    title: row.title,
    detail: 'Where your diary starts',
  };
}

/** The amount that goes beside the biggest-spend highlight, or null. */
export async function biggestSpendAmount(range: DateRange): Promise<number | null> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ amount: number | null }>(
    `SELECT MAX(e.amount) AS amount
     FROM events e
     JOIN entries en ON en.id = e.entry_id
     WHERE en.status != 'deleted' AND e.event_date BETWEEN ? AND ? AND ${SPEND_FILTER}`,
    range.start,
    range.end,
  );
  return row?.amount ?? null;
}

export async function listHighlights(range: DateRange): Promise<Highlight[]> {
  const found = await Promise.all([
    busiestEntry(range),
    longestEntry(range),
    biggestSpend(range),
    firstEntry(),
  ]);
  return found.filter((highlight): highlight is Highlight => highlight !== null);
}
