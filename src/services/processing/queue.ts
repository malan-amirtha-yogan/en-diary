import {
  applyExtraction,
  clearProcessingQueue,
  incrementProcessingAttempts,
  listQueuedEntries,
  failAbandonedEntries,
  setProcessingStatus,
} from '@/db/repositories/entries';
import { replaceEventsForEntry } from '@/db/repositories/events';
import { appendProcessingLog } from '@/db/repositories/processing-log';
import { listTagNames, setEntryTags } from '@/db/repositories/tags';
import { embedEntry } from '@/services/ai/embeddings';
import { createBackendExtractor } from '@/services/ai/extraction';
import { ExtractionError, type Extractor } from '@/types/extraction';
import type { Entry } from '@/types/entry';

let extractor: Extractor = createBackendExtractor();
let draining = false;
/** Bumped by clearQueue, so an in-flight entry knows its result is unwanted. */
let generation = 0;

const listeners = new Set<() => void>();
let version = 0;

/** Swappable so the queue can be driven by a fake without a network. */
export function setExtractor(next: Extractor): void {
  extractor = next;
}

export function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getVersion(): number {
  return version;
}

function notify(): void {
  version += 1;
  listeners.forEach((listener) => listener());
}

/**
 * Marks the entry queued and returns immediately. Tapping Summarize must put
 * the user back on Home at once - nothing here is ever awaited by a screen.
 */
export async function enqueue(entryId: number): Promise<void> {
  await setProcessingStatus(entryId, 'queued');
  notify();
  // Fire and forget by design - nothing on screen waits for it - but a
  // rejection still has to land somewhere, or it surfaces as an anonymous
  // unhandled promise with no clue that the queue produced it.
  void drain().catch((error: unknown) => {
    console.warn(`[queue] drain stopped: ${error instanceof Error ? error.message : String(error)}`);
  });
}

/**
 * Called on app start and on every foreground. It touches no network: the
 * gateway, and therefore the model, is reached from `enqueue` alone - which
 * is the Summarize button and nothing else. Anything the app was killed in
 * the middle of is closed out here rather than quietly sent again.
 */
export async function resume(): Promise<void> {
  // Foregrounding in the middle of a summarize is not an abandoned entry -
  // this session is still working on it, and closing it out here would kill
  // a request that is about to land.
  if (draining) return;

  const abandoned = await failAbandonedEntries();
  if (abandoned > 0) notify();
}

/**
 * Empties the queue. The entry already in flight cannot have its request
 * recalled, so the generation is bumped instead and its result is dropped
 * when it lands.
 */
export async function clearQueue(): Promise<number> {
  generation += 1;
  const cleared = await clearProcessingQueue();
  notify();
  return cleared;
}

/** Serial on purpose: one entry at a time, in the order they were asked for. */
export async function drain(): Promise<void> {
  if (draining) return;
  draining = true;

  try {
    for (;;) {
      const [next] = await listQueuedEntries();
      if (!next) break;

      const shouldContinue = await processOne(next);
      if (!shouldContinue) break;
    }
  } finally {
    draining = false;
  }
}

/** Returns false when the queue should stop for now rather than spin. */
async function processOne(entry: Entry): Promise<boolean> {
  const gen = generation;
  await setProcessingStatus(entry.id, 'summarizing');
  notify();

  try {
    const knownTags = await listTagNames();
    const result = await extractor.processEntry({
      rawText: entry.rawText,
      entryDate: entry.entryDate,
      knownTags,
    });

    // The queue was cleared while this was in the air. Writing now would
    // put the entry back into a queue the user emptied.
    if (gen !== generation) return false;

    // Events and tags land before the entry is marked ready, so `ready`
    // never describes an entry whose structure is still half written.
    await replaceEventsForEntry(entry.id, result.events);
    await setEntryTags(entry.id, result.tags);
    await applyExtraction(entry.id, result);
    notify();

    // Tier 3 of retrieval needs a vector, and this is the one moment the
    // entry is known to be final. A failure here costs the entry nothing:
    // the summary is already saved, and it is simply invisible to semantic
    // search until it is processed again.
    try {
      await embedEntry(entry.id, result.cleanedText || entry.rawText);
    } catch {
      // Deliberately swallowed. Never turn a saved summary into a failure.
    }

    return true;
  } catch (error) {
    if (gen !== generation) return false;

    const message =
      error instanceof Error ? error.message : 'Something went wrong while processing.';
    const attempts = await incrementProcessingAttempts(entry.id);
    // Nothing outside Settings says an entry failed, so this is the only
    // place the reason survives for the user to read.
    await appendProcessingLog({
      entryId: entry.id,
      attempt: attempts,
      message,
      retryable: error instanceof ExtractionError ? error.retryable : false,
    });

    // One attempt, then done. Waiting and retrying only ever produced a badge
    // that never moved, so a failure ends here and the reason goes to the log.
    await setProcessingStatus(entry.id, 'failed', message);
    notify();
    return true;
  }
}
