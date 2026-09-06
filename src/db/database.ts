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
  if (applied >= MIGRATIONS.length) return;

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
        // SQLite's message alone ("no such column", "syntax error") does not
        // say which migration produced it, and the number is the only thing
        // that makes it findable.
        const reason = error instanceof Error ? error.message : String(error);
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
}
