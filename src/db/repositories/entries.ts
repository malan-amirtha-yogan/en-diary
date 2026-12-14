import { getDatabase } from '@/db/database';
import type { LocalDate } from '@/lib/date';
import type { ProcessingStatus } from '@/constants/categories';
import type { Entry } from '@/types/entry';
import { narrowStatus } from '@/db/repositories/row-mappers';

type EntryRow = {
  id: number;
  entry_date: string;
  raw_text: string;
  cleaned_text: string | null;
  title: string | null;
  summary: string | null;
  status: string;
  processing_status: string;
  processing_attempts: number;
  processing_error: string | null;
  suggested_titles: string | null;
  created_at: string;
  updated_at: string;
};

const SELECT_COLUMNS = `
  id, entry_date, raw_text, cleaned_text, title, summary,
  status, processing_status, processing_attempts, processing_error,
  suggested_titles, created_at, updated_at
`;

function toEntry(row: EntryRow): Entry {
  return {
    id: row.id,
    entryDate: row.entry_date,
    rawText: row.raw_text,
    cleanedText: row.cleaned_text,
    title: row.title,
    summary: row.summary,
    status: narrowStatus(row.status, 'entry'),
    processingStatus: narrowStatus(row.processing_status, 'processing'),
    processingAttempts: row.processing_attempts,
    processingError: row.processing_error,
    suggestedTitles: row.suggested_titles ? (JSON.parse(row.suggested_titles) as string[]) : [],
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function createEntry(input: {
  entryDate: LocalDate;
  rawText: string;
}): Promise<Entry> {
  const db = await getDatabase();
  const now = new Date().toISOString();
  const result = await db.runAsync(
    `INSERT INTO entries (entry_date, raw_text, created_at, updated_at)
     VALUES (?, ?, ?, ?)`,
    input.entryDate,
    input.rawText,
    now,
    now,
  );

  const created = await getEntryById(result.lastInsertRowId);
  if (!created) {
    throw new Error('Entry was inserted but could not be read back.');
  }
  return created;
}

/**
 * Moves an entry to another day.
 *
 * The entry's own date is the easy half. The events are the reason this is a
 * repository function rather than one UPDATE: an event with no date of its
 * own is stamped with the entry's date by the gateway, so those events must
 * follow the entry or the calendar shows the writing on one day and what
 * happened on another.
 *
 * Only the events that match the old date move. An event dated differently
 * was dated that way because the writer said so - "last Sunday", "on the
 * 14th" - and dragging it along would overwrite something they wrote.
 */
export async function updateEntryDate(id: number, entryDate: LocalDate): Promise<void> {
  const db = await getDatabase();
  const current = await db.getFirstAsync<{ entry_date: string }>(
    'SELECT entry_date FROM entries WHERE id = ?',
    id,
  );
  if (!current || current.entry_date === entryDate) return;

  const now = new Date().toISOString();
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      'UPDATE entries SET entry_date = ?, updated_at = ? WHERE id = ?',
      entryDate,
      now,
      id,
    );
    await db.runAsync(
      'UPDATE events SET event_date = ? WHERE entry_id = ? AND event_date = ?',
      entryDate,
      id,
      current.entry_date,
    );
  });
}

export async function updateEntryText(id: number, rawText: string): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    `UPDATE entries SET raw_text = ?, updated_at = ? WHERE id = ?`,
    rawText,
    new Date().toISOString(),
    id,
  );
}

/**
 * Newest first. `created_at` breaks the tie because multiple entries per day
 * are allowed, and `entry_date` alone would leave their order undefined.
 */
export async function listEntries(limit?: number): Promise<Entry[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<EntryRow>(
    `SELECT ${SELECT_COLUMNS} FROM entries
     WHERE status != 'deleted'
     ORDER BY entry_date DESC, created_at DESC
     ${limit === undefined ? '' : 'LIMIT ?'}`,
    ...(limit === undefined ? [] : [limit]),
  );
  return rows.map(toEntry);
}

export async function getEntryById(id: number): Promise<Entry | null> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<EntryRow>(
    `SELECT ${SELECT_COLUMNS} FROM entries WHERE id = ?`,
    id,
  );
  return row ? toEntry(row) : null;
}

/** Plural: the schema has no unique constraint on `entry_date` by design. */
export async function getEntriesByDate(entryDate: LocalDate): Promise<Entry[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<EntryRow>(
    `SELECT ${SELECT_COLUMNS} FROM entries
     WHERE entry_date = ? AND status != 'deleted'
     ORDER BY created_at DESC`,
    entryDate,
  );
  return rows.map(toEntry);
}

/**
 * Soft delete: the row survives so the action stays undoable. Because no row
 * is removed, `ON DELETE CASCADE` never fires, so this clears the entry's
 * children by hand. Leaving them behind would orphan events that retrieval
 * would still answer from.
 */
export async function deleteEntry(id: number): Promise<void> {
  const db = await getDatabase();
  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM events WHERE entry_id = ?', id);
    await db.runAsync('DELETE FROM embeddings WHERE entry_id = ?', id);
    await db.runAsync('DELETE FROM entry_tags WHERE entry_id = ?', id);
    await db.runAsync('DELETE FROM processing_log WHERE entry_id = ?', id);
    await db.runAsync(
      `UPDATE entries SET status = 'deleted', updated_at = ? WHERE id = ?`,
      new Date().toISOString(),
      id,
    );
  });
}

/**
 * The trash. Every other list filters `status != 'deleted'`, so this is the
 * only way back to a deleted entry by browsing rather than by id.
 * `updated_at` is when it was deleted, so newest-deleted comes first.
 */
export async function listDeletedEntries(): Promise<Entry[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<EntryRow>(
    `SELECT ${SELECT_COLUMNS} FROM entries
     WHERE status = 'deleted'
     ORDER BY updated_at DESC`,
  );
  return rows.map(toEntry);
}

/**
 * Undo of `deleteEntry`. Only what the user wrote comes back: the events,
 * tags and embedding were removed rather than soft deleted, so leaving
 * `processing_status` at `ready` would claim a structure that no longer
 * exists. It goes back to `idle` and a Summarize rebuilds it. The title and
 * summary live on this row, survived the delete, and are kept.
 *
 * Returns whether a row actually moved. The guard on `status = 'deleted'`
 * means a stale id updates nothing, and the caller was reporting success
 * either way - so Trash showed the entry as restored when it had not been.
 */
export async function restoreEntry(id: number): Promise<boolean> {
  const db = await getDatabase();
  const result = await db.runAsync(
    `UPDATE entries
     SET status = 'saved',
         processing_status = 'idle',
         processing_attempts = 0,
         processing_error = NULL,
         updated_at = ?
     WHERE id = ? AND status = 'deleted'`,
    new Date().toISOString(),
    id,
  );
  return result.changes > 0;
}

/**
 * Permanent, and the only place in the app that removes an entry's text.
 * Guarded on `status = 'deleted'` so a live entry can never be dropped by a
 * stale id. `ON DELETE CASCADE` and the FTS triggers clear the rest.
 */
export async function purgeEntry(id: number): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(`DELETE FROM entries WHERE id = ? AND status = 'deleted'`, id);
}

/** Empties the trash. Returns how many entries were destroyed. */
export async function purgeDeletedEntries(): Promise<number> {
  const db = await getDatabase();
  const result = await db.runAsync(`DELETE FROM entries WHERE status = 'deleted'`);
  return result.changes;
}

/**
 * Every entry's identity as the importer sees it: the day plus the text. Two
 * databases share no ids - the file's ids belong to the database it came from
 * - so this is what says "I already have this one".
 *
 * Split by whether the entry is in the trash. Both still count as present, so
 * neither is imported again - re-adding an entry the user deliberately deleted
 * would be the import undoing a decision. But they are not the same thing to
 * say: one is "already here", and the other is "here, in the trash", which is
 * the difference between an import that did nothing and an import that did
 * nothing YOU CAN SEE. Reported as one number, the recovery case read as
 * everything being fine while the screen stayed empty.
 */
export async function listEntryKeys(): Promise<{ live: Set<string>; deleted: Set<string> }> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{ entry_date: string; raw_text: string; status: string }>(
    'SELECT entry_date, raw_text, status FROM entries',
  );
  const live = new Set<string>();
  const deleted = new Set<string>();
  for (const row of rows) {
    const key = `${row.entry_date} ${row.raw_text.trim()}`;
    (row.status === 'deleted' ? deleted : live).add(key);
  }
  return { live, deleted };
}

/**
 * Writes an entry that came from a file, and returns the id it was given.
 *
 * Its old id is deliberately not reused. Ids belong to the database that
 * issued them, and forcing one in would either collide with a live entry or
 * silently overwrite it - which is the opposite of what someone restoring a
 * backup wants. Events are reattached through the returned id instead.
 */
export async function insertImportedEntry(input: {
  entryDate: LocalDate;
  rawText: string;
  cleanedText: string | null;
  title: string | null;
  summary: string | null;
  status: string;
  processingStatus: string;
  suggestedTitles: string[];
  createdAt: string;
  updatedAt: string;
}): Promise<number> {
  const db = await getDatabase();
  const result = await db.runAsync(
    `INSERT INTO entries (entry_date, raw_text, cleaned_text, title, summary,
                          status, processing_status, suggested_titles,
                          created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    input.entryDate,
    input.rawText,
    input.cleanedText,
    input.title,
    input.summary,
    input.status,
    input.processingStatus,
    input.suggestedTitles.length > 0 ? JSON.stringify(input.suggestedTitles) : null,
    input.createdAt,
    input.updatedAt,
  );
  return result.lastInsertRowId;
}

/** Inclusive on both ends. Drives the calendar grid and its agenda list. */
export async function listEntriesInRange(
  startDate: LocalDate,
  endDate: LocalDate,
): Promise<Entry[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<EntryRow>(
    `SELECT ${SELECT_COLUMNS} FROM entries
     WHERE entry_date BETWEEN ? AND ? AND status != 'deleted'
     ORDER BY entry_date DESC, created_at DESC`,
    startDate,
    endDate,
  );
  return rows.map(toEntry);
}

/**
 * The oldest day the diary has anything on, or null when it has nothing.
 *
 * "The whole diary" was a range starting at a hard-coded constant, which is
 * only the earliest date that exists until it isn't: the editor can date an
 * entry into any past month and an import carries whatever days the file
 * holds. Asked of the table, this cannot drift.
 */
export async function earliestEntryDate(): Promise<LocalDate | null> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ earliest: string | null }>(
    `SELECT MIN(entry_date) AS earliest FROM entries WHERE status != 'deleted'`,
  );
  return row?.earliest ?? null;
}

/** Every distinct day that still has an entry, newest first. Feeds the streak. */
export async function listEntryDates(): Promise<LocalDate[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{ entry_date: string }>(
    `SELECT DISTINCT entry_date FROM entries
     WHERE status != 'deleted'
     ORDER BY entry_date DESC`,
  );
  return rows.map((row) => row.entry_date);
}

export async function setProcessingStatus(
  id: number,
  status: ProcessingStatus,
  error: string | null = null,
): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    `UPDATE entries SET processing_status = ?, processing_error = ?, updated_at = ?
     WHERE id = ?`,
    status,
    error,
    new Date().toISOString(),
    id,
  );
}

export async function resetProcessingAttempts(id: number): Promise<void> {
  const db = await getDatabase();
  await db.runAsync('UPDATE entries SET processing_attempts = 0 WHERE id = ?', id);
}

export async function incrementProcessingAttempts(id: number): Promise<number> {
  const db = await getDatabase();
  await db.runAsync(
    'UPDATE entries SET processing_attempts = processing_attempts + 1 WHERE id = ?',
    id,
  );
  const row = await db.getFirstAsync<{ processing_attempts: number }>(
    'SELECT processing_attempts FROM entries WHERE id = ?',
    id,
  );
  return row?.processing_attempts ?? 0;
}

/**
 * Everything that has never produced a summary, oldest first.
 *
 * `ready` is the only status that means the work is done; `idle` is an entry
 * that was written and never summarized, and `failed` is one whose single
 * attempt did not land. Both are things Sync exists to catch up, and until
 * they do they are invisible to Insights, to semantic search and to any
 * question that leans on events - so a diary can look empty of patterns
 * while being full of writing.
 */
export async function listUnsummarizedEntries(): Promise<Entry[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<EntryRow>(
    `SELECT ${SELECT_COLUMNS} FROM entries
     WHERE status != 'deleted' AND processing_status IN ('idle', 'failed')
     ORDER BY created_at ASC`,
  );
  return rows.map(toEntry);
}

/** How many entries Sync would have work to do on. */
export async function countUnsummarizedEntries(): Promise<number> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ total: number }>(
    `SELECT COUNT(*) AS total FROM entries
     WHERE status != 'deleted' AND processing_status IN ('idle', 'failed')`,
  );
  return row?.total ?? 0;
}

/** Oldest first: the queue is serial and should drain in the order asked. */
export async function listQueuedEntries(): Promise<Entry[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<EntryRow>(
    `SELECT ${SELECT_COLUMNS} FROM entries
     WHERE status != 'deleted' AND processing_status IN ('queued', 'waiting_connection')
     ORDER BY created_at ASC`,
  );
  return rows.map(toEntry);
}

/**
 * Called on foreground. Nothing runs in the background, so an entry left
 * mid-flight when the app was killed is stranded - and it is not re-sent.
 * The model is called when the user asks for it and at no other moment, so
 * a stranded entry is closed out here and waits for another Summarize.
 */
export async function failAbandonedEntries(): Promise<number> {
  const db = await getDatabase();
  const result = await db.runAsync(
    `UPDATE entries
     SET processing_status = 'failed',
         processing_error = 'The app closed before this was summarized.',
         updated_at = ?
     WHERE processing_status IN ('queued', 'summarizing', 'waiting_connection')`,
    new Date().toISOString(),
  );
  return result.changes;
}

/**
 * Writes what the model produced. The first suggested title is applied
 * immediately when the entry has none, so the user is never blocked waiting
 * to choose one; the rest are kept for the review screen.
 */
export async function applyExtraction(
  id: number,
  result: {
    titles: string[];
    summary: string;
    cleanedText: string;
    model: string;
    promptVersion: string;
  },
): Promise<void> {
  const db = await getDatabase();
  const now = new Date().toISOString();
  await db.runAsync(
    `UPDATE entries
     SET title = COALESCE(title, ?),
         summary = ?,
         cleaned_text = ?,
         suggested_titles = ?,
         extraction_model = ?,
         prompt_version = ?,
         processed_at = ?,
         processing_status = 'ready',
         processing_error = NULL,
         updated_at = ?
     WHERE id = ?`,
    result.titles[0] ?? null,
    result.summary,
    result.cleanedText,
    JSON.stringify(result.titles),
    result.model,
    result.promptVersion,
    now,
    now,
    id,
  );
}

export async function setEntryTitle(id: number, title: string): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    'UPDATE entries SET title = ?, updated_at = ? WHERE id = ?',
    title.trim(),
    new Date().toISOString(),
    id,
  );
}

/**
 * Everything the queue still owns, including the entries it gave up on - a
 * failed entry is what the user is actually looking at when they say the
 * queue is stuck.
 */
export async function listProcessingEntries(): Promise<Entry[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<EntryRow>(
    `SELECT ${SELECT_COLUMNS} FROM entries
     WHERE status != 'deleted'
       AND processing_status IN ('queued', 'summarizing', 'waiting_connection', 'failed')
     ORDER BY created_at ASC`,
  );
  return rows.map(toEntry);
}

/**
 * Takes every entry out of the queue and back to idle. Attempts and the last
 * error go with it, so a later Summarize starts clean rather than inheriting
 * a count that would fail it immediately.
 */
export async function clearProcessingQueue(): Promise<number> {
  const db = await getDatabase();
  const result = await db.runAsync(
    `UPDATE entries
     SET processing_status = 'idle', processing_attempts = 0, processing_error = NULL,
         updated_at = ?
     WHERE processing_status IN ('queued', 'summarizing', 'waiting_connection', 'failed')`,
    new Date().toISOString(),
  );
  return result.changes;
}
