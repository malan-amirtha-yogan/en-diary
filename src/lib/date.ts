import { format, isToday, isYesterday, parseISO } from 'date-fns';

/** The storage format for `entries.entry_date`. Local calendar date. */
export type LocalDate = string;

/**
 * Local calendar date, never derived from a UTC timestamp. `toISOString()`
 * would roll an 11pm entry into tomorrow for anyone east of UTC.
 */
export function toLocalDate(date: Date = new Date()): LocalDate {
  return format(date, 'yyyy-MM-dd');
}

/** date-fns parses a date-only string at local midnight, which is what we want. */
export function fromLocalDate(date: LocalDate): Date {
  return parseISO(date);
}

/**
 * A diary is about days that have happened.
 *
 * An entry dated in the future is a mistake every time - a mistyped year, a
 * calendar scrolled too far - and it does not fail quietly: it sits at the top
 * of Home and Timeline forever, breaks the streak by leaving a gap that
 * cannot be filled, and lands in an Insights period that has not happened.
 *
 * `LocalDate` is `YYYY-MM-DD`, fixed width and zero padded, so comparing the
 * strings is comparing the dates. No parsing, no timezone.
 */
export function isFutureDate(date: LocalDate, today: LocalDate = toLocalDate()): boolean {
  return date > today;
}

/** For a date arriving from somewhere that cannot be trusted to check. */
export function clampToToday(date: LocalDate, today: LocalDate = toLocalDate()): LocalDate {
  return isFutureDate(date, today) ? today : date;
}

/** "Wednesday, 2 Sep" — the Home header. */
export function formatLongDate(date: LocalDate): string {
  return format(fromLocalDate(date), 'EEEE, d MMM');
}

/** "Wed, 2 Sep" — the editor header and day detail. */
export function formatShortDate(date: LocalDate): string {
  return format(fromLocalDate(date), 'EEE, d MMM');
}

/** "2 Sep" — list row meta. */
export function formatDayMonth(date: LocalDate): string {
  return format(fromLocalDate(date), 'd MMM');
}

/** "September 2026" — calendar header and timeline group headings. */
export function formatMonthYear(date: Date): string {
  return format(date, 'MMMM yyyy');
}

/** Used where a row stands alone, so today and yesterday get names. */
export function formatRelativeDate(date: LocalDate): string {
  const parsed = fromLocalDate(date);
  if (isToday(parsed)) return 'Today';
  if (isYesterday(parsed)) return 'Yesterday';
  return format(parsed, 'd MMM');
}

export function countWords(text: string): number {
  const trimmed = text.trim();
  return trimmed.length === 0 ? 0 : trimmed.split(/\s+/).length;
}

/** Falls back to the first line when an entry has no title yet. */
export function entryHeadline(rawText: string, title: string | null): string {
  if (title) return title;
  const firstLine = rawText.trim().split('\n')[0]?.trim() ?? '';
  return firstLine.length > 0 ? firstLine : 'Untitled entry';
}

/**
 * The UI shows a clock ONLY when the writer wrote one. A period is a period.
 */
export function formatEventTime(event: {
  timeGranularity: 'exact' | 'period' | 'none';
  timeValue: string | null;
  period: string | null;
}): string | null {
  if (event.timeGranularity === 'exact' && event.timeValue) return event.timeValue;
  if (event.timeGranularity === 'period' && event.period) {
    return event.period.charAt(0).toUpperCase() + event.period.slice(1);
  }
  return null;
}

/** Single currency, so the symbol is fixed rather than looked up. */
export function formatAmount(amount: number | null): string | null {
  if (amount === null) return null;
  return `₹${amount.toLocaleString('en-IN')}`;
}
