import { getDatabase } from '@/db/database';
import { listEmbeddings } from '@/db/repositories/embeddings';
import { embedTexts } from '@/services/ai/embeddings';

/**
 * Tier 3's retrieval half: which entries are worth showing the model. The
 * comparison happens here on the phone, over vectors stored here - the
 * gateway only ever turns text into numbers.
 */

/**
 * Two vectors of different lengths are not comparable, and this used to
 * compare them anyway - it walked the shorter of the two and returned a
 * number that looked like a similarity. Vectors carry the model and the
 * dimensions that produced them precisely because that can change, and after
 * it changes a prefix comparison silently reorders every result.
 */
export function cosineSimilarity(a: number[], b: number[]): number {
  if (a.length !== b.length) return 0;

  let dot = 0;
  let normA = 0;
  let normB = 0;

  for (let index = 0; index < a.length; index += 1) {
    dot += a[index] * b[index];
    normA += a[index] * a[index];
    normB += b[index] * b[index];
  }

  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

export type RelevantEntry = {
  entryId: number;
  entryDate: string;
  title: string | null;
  text: string;
  similarity: number;
};

/**
 * Below this an entry is not about the question, it is merely the closest
 * thing in a small diary. Sending it anyway is how a model ends up answering
 * from something unrelated.
 */
const MIN_SIMILARITY = 0.55;
const TOP_K = 6;

/** Null when there is nothing embedded yet, or nothing close enough. */
export async function findRelevantEntries(question: string): Promise<RelevantEntry[] | null> {
  const stored = await listEmbeddings();
  if (stored.length === 0) return null;

  const embedded = await embedTexts([question]);
  const questionVector = embedded.vectors[0];
  if (!questionVector) return null;

  // A stored vector of another width came from another model. It is not
  // wrong, it is stale, and it has to be excluded out loud: silently scoring
  // it 0 would hide the entry from tier 3 with nothing to say why.
  const comparable = stored.filter((entry) => entry.vector.length === questionVector.length);
  if (comparable.length < stored.length) {
    console.warn(
      `[semantic] ${stored.length - comparable.length} of ${stored.length} vectors were embedded ` +
        `by a different model and cannot be compared. Re-run Sync to rebuild them.`,
    );
  }
  if (comparable.length === 0) return null;

  const ranked = comparable
    .map((entry) => ({
      entryId: entry.entryId,
      similarity: cosineSimilarity(questionVector, entry.vector),
    }))
    .filter((entry) => entry.similarity >= MIN_SIMILARITY)
    .sort((a, b) => b.similarity - a.similarity)
    .slice(0, TOP_K);

  if (ranked.length === 0) return null;

  const db = await getDatabase();
  const placeholders = ranked.map(() => '?').join(', ');
  const rows = await db.getAllAsync<{
    id: number;
    entry_date: string;
    title: string | null;
    raw_text: string;
    cleaned_text: string | null;
  }>(
    `SELECT id, entry_date, title, raw_text, cleaned_text
     FROM entries
     WHERE id IN (${placeholders}) AND status != 'deleted'`,
    ...ranked.map((entry) => entry.entryId),
  );

  const byId = new Map(rows.map((row) => [row.id, row]));

  return ranked
    .map((entry) => {
      const row = byId.get(entry.entryId);
      if (!row) return null;
      return {
        entryId: row.id,
        entryDate: row.entry_date,
        title: row.title,
        // The writer's own words, not the cleaned version, when they differ:
        // the answer should be grounded in what was actually written.
        text: row.raw_text || row.cleaned_text || '',
        similarity: entry.similarity,
      };
    })
    .filter((entry): entry is RelevantEntry => entry !== null);
}
