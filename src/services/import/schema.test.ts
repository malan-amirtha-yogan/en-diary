import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

import { parseImport } from '@/services/import/parse';

/**
 * The import path, run against the real schema.
 *
 * Every other test here checks what the parser returns. This one checks that
 * what it returns can actually be WRITTEN, because that is where the bug was:
 * `events` carries CHECK constraints on category, time_granularity and
 * period, and the parser used to pass the file's own strings through to them.
 * One odd value - a capitalised category in a hand-edited file, a granularity
 * of "roughly" - raised a constraint error inside the insert loop, after
 * earlier entries had already been written, leaving a half-restored diary and
 * an error naming no row.
 *
 * A parser assertion cannot catch that on its own: it needs the constraints.
 * So the migrations are replayed into an in-memory database and the parsed
 * rows are inserted for real. If the two ever drift apart again, this fails.
 */
const MIGRATIONS = join(__dirname, '../../db/migrations');

function migratedDatabase(): DatabaseSync {
  const db = new DatabaseSync(':memory:');
  db.exec('PRAGMA foreign_keys = ON;');
  for (const file of readdirSync(MIGRATIONS).filter((name) => name.endsWith('.sql')).sort()) {
    db.exec(readFileSync(join(MIGRATIONS, file), 'utf8'));
  }
  return db;
}

/** Deliberately hostile: every field wrong in a different way. */
const hostile = {
  app: 'En Diary',
  entries: [
    {
      id: 1,
      entry_date: '2026-09-06',
      raw_text: 'A day with everything wrong in the file.',
      status: 'weird',
      processing_status: 'odd',
    },
    { id: 2, entry_date: '2026-08-14', raw_text: 'Backdated.' },
  ],
  events: [
    // A category outside the CHECK, in the wrong case.
    { entry_id: 1, action: 'a', source_text: 's', category: 'Groceries' },
    // A granularity outside the CHECK.
    { entry_id: 1, action: 'b', source_text: 's', time_granularity: 'roughly' },
    // A period outside the CHECK.
    { entry_id: 1, action: 'c', source_text: 's', time_granularity: 'period', period: 'teatime' },
    // A granularity with nothing behind it.
    { entry_id: 1, action: 'd', source_text: 's', time_granularity: 'exact', time_value: null },
    // A date that is not a date, which no BETWEEN range can find.
    { entry_id: 1, action: 'e', source_text: 's', event_date: '12th' },
    { entry_id: 1, action: 'f', source_text: 's', event_date: '' },
    // An amount with no currency, which every money query filters out.
    { entry_id: 2, action: 'g', source_text: 's', amount: 450, currency: null },
    // A negative amount, which would be summed at face value.
    { entry_id: 2, action: 'h', source_text: 's', amount: -99 },
    // A direction and a purpose the app has never heard of.
    {
      entry_id: 2,
      action: 'i',
      source_text: 's',
      amount: 60,
      amount_direction: 'refunded',
      expense_category: 'nonsense',
    },
    // An entity type outside the CHECK.
    { entry_id: 2, action: 'j', source_text: 's', entity_name: 'Amma', entity_type: 'deity' },
  ],
};

describe('a parsed import can be written to the real schema', () => {
  const plan = parseImport(hostile);

  it('read the file without giving up on it', () => {
    expect(plan.error).toBeNull();
    expect(plan.entries).toHaveLength(2);
    expect(plan.events).toHaveLength(10);
  });

  it('inserts every row without tripping a constraint', () => {
    const db = migratedDatabase();
    const now = '2026-09-07T10:00:00.000Z';

    const entryIds = new Map<number, number>();
    const insertEntry = db.prepare(
      `INSERT INTO entries (entry_date, raw_text, cleaned_text, title, summary,
                            status, processing_status, suggested_titles, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`,
    );
    for (const entry of plan.entries) {
      const row = insertEntry.get(
        entry.entryDate,
        entry.rawText,
        entry.cleanedText,
        entry.title,
        entry.summary,
        entry.status,
        entry.processingStatus,
        entry.suggestedTitles.length > 0 ? JSON.stringify(entry.suggestedTitles) : null,
        entry.createdAt,
        entry.updatedAt,
      ) as { id: number };
      if (entry.sourceId !== null) entryIds.set(entry.sourceId, row.id);
    }

    // The same statement `insertImportedEvent` runs, entity resolution aside.
    const insertEvent = db.prepare(
      `INSERT INTO events (entry_id, entity_id, action, category, amount, amount_direction,
                           expense_category, currency, event_date, time_value,
                           time_granularity, period, source_text, is_user_verified, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    );

    for (const event of plan.events) {
      const entryId = entryIds.get(event.sourceEntryId);
      expect(entryId).toBeDefined();
      // The assertion is that this does not throw. Before the parser narrowed
      // these fields, rows a, b, c and d each raised a CHECK failure here.
      expect(() =>
        insertEvent.run(
          entryId as number,
          null,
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
          now,
        ),
      ).not.toThrow();
    }

    const written = db.prepare('SELECT COUNT(*) AS n FROM events').get() as { n: number };
    expect(written.n).toBe(plan.events.length);

    db.close();
  });

  it('leaves nothing on a day no range can find', () => {
    // '' satisfies NOT NULL and matches no BETWEEN, so an event carrying it is
    // counted as restored and is visible nowhere. Migration 008 exists because
    // of exactly that value; an import must not put it back.
    const db = migratedDatabase();
    db.exec(
      `INSERT INTO entries (id, entry_date, raw_text, created_at, updated_at)
       VALUES (1, '2026-09-06', 'x', 'c', 'u'), (2, '2026-08-14', 'y', 'c', 'u')`,
    );
    const insert = db.prepare(
      `INSERT INTO events (entry_id, action, category, event_date, time_granularity,
                           source_text, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
    );
    for (const event of plan.events) {
      insert.run(
        event.sourceEntryId,
        event.action,
        event.category,
        event.eventDate,
        event.timeGranularity,
        event.sourceText,
        'now',
      );
    }

    const unreachable = db
      .prepare(
        `SELECT COUNT(*) AS n FROM events
         WHERE event_date NOT GLOB '[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9]'`,
      )
      .get() as { n: number };
    expect(unreachable.n).toBe(0);

    // And every one of them falls inside a range that covers both entries.
    const inRange = db
      .prepare(`SELECT COUNT(*) AS n FROM events WHERE event_date BETWEEN ? AND ?`)
      .get('2026-08-01', '2026-09-30') as { n: number };
    expect(inRange.n).toBe(plan.events.length);

    db.close();
  });

  it('gives every amount the currency the money queries filter on', () => {
    // Day detail counts a null currency and Insights does not, so a row with
    // an amount and no currency made two screens disagree about one rupee.
    const withAmount = plan.events.filter((event) => event.amount !== null);
    expect(withAmount.length).toBeGreaterThan(0);
    for (const event of withAmount) {
      expect(event.currency).toBe('INR');
    }
    for (const event of plan.events.filter((e) => e.amount === null)) {
      expect(event.currency).toBeNull();
    }
  });
});
