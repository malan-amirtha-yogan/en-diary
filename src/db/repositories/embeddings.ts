import { getDatabase } from '@/db/database';

/**
 * Vectors are a JSON array in SQLite, compared in JS. At journal scale a few
 * hundred rows is a loop, not a scaling problem, and a vector database would
 * be a second store to keep in sync with the one that already exists.
 */

export type StoredEmbedding = {
  entryId: number;
  vector: number[];
};

export async function saveEmbedding(input: {
  entryId: number;
  vector: number[];
  model: string;
  dimensions: number;
}): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    `INSERT INTO embeddings (entry_id, vector, model, dimensions, created_at)
     VALUES (?, ?, ?, ?, ?)
     ON CONFLICT (entry_id) DO UPDATE SET
       vector = excluded.vector,
       model = excluded.model,
       dimensions = excluded.dimensions,
       created_at = excluded.created_at`,
    input.entryId,
    JSON.stringify(input.vector),
    input.model,
    input.dimensions,
    new Date().toISOString(),
  );
}

/** Deleted entries are excluded here rather than filtered by every caller. */
export async function listEmbeddings(): Promise<StoredEmbedding[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{ entry_id: number; vector: string }>(
    `SELECT em.entry_id, em.vector
     FROM embeddings em
     JOIN entries en ON en.id = em.entry_id
     WHERE en.status != 'deleted'`,
  );
  return rows.map((row) => ({
    entryId: row.entry_id,
    vector: JSON.parse(row.vector) as number[],
  }));
}

export async function hasEmbedding(entryId: number): Promise<boolean> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ count: number }>(
    'SELECT COUNT(*) AS count FROM embeddings WHERE entry_id = ?',
    entryId,
  );
  return (row?.count ?? 0) > 0;
}

/**
 * Entries that were summarized before embedding existed, or whose embedding
 * failed. Tier 3 cannot see them until they have a vector.
 */
export async function listEntriesNeedingEmbedding(
  limit: number,
): Promise<{ entryId: number; text: string }[]> {
  const db = await getDatabase();
  const rows = await db.getAllAsync<{ id: number; raw_text: string; cleaned_text: string | null }>(
    `SELECT en.id, en.raw_text, en.cleaned_text
     FROM entries en
     LEFT JOIN embeddings em ON em.entry_id = en.id
     WHERE en.status != 'deleted' AND em.entry_id IS NULL
     ORDER BY en.entry_date DESC
     LIMIT ?`,
    limit,
  );
  return rows.map((row) => ({
    entryId: row.id,
    text: row.cleaned_text || row.raw_text,
  }));
}
