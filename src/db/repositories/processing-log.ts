import { getDatabase } from '@/db/database';

export type ProcessingLogRecord = {
  id: number;
  entryId: number;
  entryDate: string;
  attempt: number;
  message: string;
  retryable: boolean;
  createdAt: string;
};

type ProcessingLogRow = {
  id: number;
  entry_id: number;
  entry_date: string;
  attempt: number;
  message: string;
  retryable: number;
  created_at: string;
};

export async function appendProcessingLog(input: {
  entryId: number;
  attempt: number;
  message: string;
  retryable: boolean;
}): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    `INSERT INTO processing_log (entry_id, attempt, message, retryable, created_at)
     VALUES (?, ?, ?, ?, ?)`,
    input.entryId,
    input.attempt,
    input.message,
    input.retryable ? 1 : 0,
    new Date().toISOString(),
  );
}

/** Newest first: the last thing that happened is the thing being asked about. */
export async function listProcessingLog(limit = 50): Promise<ProcessingLogRecord[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<ProcessingLogRow>(
    `SELECT l.id, l.entry_id, e.entry_date, l.attempt, l.message, l.retryable, l.created_at
     FROM processing_log l
     JOIN entries e ON e.id = l.entry_id
     ORDER BY l.created_at DESC, l.id DESC
     LIMIT ?`,
    limit,
  );
  return rows.map((row) => ({
    id: row.id,
    entryId: row.entry_id,
    entryDate: row.entry_date,
    attempt: row.attempt,
    message: row.message,
    retryable: row.retryable === 1,
    createdAt: row.created_at,
  }));
}

export async function clearProcessingLog(): Promise<number> {
  const db = await getDatabase();
  const result = await db.runAsync('DELETE FROM processing_log');
  return result.changes;
}
