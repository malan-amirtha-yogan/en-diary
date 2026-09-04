import { listEntriesNeedingEmbedding, saveEmbedding } from '@/db/repositories/embeddings';
import { postToGateway } from '@/services/ai/gateway';

type EmbedResponse = {
  vectors: number[][];
  model: string;
  dimensions: number;
};

export async function embedTexts(texts: string[]): Promise<EmbedResponse> {
  return postToGateway<EmbedResponse>('/embed', { texts });
}

/**
 * Embeds one entry after it has been summarized. Failure here is not the
 * entry's problem - the summary, events and tags are already saved, and a
 * missing vector only means this entry is invisible to tier 3 until the next
 * time it is processed.
 */
export async function embedEntry(entryId: number, text: string): Promise<void> {
  const trimmed = text.trim();
  if (trimmed.length === 0) return;

  const result = await embedTexts([trimmed]);
  const vector = result.vectors[0];
  if (!vector || vector.length === 0) return;

  await saveEmbedding({
    entryId,
    vector,
    model: result.model,
    dimensions: result.dimensions,
  });
}

/** The gateway takes 64 texts per call; this stays under it with room. */
const BATCH = 32;

/**
 * Embeds everything written before embedding existed. One call per batch,
 * not one per entry, so catching up on a year of diary is a handful of
 * requests rather than hundreds.
 */
export async function backfillEmbeddings(): Promise<number> {
  let embedded = 0;

  for (;;) {
    const pending = await listEntriesNeedingEmbedding(BATCH);
    if (pending.length === 0) break;

    const result = await embedTexts(pending.map((entry) => entry.text.trim() || ' '));

    for (let index = 0; index < pending.length; index += 1) {
      const vector = result.vectors[index];
      if (!vector || vector.length === 0) continue;
      await saveEmbedding({
        entryId: pending[index].entryId,
        vector,
        model: result.model,
        dimensions: result.dimensions,
      });
      embedded += 1;
    }

    // A batch that saved nothing would loop forever on the same rows.
    if (embedded === 0) break;
    if (pending.length < BATCH) break;
  }

  return embedded;
}
