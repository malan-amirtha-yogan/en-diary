import type { LocalDate } from '@/lib/date';

/**
 * The line at the top of Home. Chosen by the date rather than at random, so
 * it is the same all day: Home re-renders on every focus and every queue
 * tick, and a banner that changes underneath the user reads as a glitch.
 */
const LINES = [
  'A small entry today is a big memory tomorrow.',
  'Write it while it is still today.',
  'The ordinary days are the ones you forget first.',
  'A paragraph is enough. It always was.',
  'Your days are worth more than your memory of them.',
  'Nothing has to be interesting to be worth keeping.',
  'One honest sentence beats a perfect page.',
] as const;

/** Stable for a given day, and every day gets one. */
export function lineForDate(date: LocalDate): string {
  // Sum of the digits in the date: no parsing, no timezone, no Date object,
  // and therefore the same answer on every device.
  let total = 0;
  for (const character of date) {
    const digit = character.charCodeAt(0) - 48;
    if (digit >= 0 && digit <= 9) total += digit;
  }
  return LINES[total % LINES.length];
}
