import { getDatabase } from '@/db/database';
import { formatDayMonth } from '@/lib/date';
import type { Answer, AnswerSource } from '@/types/answer';

/**
 * Tier 2: exact words, offline, no model. When tier 1 cannot parse a question
 * into a structure, the words themselves are still worth looking up - and a
 * snippet from the entry is an answer the user can verify at a glance.
 *
 * This tier never phrases a claim about the content. It reports what matched
 * and shows the lines, which is all keyword search actually knows.
 */

/** Question scaffolding carries no signal, and drags in unrelated entries. */
const STOPWORDS = new Set([
  'a',
  'about',
  'all',
  'am',
  'an',
  'and',
  'any',
  'are',
  'at',
  'be',
  'did',
  'do',
  'does',
  'for',
  'from',
  'had',
  'has',
  'have',
  'how',
  'i',
  'in',
  'is',
  'it',
  'many',
  'me',
  'much',
  'my',
  'of',
  'often',
  'on',
  'or',
  'show',
  'that',
  'the',
  'their',
  'them',
  'there',
  'this',
  'to',
  'was',
  'were',
  'what',
  'when',
  'where',
  'which',
  'who',
  'why',
  'with',
  'you',
  'your',
]);

export function contentTerms(question: string): string[] {
  const terms = question
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter((term) => term.length > 1 && !STOPWORDS.has(term));
  return [...new Set(terms)];
}

/**
 * Builds the MATCH expression. Every term is quoted, which is what stops a
 * word like `AND` or a stray `*` in the question from being read as FTS5
 * syntax. Returns null when nothing but scaffolding is left - that is an
 * abstention, not an empty search.
 *
 * AND, not OR. Tier 2 is exact-word lookup: if an entry does not contain
 * every word that was asked about, matching it is a guess, and guessing here
 * would block the question from reaching a tier that could actually answer
 * it. This is what makes tier 2 hand over instead of replying with a count.
 */
export function toMatchQuery(question: string): string | null {
  const terms = contentTerms(question);
  if (terms.length === 0) return null;
  return terms.map((term) => `"${term}"`).join(' AND ');
}

type MatchRow = {
  entry_id: number;
  entry_date: string;
  title: string | null;
  snippet: string | null;
};

const RESULT_LIMIT = 6;

/** Null means tier 2 found nothing and the question should escalate. */
export async function answerFromFts(question: string): Promise<Answer | null> {
  const match = toMatchQuery(question);
  if (!match) return null;

  const db = await getDatabase();
  const rows = await db.getAllAsync<MatchRow>(
    `SELECT en.id AS entry_id, en.entry_date, en.title,
            snippet(entries_fts, 1, '', '', '…', 12) AS snippet
     FROM entries_fts
     JOIN entries en ON en.id = entries_fts.rowid
     WHERE entries_fts MATCH ? AND en.status != 'deleted'
     ORDER BY bm25(entries_fts) ASC
     LIMIT ${RESULT_LIMIT}`,
    match,
  );

  if (rows.length === 0) return null;

  const sources: AnswerSource[] = rows.map((row) => ({
    entryId: row.entry_id,
    entryDate: row.entry_date,
    title: row.title,
    snippet: row.snippet,
  }));

  // The line itself, not a count of lines. A tier that can only report how
  // many things it found has not answered anything.
  const [top] = rows;
  const others = rows.length - 1;
  const more = others > 0 ? ` And ${others} more ${others === 1 ? 'entry' : 'entries'}.` : '';

  return {
    text: `${formatDayMonth(top.entry_date)}: "${(top.snippet ?? '').trim()}"${more}`,
    sources,
    tier: 2,
  };
}
