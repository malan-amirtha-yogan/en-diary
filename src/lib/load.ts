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
  // Added to, never replaced. The first version of this swapped the whole
  // message for the friendly sentence, which threw away the one detail worth
  // having - which column, and which migration reported it - and left two
  // rounds of guessing about a database nobody could see.
  if (/no such column|no such table/i.test(message)) {
    return `${message}\n\nThe schema is behind the code, which means a migration has not run. Nothing has been deleted.`;
  }
  return message;
}

/** Logged once, named, instead of an anonymous unhandled rejection. */
export function reportLoadFailure(where: string, error: unknown): string {
  const message = loadFailureMessage(error);
  console.warn(`[${where}] could not read the database: ${message}`);
  return message;
}
