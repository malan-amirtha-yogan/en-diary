import {
  applyExtraction,
  clearProcessingQueue,
  incrementProcessingAttempts,
  listQueuedEntries,
  listUnsummarizedEntries,
  failAbandonedEntries,
  setProcessingStatus,
} from '@/db/repositories/entries';
import { replaceEventsForEntry } from '@/db/repositories/events';
import { appendProcessingLog } from '@/db/repositories/processing-log';
import { listTagNames, setEntryTags } from '@/db/repositories/tags';
import { backfillEmbeddings, embedEntry } from '@/services/ai/embeddings';
import { createBackendExtractor } from '@/services/ai/extraction';
import { ExtractionError, type Extractor } from '@/types/extraction';
import type { Entry } from '@/types/entry';

let extractor: Extractor = createBackendExtractor();
/**
 * The drain currently running, or null. A promise rather than a boolean so a
 * second caller can WAIT for it instead of being told "busy" and walking away
 * - see `drain`.
 */
let draining: Promise<void> | null = null;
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

export type SyncOutcome = {
  /** Entries that had no summary when Sync started. */
  attempted: number;
  summarized: number;
  failed: number;
  /** Entries that gained a search vector, including ones already summarized. */
  embedded: number;
  /** Set when embedding could not run. The summaries are still saved. */
  embedError: string | null;
};

/**
 * One action that brings the whole diary up to date.
 *
 * Summarizing was per-entry and manual, which left the derived half of the
 * app quietly incomplete: an entry with no summary has no events, so it is
 * absent from Insights, from anything the tier-1 parser counts, and - with no
 * vector - from semantic search too. The writing was all there; everything
 * built on top of it was not, and nothing said so.
 *
 * Order matters. Summaries first, embeddings second: an entry is embedded
 * from its cleaned text, which only exists once it has been summarized, so
 * running them the other way round would embed the raw text and then leave
 * the better version unindexed.
 */
export async function syncAll(): Promise<SyncOutcome> {
  const pending = await listUnsummarizedEntries();

  for (const entry of pending) {
    // Straight to 'queued' rather than through enqueue(): that fires its own
    // unawaited drain per entry, and this needs one drain it can wait for.
    await setProcessingStatus(entry.id, 'queued');
  }
  if (pending.length > 0) notify();

  await drain();

  // Which of them are still not ready. Read back rather than counted from
  // processOne, because clearQueue may have dropped some mid-flight.
  //
  // Asked as "still unsummarized" rather than "still in the queue": after the
  // drain an entry is ready, failed, or - if the queue was cleared under it -
  // idle, and only the first of those is done. Counting queue membership
  // instead let a cleared entry pass as summarized.
  const stillWaiting = await listUnsummarizedEntries();
  const waitingIds = new Set(stillWaiting.map((entry) => entry.id));
  const failed = pending.filter((entry) => waitingIds.has(entry.id)).length;

  let embedded = 0;
  let embedError: string | null = null;
  try {
    embedded = await backfillEmbeddings();
  } catch (error) {
    // Not a failure of the sync. Every summary is saved; the entries are just
    // invisible to semantic search until this runs again.
    embedError = error instanceof Error ? error.message : String(error);
  }

  notify();
  return {
    attempted: pending.length,
    summarized: pending.length - failed,
    failed,
    embedded,
    embedError,
  };
}

/**
 * Serial on purpose: one entry at a time, in the order they were asked for.
 *
 * A call made while a drain is already running JOINS it rather than returning
 * straight away. Returning was right for `enqueue`, whose entry the running
 * loop picks up on its next pass - but `syncAll` awaits this and then reads
 * back what is left over, so a no-op meant it looked at entries that were
 * still being processed and reported every one of them as a failure. Pressing
 * Summarize and then Sync was enough to see it.
 */
export function drain(): Promise<void> {
  if (!draining) {
    draining = runDrain().finally(() => {
      draining = null;
    });
  }
  return draining;
}

async function runDrain(): Promise<void> {
  for (;;) {
    const [next] = await listQueuedEntries();
    if (!next) break;

    const shouldContinue = await processOne(next);
    if (!shouldContinue) break;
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
