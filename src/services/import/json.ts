import { File } from 'expo-file-system';

import { getDatabase } from '@/db/database';
import { insertImportedEntry, listEntryKeys } from '@/db/repositories/entries';
import { entryKey, parseImport, type ImportEvent } from '@/services/import/parse';

/**
 * Reads an export back in.
 *
 * Export has existed since Phase 2 and this has not, which made it a one-way
 * door: the phone is the only copy, there is no sync and the gateway stores
 * nothing, so a file full of entries was of no use to the app that wrote it.
 *
 * Additive, never destructive. Nothing already in the database is updated,
 * overwritten or removed - an entry the file also has is left exactly as it
 * is and counted as skipped. Importing the same file twice changes nothing
 * the second time.
 */

export type ImportOutcome = {
  imported: number;
  /** Already present, matched on the day plus the text. Left untouched. */
  duplicates: number;
  /** Rows in the file that could not be read at all. */
  unreadable: number;
  events: number;
};

export type ImportResult =
  | { picked: true; outcome: ImportOutcome }
  | { picked: false; reason: string };

export async function importEntriesFromJson(): Promise<ImportResult> {
  const picked = await File.pickFileAsync({ mimeTypes: ['application/json'] });
  if (picked.canceled) return { picked: false, reason: 'No file chosen.' };

  let payload: unknown;
  try {
    payload = JSON.parse(picked.result.textSync());
  } catch {
    return { picked: false, reason: 'That file is not valid JSON.' };
  }

  const plan = parseImport(payload);
  if (plan.error) return { picked: false, reason: plan.error };

  const existing = await listEntryKeys();
  const db = await getDatabase();

  const outcome: ImportOutcome = {
    imported: 0,
    duplicates: 0,
    unreadable: plan.skipped,
    events: 0,
  };

  // Maps the file's entry ids onto the ids this database issued, so an event
  // lands on the entry it was written about rather than on whichever entry
  // happens to hold that id here.
  const idMap = new Map<number, number>();

  for (const entry of plan.entries) {
    const key = entryKey(entry.entryDate, entry.rawText);
    if (existing.has(key)) {
      outcome.duplicates += 1;
      continue;
    }

    const id = await insertImportedEntry(entry);
    if (entry.sourceId !== null) idMap.set(entry.sourceId, id);
    // Guards against a file that lists the same entry twice.
    existing.add(key);
    outcome.imported += 1;
  }

  for (const event of plan.events) {
    const entryId = idMap.get(event.sourceEntryId);
    // No mapping means its entry was a duplicate and already has its own
    // events, or was unreadable. Either way there is nothing to attach to.
    if (entryId === undefined) continue;
    await insertImportedEvent(db, entryId, event);
    outcome.events += 1;
  }

  return { picked: true, outcome };
}

async function insertImportedEvent(
  db: Awaited<ReturnType<typeof getDatabase>>,
  entryId: number,
  event: ImportEvent,
): Promise<void> {
  await db.runAsync(
    `INSERT INTO events (entry_id, action, category, amount, amount_direction,
                         expense_category, currency, event_date, time_value,
                         time_granularity, period, source_text, is_user_verified,
                         created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    entryId,
    event.action,
    event.category,
    event.amount,
    event.amountDirection,
    event.expenseCategory,
    event.currency,
    event.eventDate,
    event.timeValue,
    event.timeGranularity,
    event.period,
    event.sourceText,
    event.isUserVerified ? 1 : 0,
    new Date().toISOString(),
  );
}

/** Plain enough to put in an alert. */
export function describeOutcome(outcome: ImportOutcome): string {
  const parts = [
    `${outcome.imported} ${outcome.imported === 1 ? 'entry' : 'entries'} added`,
  ];
  if (outcome.events > 0) parts.push(`${outcome.events} events restored`);
  if (outcome.duplicates > 0) {
    parts.push(`${outcome.duplicates} already here and left alone`);
  }
  if (outcome.unreadable > 0) parts.push(`${outcome.unreadable} unreadable and skipped`);
  return `${parts.join(', ')}.`;
}
