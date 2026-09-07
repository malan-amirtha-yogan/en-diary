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
 * The first day there was anything to count. Used by the headline tiles, which
 * are about the whole diary rather than the chosen month.
 */
export const APP_START: LocalDate = '2026-09-02';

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
 * Never earlier than the day the diary began - dates before APP_START could
 * hold nothing - and never past the end of the month, so September stops at
 * the 30th and October starts again at the 1st.
 */
export function datesIn(period: Period): LocalDate[] {
  const { start, end } = rangeFor(period);
  const from = start < APP_START ? APP_START : start;
  if (from > end) return [];
  return eachDayOfInterval({ start: fromLocalDate(from), end: fromLocalDate(end) }).map(toLocalDate);
}
