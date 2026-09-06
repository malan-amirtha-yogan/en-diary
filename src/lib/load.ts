/**
 * A screen that could not read the database must never look like a diary with
 * nothing in it.
 *
 * Every list here loads inside a fire-and-forget async effect. When a query
 * failed, the rejection went unhandled - one `Uncaught (in promise)` with a
 * stack pointing at expo's CodedError and no clue which screen or query it
 * came from - and the screen fell back to its empty state. "No entries yet"
 * and "I could not read your entries" are the same picture, and the second
 * one is terrifying when it is wrong.
 *
 * So: catch it, name where it happened, and hand the screen something it can
 * show.
 */

export function loadFailureMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error);
  // The one worth translating: it means the schema is behind the code, which
  // is a migration that has not run, not data that has gone.
  if (/no such column|no such table/i.test(message)) {
    return 'The app is looking for something the database does not have yet, which means a migration has not run. Your entries are still there.';
  }
  return message;
}

/** Logged once, named, instead of an anonymous unhandled rejection. */
export function reportLoadFailure(where: string, error: unknown): string {
  const message = loadFailureMessage(error);
  console.warn(`[${where}] could not read the database: ${message}`);
  return message;
}
