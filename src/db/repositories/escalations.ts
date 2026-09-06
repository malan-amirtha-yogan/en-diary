import { getDatabase } from '@/db/database';
import type { AnswerTier } from '@/types/answer';

export type EscalationRecord = {
  id: number;
  question: string;
  answeredBy: number;
  reason: string;
  createdAt: string;
};

/**
 * Written every time a tier declines. The raw question is the point: tier 1
 * grows by reading the questions it actually failed on, in the words they
 * were asked in, not by guessing at what a parser might want next.
 */
export async function appendEscalation(input: {
  question: string;
  answeredBy: AnswerTier | 0;
  reason: string;
}): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    `INSERT INTO escalations (question, answered_by, reason, created_at)
     VALUES (?, ?, ?, ?)`,
    input.question.trim(),
    input.answeredBy,
    input.reason,
    new Date().toISOString(),
  );
}

export type EscalationGroup = {
  /** The same question as it was last written. Grouping is case-insensitive,
   *  so this is one real phrasing rather than a synthesised label. */
  question: string;
  hits: number;
  lastAskedAt: string;
  lastReason: string;
  /** Which tier ended up answering it, or 0 when none could. */
  lastAnsweredBy: number;
};

/**
 * The roadmap for tier 1, ordered by how often the parser actually gave up.
 * A question asked once is noise; the same question asked eleven times is the
 * next parser rule to write.
 *
 * Grouped on `LOWER(TRIM(question))` and joined back to the newest row in the
 * group, so the list shows a phrasing the user really typed rather than the
 * normalised key it was grouped by.
 */
export async function listEscalationsByFrequency(limit = 50): Promise<EscalationGroup[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{
    question: string;
    hits: number;
    last_asked_at: string;
    reason: string;
    answered_by: number;
  }>(
    `SELECT latest.question, grouped.hits, grouped.last_asked_at,
            latest.reason, latest.answered_by
     FROM (
       SELECT LOWER(TRIM(question)) AS normalized,
              COUNT(*) AS hits,
              MAX(id) AS last_id,
              MAX(created_at) AS last_asked_at
       FROM escalations
       GROUP BY normalized
     ) grouped
     JOIN escalations latest ON latest.id = grouped.last_id
     ORDER BY grouped.hits DESC, grouped.last_asked_at DESC
     LIMIT ?`,
    limit,
  );
  return rows.map((row) => ({
    question: row.question,
    hits: row.hits,
    lastAskedAt: row.last_asked_at,
    lastReason: row.reason,
    lastAnsweredBy: row.answered_by,
  }));
}

/** How many questions are on record, before grouping. */
export async function countEscalations(): Promise<number> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ total: number }>(
    'SELECT COUNT(*) AS total FROM escalations',
  );
  return row?.total ?? 0;
}

/** Starts the roadmap over. Nothing the user wrote is touched. */
export async function clearEscalations(): Promise<number> {
  const db = await getDatabase();
  const result = await db.runAsync('DELETE FROM escalations');
  return result.changes;
}

export async function listEscalations(limit = 50): Promise<EscalationRecord[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{
    id: number;
    question: string;
    answered_by: number;
    reason: string;
    created_at: string;
  }>(
    `SELECT id, question, answered_by, reason, created_at
     FROM escalations
     ORDER BY created_at DESC, id DESC
     LIMIT ?`,
    limit,
  );
  return rows.map((row) => ({
    id: row.id,
    question: row.question,
    answeredBy: row.answered_by,
    reason: row.reason,
    createdAt: row.created_at,
  }));
}
