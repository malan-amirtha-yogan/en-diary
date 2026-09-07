import type {
  AmountDirection,
  Category,
  EntityType,
  Period,
  TimeGranularity,
} from '@/constants/categories';
import { getDatabase } from '@/db/database';
import { resolveEntity } from '@/db/repositories/entities';
import type { LocalDate } from '@/lib/date';
import type { ExtractedEvent } from '@/types/extraction';
import type { ExpenseCategory } from '@/constants/expenses';

export type EventRecord = {
  id: number;
  entryId: number;
  entityId: number | null;
  entityName: string | null;
  action: string;
  category: Category;
  amount: number | null;
  /** Null when the entry did not make the direction clear. Never guessed. */
  amountDirection: AmountDirection | null;
  expenseCategory: ExpenseCategory | null;
  currency: string | null;
  eventDate: LocalDate;
  timeValue: string | null;
  timeGranularity: TimeGranularity;
  period: Period | null;
  sourceText: string;
  isUserVerified: boolean;
};

type EventRow = {
  id: number;
  entry_id: number;
  entity_id: number | null;
  entity_name: string | null;
  action: string;
  category: Category;
  amount: number | null;
  amount_direction: AmountDirection | null;
  expense_category: ExpenseCategory | null;
  currency: string | null;
  event_date: string;
  time_value: string | null;
  time_granularity: TimeGranularity;
  period: Period | null;
  source_text: string;
  is_user_verified: number;
};

function toEvent(row: EventRow): EventRecord {
  return {
    id: row.id,
    entryId: row.entry_id,
    entityId: row.entity_id,
    entityName: row.entity_name,
    action: row.action,
    category: row.category,
    amount: row.amount,
    amountDirection: row.amount_direction,
    expenseCategory: row.expense_category,
    currency: row.currency,
    eventDate: row.event_date,
    timeValue: row.time_value,
    timeGranularity: row.time_granularity,
    period: row.period,
    sourceText: row.source_text,
    isUserVerified: row.is_user_verified === 1,
  };
}

/**
 * An event as it goes into an export: the record, plus the entity's name AND
 * type so it can be resolved again on the way back in. Ids are not portable -
 * they belong to the database that issued them - so the name is what travels.
 */
export type ExportableEvent = EventRecord & { entityType: EntityType | null };

/**
 * Every event in the diary, for the export.
 *
 * Export used to write entries alone, which made it a lossy backup of the one
 * copy that exists: restoring from it brought back the writing and none of the
 * structure, so Insights, the money totals and every tier-1 answer came back
 * empty with the entries still marked `ready`.
 */
export async function listAllEvents(): Promise<ExportableEvent[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<EventRow & { entity_type: EntityType | null }>(
    `SELECT e.id, e.entry_id, e.entity_id, en.name AS entity_name, en.type AS entity_type,
            e.action, e.category, e.amount, e.amount_direction, e.expense_category,
            e.currency, e.event_date, e.time_value, e.time_granularity,
            e.period, e.source_text, e.is_user_verified
     FROM events e
     JOIN entries en2 ON en2.id = e.entry_id
     LEFT JOIN entities en ON en.id = e.entity_id
     WHERE en2.status != 'deleted'
     ORDER BY e.entry_id, e.id`,
  );
  return rows.map((row) => ({ ...toEvent(row), entityType: row.entity_type }));
}

export async function listEventsForEntry(entryId: number): Promise<EventRecord[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<EventRow>(
    `SELECT e.id, e.entry_id, e.entity_id, en.name AS entity_name, e.action, e.category,
            e.amount, e.amount_direction, e.expense_category, e.currency, e.event_date,
            e.time_value, e.time_granularity,
            e.period, e.source_text, e.is_user_verified
     FROM events e
     LEFT JOIN entities en ON en.id = e.entity_id
     WHERE e.entry_id = ?
     ORDER BY e.id`,
    entryId,
  );
  return rows.map(toEvent);
}

/**
 * Replaces an entry's extracted events. Rows the user has edited are kept:
 * `is_user_verified = 1` means a person corrected the machine, and
 * reprocessing must not undo that.
 */
export async function replaceEventsForEntry(
  entryId: number,
  events: ExtractedEvent[],
): Promise<void> {
  const db = await getDatabase();
  const now = new Date().toISOString();

  // Entity resolution happens before the transaction: each resolve is itself
  // a read plus a write, and nesting those inside would hold the write lock
  // across the whole batch.
  //
  // One at a time, not Promise.all. Resolving is look-up-then-insert across
  // two awaits, so running them together let two events naming the same new
  // entity both miss the look-up and both insert it. Serially, the second one
  // finds what the first created - which is the whole point of resolution.
  const resolved: { event: ExtractedEvent; entityId: number | null }[] = [];
  for (const event of events) {
    resolved.push({
      event,
      entityId: event.entityName
        ? await resolveEntity(event.entityName, event.entityType ?? 'object', now)
        : null,
    });
  }

  await db.withTransactionAsync(async () => {
    await db.runAsync(
      'DELETE FROM events WHERE entry_id = ? AND is_user_verified = 0',
      entryId,
    );

    for (const { event, entityId } of resolved) {
      await db.runAsync(
        `INSERT INTO events (entry_id, entity_id, action, category, amount, amount_direction,
                             expense_category, currency, event_date, time_value,
                             time_granularity, period, source_text, confidence, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        entryId,
        entityId,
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
        event.confidence,
        now,
      );
    }
  });
}

export type EventPatch = {
  action?: string;
  category?: Category;
  amount?: number | null;
  amountDirection?: AmountDirection | null;
  expenseCategory?: ExpenseCategory | null;
  timeGranularity?: TimeGranularity;
  timeValue?: string | null;
  period?: Period | null;
  entityName?: string | null;
  entityType?: EntityType;
};

/**
 * A hand edit always sets `is_user_verified = 1`, which is what protects the
 * row from being replaced the next time the entry is processed.
 */
export async function updateEvent(id: number, patch: EventPatch): Promise<void> {
  const db = await getDatabase();
  const sets: string[] = [];
  const values: (string | number | null)[] = [];

  const push = (column: string, value: string | number | null) => {
    sets.push(`${column} = ?`);
    values.push(value);
  };

  if (patch.action !== undefined) push('action', patch.action);
  if (patch.category !== undefined) push('category', patch.category);
  if (patch.amount !== undefined) {
    push('amount', patch.amount);
    // Every amount in this app is rupees, and Insights counts nothing without
    // a currency. A row edited into having an amount but left with a null
    // currency is invisible in the money totals for a reason no one can see.
    push('currency', patch.amount === null ? null : 'INR');
  }
  if (patch.amountDirection !== undefined) push('amount_direction', patch.amountDirection);
  if (patch.expenseCategory !== undefined) push('expense_category', patch.expenseCategory);
  if (patch.timeGranularity !== undefined) push('time_granularity', patch.timeGranularity);
  if (patch.timeValue !== undefined) push('time_value', patch.timeValue);
  if (patch.period !== undefined) push('period', patch.period);

  if (patch.entityName !== undefined) {
    const entityId = patch.entityName
      ? await resolveEntity(patch.entityName, patch.entityType ?? 'object', new Date().toISOString())
      : null;
    push('entity_id', entityId);
  }

  push('is_user_verified', 1);
  values.push(id);

  await db.runAsync(`UPDATE events SET ${sets.join(', ')} WHERE id = ?`, ...values);
}
