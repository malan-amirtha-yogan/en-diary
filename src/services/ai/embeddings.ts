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

    let savedThisBatch = 0;
    for (let index = 0; index < pending.length; index += 1) {
      const vector = result.vectors[index];
      if (!vector || vector.length === 0) continue;
      await saveEmbedding({
        entryId: pending[index].entryId,
        vector,
        model: result.model,
        dimensions: result.dimensions,
      });
      savedThisBatch += 1;
    }
    embedded += savedThisBatch;

    // This batch, not the running total. The guard used `embedded`, which only
    // ever grows: once any batch had saved a vector, every later batch counted
    // as progress. A full batch that saved none - a gateway answering with
    // fewer vectors than it was sent, which is not an error it throws for -
    // then fetched the same rows and sent them again, forever, with Sync
    // awaiting it and the button stuck on "Syncing".
    if (savedThisBatch === 0) break;
    // A short batch is the last one there is.
    if (pending.length < BATCH) break;
  }

  return embedded;
}
