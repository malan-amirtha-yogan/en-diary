import { eachDayOfInterval, endOfMonth, format, startOfMonth, subMonths } from 'date-fns';

import { fromLocalDate, toLocalDate, type LocalDate } from '@/lib/date';

/**
 * The window Insights and its drill-downs count over. Shared rather than
 * redeclared per screen: the summary screen has to count exactly what the card
 * that opened it counted, and two copies of "which month is this" drift.
 */
export type Period = 'month' | 'previous';

export const PERIOD_LABEL: Record<Period, string> = {
  month: 'This month',
  previous: 'Last month',
};

/**
 * A floor for "the whole diary", not the day it began.
 *
 * This used to be '2026-09-02', the real first entry, and both callers treated
 * it as the earliest date that could exist. Nothing enforces that: an entry
 * can be dated into any past month from the editor, and an import brings
 * whatever days the file holds. A hard floor meant those entries were counted
 * by the queries above them and excluded from the range - the headline tiles
 * under-reported, and the spend strip disappeared entirely for a month before
 * the floor while its total still showed. Whole-diary ranges start from the
 * earliest entry there actually is; this is only the backstop for a diary
 * with none.
 */
export const DIARY_FLOOR: LocalDate = '2000-01-01';

export function isPeriod(value: string | undefined): value is Period {
  return value === 'month' || value === 'previous';
}

export function rangeFor(period: Period): { start: LocalDate; end: LocalDate } {
  const month = period === 'previous' ? subMonths(new Date(), 1) : new Date();
  return { start: toLocalDate(startOfMonth(month)), end: toLocalDate(endOfMonth(month)) };
}

/** "April '26" - the reference design's own way of naming the window. */
export function periodTitle(period: Period): string {
  const month = period === 'previous' ? subMonths(new Date(), 1) : new Date();
  return format(month, "MMMM ''yy");
}

/**
 * Every date in the period, whether or not anything was written on it. The
 * date strip is a calendar, not a list of results: a month that only shows the
 * days money was spent cannot be used to ask "was anything spent on the 3rd",
 * because the 3rd is simply missing.
 *
 * Bounded by today, not by the day the diary began. Clamping to a fixed start
 * date returned an EMPTY strip for any month before it - the whole month is
 * earlier than the floor - so Last month showed a total with no days under it
 * and no way to drill into them, which is reachable now that an entry can be
 * dated backwards. Today is a real bound: a day that has not happened cannot
 * have been spent on, and nothing can be dated into it.
 */
export function datesIn(period: Period, today: LocalDate = toLocalDate()): LocalDate[] {
  const { start, end } = rangeFor(period);
  const last = end > today ? today : end;
  if (start > last) return [];
  return eachDayOfInterval({ start: fromLocalDate(start), end: fromLocalDate(last) }).map(
    toLocalDate,
  );
}
