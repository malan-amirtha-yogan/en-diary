import * as SQLite from 'expo-sqlite';
import { Directory, File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

/**
 * Reads the database without migrating it.
 *
 * Everything else in the app goes through `getDatabase()`, which runs
 * migrations before handing back a handle - so when a migration fails, every
 * screen renders empty and the app looks like it has lost everything. That is
 * indistinguishable from actually having lost everything, and the difference
 * is the only thing that matters when it happens.
 *
 * Nothing here writes, migrates or deletes. It opens the same file, counts
 * what is in it, and can copy it out.
 */

const DATABASE_NAME = 'en-diary.db';

export type DatabaseReport = {
  opened: boolean;
  userVersion: number | null;
  tables: string[];
  counts: Record<string, number>;
  /** Whatever is readable, for eyeballing that it is really the user's data. */
  sample: { id: number; entry_date: string; raw_text: string }[];
  /** Files sitting in the app's own storage, including any past export. */
  files: string[];
  error: string | null;
};

async function openRaw(): Promise<SQLite.SQLiteDatabase> {
  // No pragmas, no migrate(). If the file exists, this opens it.
  return SQLite.openDatabaseAsync(DATABASE_NAME);
}

export async function inspectDatabase(): Promise<DatabaseReport> {
  const report: DatabaseReport = {
    opened: false,
    userVersion: null,
    tables: [],
    counts: {},
    sample: [],
    files: [],
    error: null,
  };

  try {
    report.files = listStoredFiles();
  } catch {
    // Listing files is a nicety; never let it mask the database answer.
  }

  let db: SQLite.SQLiteDatabase;
  try {
    db = await openRaw();
    report.opened = true;
  } catch (error) {
    report.error = error instanceof Error ? error.message : String(error);
    return report;
  }

  try {
    const version = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version');
    report.userVersion = version?.user_version ?? null;

    const tables = await db.getAllAsync<{ name: string }>(
      `SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name`,
    );
    report.tables = tables.map((table) => table.name);

    for (const table of report.tables) {
      try {
        const row = await db.getFirstAsync<{ total: number }>(`SELECT COUNT(*) AS total FROM ${table}`);
        report.counts[table] = row?.total ?? 0;
      } catch {
        // A virtual or shadow table that will not count is not the story here.
      }
    }

    if (report.tables.includes('entries')) {
      // Deliberately unfiltered: this must show rows the app's own queries
      // would hide, deleted ones included.
      report.sample = await db.getAllAsync<{ id: number; entry_date: string; raw_text: string }>(
        `SELECT id, entry_date, raw_text FROM entries ORDER BY id DESC LIMIT 5`,
      );
    }
  } catch (error) {
    report.error = error instanceof Error ? error.message : String(error);
  }

  return report;
}

/** Everything the app has written to its own storage, database files included. */
function listStoredFiles(): string[] {
  const found: string[] = [];
  for (const base of [Paths.document, Paths.cache]) {
    try {
      walk(new Directory(base), found, 0);
    } catch {
      // A directory that will not open tells us nothing useful.
    }
  }
  return found;
}

function walk(directory: Directory, found: string[], depth: number): void {
  if (depth > 2 || found.length > 200) return;
  for (const item of directory.list()) {
    if (item instanceof Directory) {
      walk(item, found, depth + 1);
    } else {
      found.push(`${item.uri.replace(/^file:\/\//, '')} (${item.size ?? 0} bytes)`);
    }
  }
}

/**
 * Copies the database file itself out through the share sheet. The surest
 * recovery there is: whatever state the schema is in, the rows travel with
 * the file and can be opened by anything that reads SQLite.
 */
export async function shareDatabaseFile(): Promise<{ shared: boolean; bytes: number }> {
  const source = new File(`${Paths.document.uri.replace(/\/$/, '')}/SQLite/${DATABASE_NAME}`);
  if (!source.exists) {
    throw new Error(`No database file at ${source.uri}`);
  }

  // Copied to cache under a dated name so the share sheet offers something
  // recognisable, and so the live file is never handed to another app.
  const copy = new File(Paths.cache, `en-diary-backup-${Date.now()}.db`);
  if (copy.exists) copy.delete();
  source.copy(copy);

  if (!(await Sharing.isAvailableAsync())) {
    return { shared: false, bytes: copy.size ?? 0 };
  }
  await Sharing.shareAsync(copy.uri, {
    mimeType: 'application/octet-stream',
    dialogTitle: 'En Diary database',
  });
  return { shared: true, bytes: copy.size ?? 0 };
}

/**
 * Every entry as JSON, read straight from the table with no migration and no
 * status filter. Used when the schema is too far out of step for the normal
 * export to run.
 */
export async function shareRawEntries(): Promise<{ shared: boolean; count: number }> {
  const db = await openRaw();
  const entries = await db.getAllAsync(`SELECT * FROM entries ORDER BY id`);
  const events = await db.getAllAsync(`SELECT * FROM events ORDER BY id`).catch(() => []);

  const file = new File(Paths.cache, `en-diary-raw-${Date.now()}.json`);
  file.create({ overwrite: true });
  file.write(JSON.stringify({ app: 'En Diary', raw: true, entries, events }, null, 2));

  if (!(await Sharing.isAvailableAsync())) {
    return { shared: false, count: entries.length };
  }
  await Sharing.shareAsync(file.uri, {
    mimeType: 'application/json',
    dialogTitle: 'En Diary raw entries',
  });
  return { shared: true, count: entries.length };
}
