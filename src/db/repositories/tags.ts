import { getDatabase } from '@/db/database';

/** Passed to the model so it reuses tags instead of inventing synonyms. */
export async function listTagNames(): Promise<string[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{ name: string }>(
    'SELECT name FROM tags ORDER BY name',
  );
  return rows.map((row) => row.name);
}

export async function listTagsForEntry(entryId: number): Promise<string[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{ name: string }>(
    `SELECT t.name FROM tags t
     JOIN entry_tags et ON et.tag_id = t.id
     WHERE et.entry_id = ?
     ORDER BY t.name`,
    entryId,
  );
  return rows.map((row) => row.name);
}

/** Replaces an entry's tags. The tag vocabulary itself is never deleted. */
export async function setEntryTags(entryId: number, names: string[]): Promise<void> {
  const db = await getDatabase();
  const cleaned = [...new Set(names.map((name) => name.trim().toLowerCase()).filter(Boolean))];
  const now = new Date().toISOString();

  await db.withTransactionAsync(async () => {
    await db.runAsync('DELETE FROM entry_tags WHERE entry_id = ?', entryId);
    for (const name of cleaned) {
      await db.runAsync(
        'INSERT OR IGNORE INTO tags (name, created_at) VALUES (?, ?)',
        name,
        now,
      );
      await db.runAsync(
        `INSERT OR IGNORE INTO entry_tags (entry_id, tag_id)
         VALUES (?, (SELECT id FROM tags WHERE name = ?))`,
        entryId,
        name,
      );
    }
  });
}
