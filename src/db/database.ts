import * as SQLite from 'expo-sqlite';

import { MIGRATIONS } from '@/db/migrations/generated';

const DATABASE_NAME = 'en-diary.db';

let connection: Promise<SQLite.SQLiteDatabase> | null = null;

/**
 * Opens the database once and reuses the handle. Both pragmas are per
 * connection, not per database file — foreign keys are OFF by default in
 * SQLite, which would silently turn every REFERENCES clause into a comment.
 */
export function getDatabase(): Promise<SQLite.SQLiteDatabase> {
  if (!connection) {
    // A failed open must not be cached. Holding on to the rejected promise
    // meant one bad migration poisoned every later call with the same opaque
    // error, and nothing short of killing the app could retry it.
    connection = open().catch((error: unknown) => {
      connection = null;
      throw error;
    });
  }
  return connection;
}

async function open(): Promise<SQLite.SQLiteDatabase> {
  const db = await SQLite.openDatabaseAsync(DATABASE_NAME);
  await db.execAsync('PRAGMA journal_mode = WAL;');
  await db.execAsync('PRAGMA foreign_keys = ON;');
  await migrate(db);
  return db;
}

/**
 * Each migration stamps its own `PRAGMA user_version` as its last statement,
 * so the file that defines a schema version also owns the number. This only
 * reads it to decide where to resume.
 */
async function migrate(db: SQLite.SQLiteDatabase): Promise<void> {
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  const applied = row?.user_version ?? 0;

  // Loud on purpose. A schema that is behind the code fails later as a bare
  // "no such column", pointing at the query rather than at the migration that
  // never ran, and the version numbers are the only thing that tells the two
  // apart. One line per launch is worth it.
  console.log(`[db] schema at version ${applied}, code expects ${MIGRATIONS.length}`);

  await repairMissingColumns(db, applied);

  if (applied >= MIGRATIONS.length) {
    // The stamp says migrated, so anything missing now is a database whose
    // version ran ahead of its schema - a migration that stamped its version
    // and then had its own changes rolled back. Trusting the number here is
    // what turns that into an unexplained crash on the first query.
    await verifySchema(db, applied);
    return;
  }

  // SQLite cannot alter a CHECK, so a migration that changes one has to
  // rebuild the table: create, copy, drop, rename. Foreign keys must be off
  // for that, and the pragma is a no-op inside a transaction, so it is
  // toggled out here. This is SQLite's documented procedure.
  await db.execAsync('PRAGMA foreign_keys = OFF;');
  try {
    for (let index = applied; index < MIGRATIONS.length; index += 1) {
      try {
        await db.withTransactionAsync(async () => {
          await db.execAsync(MIGRATIONS[index]);
        });
      } catch (error) {
        const reason = error instanceof Error ? error.message : String(error);

        // A column this migration adds is already there. The migration's
        // purpose is satisfied, so treating it as fatal strands the database
        // forever: it cannot go back and un-add the column, and it will fail
        // on this same statement at every launch. This is not hypothetical -
        // an over-eager entry in REPAIRABLE_COLUMNS created exactly this
        // state, and the only way out of it is here.
        //
        // Narrow on purpose. Only "duplicate column name" is survivable; any
        // other failure means the schema is not what this migration expected
        // and carrying on would build on a guess.
        if (/duplicate column name/i.test(reason)) {
          console.warn(
            `[db] migration ${index + 1} adds a column that already exists; stamping and continuing`,
          );
          await db.execAsync(`PRAGMA user_version = ${index + 1};`);
          continue;
        }

        // SQLite's message alone ("no such column", "syntax error") does not
        // say which migration produced it, and the number is the only thing
        // that makes it findable.
        throw new Error(
          `Migration ${index + 1} of ${MIGRATIONS.length} failed, database left at version ${applied}: ${reason}`,
        );
      }
    }

    const violations = await db.getAllAsync('PRAGMA foreign_key_check');
    if (violations.length > 0) {
      throw new Error(`Migration left ${violations.length} foreign key violations.`);
    }
  } finally {
    await db.execAsync('PRAGMA foreign_keys = ON;');
  }

  const after = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
  console.log(`[db] migrated ${applied} -> ${after?.user_version ?? 0}`);
  await verifySchema(db, after?.user_version ?? 0);
}

/**
 * Columns that must exist, added straight in if they do not.
 *
 * SQL has no ADD COLUMN IF NOT EXISTS, so a migration that adds one can only
 * be run when the version stamp says it has not been. That is fine right up
 * until the stamp is wrong - and on a real device it was: migration 006's
 * `PRAGMA user_version = 6` committed while its `ALTER TABLE` did not, and
 * the database sat at version 6 with no such column, every launch failing the
 * next migration against it. No migration could fix that, because as far as
 * the stamp was concerned 006 had already run.
 *
 * This checks the table rather than the number. It is idempotent, it runs
 * before the migration loop, and on a healthy database it does nothing.
 */
const REPAIRABLE_COLUMNS: {
  table: string;
  column: string;
  definition: string;
  /**
   * The version whose migration adds this column. Repairing is only ever
   * correct once that migration is supposed to have run: before then the
   * column is legitimately absent, and adding it early makes the migration
   * that adds it fail with "duplicate column name" - which is exactly what
   * happened when expense_category was listed here without this guard. It
   * broke every screen at once, because a database that cannot finish opening
   * has no working queries at all.
   */
  sinceVersion: number;
}[] = [
  // Plain TEXT, no CHECK: the CHECK is what did not survive on that device,
  // and the values are enforced in code on every path that writes them.
  { table: 'events', column: 'amount_direction', definition: 'TEXT', sinceVersion: 6 },
  { table: 'events', column: 'expense_category', definition: 'TEXT', sinceVersion: 10 },
];

async function repairMissingColumns(db: SQLite.SQLiteDatabase, applied: number): Promise<void> {
  for (const { table, column, definition, sinceVersion } of REPAIRABLE_COLUMNS) {
    // Not yet this column's turn. Its own migration will add it in a moment.
    if (applied < sinceVersion) continue;

    const tables = await db.getAllAsync<{ name: string }>(
      `SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?`,
      table,
    );
    // Nothing to repair before the table that would hold it exists. A fresh
    // install has no tables at all and gets the column from the migration.
    if (tables.length === 0) continue;

    const columns = await db.getAllAsync<{ name: string }>(`PRAGMA table_info(${table})`);
    if (columns.some((existing) => existing.name === column)) continue;

    // One statement, its own call. Nothing in the batch can depend on a
    // schema this same batch is changing.
    console.warn(`[db] ${table}.${column} is missing; adding it`);
    await db.execAsync(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition};`);
  }
}

/**
 * Columns the code cannot run without, checked against what the file really
 * has. `PRAGMA user_version` is a number a migration writes about itself, so
 * it can say 6 while the schema is at 5; only the table tells the truth.
 */
const REQUIRED_COLUMNS: Record<string, readonly string[]> = {
  events: ['amount', 'amount_direction', 'expense_category', 'category', 'entry_id'],
  entries: ['status', 'processing_status', 'suggested_titles'],
};

async function verifySchema(db: SQLite.SQLiteDatabase, version: number): Promise<void> {
  for (const [table, required] of Object.entries(REQUIRED_COLUMNS)) {
    const columns = await db.getAllAsync<{ name: string }>(`PRAGMA table_info(${table})`);
    const present = new Set(columns.map((column) => column.name));
    const missing = required.filter((column) => !present.has(column));
    if (missing.length > 0) {
      // Deliberately does NOT tell anyone to clear app data. The phone is the
      // only copy - the gateway stores nothing and there is no import - so
      // wiping it to fix a schema problem trades a recoverable bug for
      // permanent data loss. The fix is a migration, not a reset.
      throw new Error(
        `Database says version ${version} but ${table} is missing ${missing.join(', ')}. ` +
          `The schema and the version stamp disagree, which is a migration bug. ` +
          `Your entries are still in the database - do not clear the app's data. ` +
          `Export from Settings first, then fix the migration.`,
      );
    }
  }
}
