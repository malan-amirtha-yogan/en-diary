import { getDatabase } from '@/db/database';
import { formatAmount, formatDayMonth, formatEventTime, type LocalDate } from '@/lib/date';
import type { StructuredQuery } from '@/services/search/parser';
import type { Answer, AnswerSource } from '@/types/answer';

/**
 * Tier 1's answer layer. Every sentence here is a format string over rows
 * that SQL counted, so an answer cannot contain a number the database did
 * not produce. No model is called, and none is needed.
 */

type Where = { clause: string; params: (string | number)[] };

/** Filters over `events`, used by count, sum and last. */
function eventWhere(query: StructuredQuery): Where {
  const clauses = ["en.status != 'deleted'"];
  const params: (string | number)[] = [];

  if (query.entity) {
    clauses.push('e.entity_id = ?');
    params.push(query.entity.id);
  }
  if (query.category) {
    clauses.push('e.category = ?');
    params.push(query.category);
  }
  if (query.tag) {
    clauses.push(
      `e.entry_id IN (SELECT et.entry_id FROM entry_tags et
                      JOIN tags t ON t.id = et.tag_id WHERE t.name = ?)`,
    );
    params.push(query.tag);
  }
  if (query.range) {
    clauses.push('e.event_date BETWEEN ? AND ?');
    params.push(query.range.start, query.range.end);
  }

  return { clause: clauses.join(' AND '), params };
}

/** Filters over `entries`, used by list. */
function entryWhere(query: StructuredQuery): Where {
  const clauses = ["en.status != 'deleted'"];
  const params: (string | number)[] = [];

  if (query.entity) {
    clauses.push('en.id IN (SELECT e.entry_id FROM events e WHERE e.entity_id = ?)');
    params.push(query.entity.id);
  }
  if (query.category) {
    clauses.push('en.id IN (SELECT e.entry_id FROM events e WHERE e.category = ?)');
    params.push(query.category);
  }
  if (query.tag) {
    clauses.push(
      `en.id IN (SELECT et.entry_id FROM entry_tags et
                 JOIN tags t ON t.id = et.tag_id WHERE t.name = ?)`,
    );
    params.push(query.tag);
  }
  if (query.range) {
    clauses.push('en.entry_date BETWEEN ? AND ?');
    params.push(query.range.start, query.range.end);
  }

  return { clause: clauses.join(' AND '), params };
}

/** What the answer is about, in the user's own words where possible. */
function subject(query: StructuredQuery): string {
  if (query.entity) return query.entity.name;
  if (query.tag) return query.tag;
  if (query.category) return query.category;
  return 'anything';
}

function when(query: StructuredQuery): string {
  return query.range ? ` in ${query.range.label}` : '';
}

type SourceRow = {
  entry_id: number;
  entry_date: string;
  title: string | null;
  snippet: string | null;
};

function toSources(rows: SourceRow[]): AnswerSource[] {
  return rows.map((row) => ({
    entryId: row.entry_id,
    entryDate: row.entry_date,
    title: row.title,
    snippet: row.snippet,
  }));
}

const SOURCE_LIMIT = 6;

async function countAnswer(query: StructuredQuery): Promise<Answer> {
  const db = await getDatabase();
  const where = eventWhere(query);

  const row = await db.getFirstAsync<{ total: number }>(
    `SELECT COUNT(*) AS total FROM events e
     JOIN entries en ON en.id = e.entry_id
     WHERE ${where.clause}`,
    ...where.params,
  );
  const total = row?.total ?? 0;

  const rows = await db.getAllAsync<SourceRow>(
    `SELECT e.entry_id, en.entry_date, en.title, e.source_text AS snippet
     FROM events e
     JOIN entries en ON en.id = e.entry_id
     WHERE ${where.clause}
     ORDER BY e.event_date DESC
     LIMIT ${SOURCE_LIMIT}`,
    ...where.params,
  );

  const noun = total === 1 ? 'time' : 'times';
  return {
    text:
      total === 0
        ? `Nothing about ${subject(query)}${when(query)}.`
        : `${subject(query)} comes up ${total} ${noun}${when(query)}.`,
    sources: toSources(rows),
    tier: 1,
  };
}

async function sumAnswer(query: StructuredQuery): Promise<Answer> {
  const db = await getDatabase();
  const where = eventWhere(query);

  // Only events that carry an amount. "spent a lot" has none, and counting
  // it as zero would be inventing a number the writer never wrote.
  //
  // Spending only. Summing every amount regardless of direction reported a
  // credited salary as money the user had spent - wrong by twice the amount,
  // and stated with all the confidence of a number SQL counted.
  const row = await db.getFirstAsync<{
    total: number | null;
    entries: number;
    received: number | null;
    unclear: number | null;
  }>(
    `SELECT SUM(CASE WHEN e.amount_direction = 'spent' THEN e.amount END) AS total,
            COUNT(DISTINCT CASE WHEN e.amount_direction = 'spent' THEN e.entry_id END) AS entries,
            SUM(CASE WHEN e.amount_direction = 'received' THEN e.amount END) AS received,
            SUM(CASE WHEN e.amount_direction IS NULL THEN e.amount END) AS unclear
     FROM events e
     JOIN entries en ON en.id = e.entry_id
     WHERE ${where.clause} AND e.amount IS NOT NULL`,
    ...where.params,
  );

  const total = row?.total ?? null;
  const entries = row?.entries ?? 0;
  const received = row?.received ?? null;
  const unclear = row?.unclear ?? null;

  const rows = await db.getAllAsync<SourceRow>(
    `SELECT e.entry_id, en.entry_date, en.title, e.source_text AS snippet
     FROM events e
     JOIN entries en ON en.id = e.entry_id
     WHERE ${where.clause} AND e.amount IS NOT NULL
     ORDER BY e.event_date DESC
     LIMIT ${SOURCE_LIMIT}`,
    ...where.params,
  );

  if (total === null) {
    // Money was written down, just none of it going out. Saying "no amounts"
    // while the entries plainly contain some reads as the app being wrong.
    if (received !== null) {
      return {
        text: `Nothing spent on ${subject(query)}${when(query)}, but ${formatAmount(received)} came in.`,
        sources: toSources(rows),
        tier: 1,
      };
    }
    if (unclear !== null) {
      return {
        text: `${formatAmount(unclear)} written down for ${subject(query)}${when(query)}, but the entries do not say whether it went out or came in.`,
        sources: toSources(rows),
        tier: 1,
      };
    }
    return {
      text: `No amounts written down for ${subject(query)}${when(query)}.`,
      sources: toSources(rows),
      tier: 1,
    };
  }

  const across = entries === 1 ? '1 entry' : `${entries} entries`;
  const alsoIn = received !== null ? ` ${formatAmount(received)} came in.` : '';
  return {
    text: `${formatAmount(total)} on ${subject(query)}${when(query)}, across ${across}.${alsoIn}`,
    sources: toSources(rows),
    tier: 1,
  };
}

async function lastAnswer(query: StructuredQuery): Promise<Answer> {
  const db = await getDatabase();
  const where = eventWhere(query);

  const row = await db.getFirstAsync<SourceRow & { event_date: string; action: string }>(
    `SELECT e.entry_id, en.entry_date, en.title, e.source_text AS snippet,
            e.event_date, e.action
     FROM events e
     JOIN entries en ON en.id = e.entry_id
     WHERE ${where.clause}
     ORDER BY e.event_date DESC, e.id DESC
     LIMIT 1`,
    ...where.params,
  );

  if (!row) {
    return {
      text: `Nothing about ${subject(query)}${when(query)}.`,
      sources: [],
      tier: 1,
    };
  }

  return {
    text: `${formatDayMonth(row.event_date as LocalDate)} — ${row.action}.`,
    sources: toSources([row]),
    tier: 1,
  };
}

async function listAnswer(query: StructuredQuery): Promise<Answer> {
  const db = await getDatabase();
  const where = entryWhere(query);

  const rows = await db.getAllAsync<SourceRow>(
    `SELECT en.id AS entry_id, en.entry_date, en.title, en.summary AS snippet
     FROM entries en
     WHERE ${where.clause}
     ORDER BY en.entry_date DESC
     LIMIT ${SOURCE_LIMIT}`,
    ...where.params,
  );

  const count = await db.getFirstAsync<{ total: number }>(
    `SELECT COUNT(*) AS total FROM entries en WHERE ${where.clause}`,
    ...where.params,
  );
  const total = count?.total ?? 0;

  const noun = total === 1 ? 'entry' : 'entries';
  return {
    text:
      total === 0
        ? `Nothing about ${subject(query)}${when(query)}.`
        : `${total} ${noun} about ${subject(query)}${when(query)}.`,
    sources: toSources(rows),
    tier: 1,
  };
}

type TimeRow = SourceRow & {
  event_date: string;
  action: string;
  time_value: string | null;
  period: string | null;
  time_granularity: string;
};

/**
 * A time question is only answerable when a time was actually written down.
 * Null rather than "no time recorded": the words may still be in the entry
 * itself, and saying nothing here lets a tier that can read it try.
 */
async function timeAnswer(query: StructuredQuery): Promise<Answer | null> {
  const db = await getDatabase();
  const where = eventWhere(query);

  const row = await db.getFirstAsync<TimeRow>(
    `SELECT e.entry_id, en.entry_date, en.title, e.source_text AS snippet,
            e.event_date, e.action, e.time_value, e.period, e.time_granularity
     FROM events e
     JOIN entries en ON en.id = e.entry_id
     WHERE ${where.clause} AND e.time_granularity != 'none'
     ORDER BY e.event_date DESC, e.id DESC
     LIMIT 1`,
    ...where.params,
  );

  if (!row) return null;

  // A clock only when the writer wrote a clock. "Evening" stays evening.
  const time = formatEventTime({
    timeGranularity: row.time_granularity as 'exact' | 'period' | 'none',
    timeValue: row.time_value,
    period: row.period,
  });
  if (!time) return null;

  return {
    text: `${time}, on ${formatDayMonth(row.event_date as LocalDate)} — ${row.action}.`,
    sources: toSources([row]),
    tier: 1,
  };
}

/** Null means tier 1 declines, and the question escalates. */
export function answerFromSql(query: StructuredQuery): Promise<Answer | null> {
  switch (query.intent) {
    case 'count':
      return countAnswer(query);
    case 'sum':
      return sumAnswer(query);
    case 'last':
      return lastAnswer(query);
    case 'list':
      return listAnswer(query);
    case 'time':
      return timeAnswer(query);
  }
}
