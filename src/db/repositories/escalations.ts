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
