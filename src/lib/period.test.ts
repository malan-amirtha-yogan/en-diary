import { endOfMonth, format, startOfMonth, subMonths } from 'date-fns';

import { toLocalDate } from '@/lib/date';
import { datesIn, rangeFor } from '@/lib/period';

/**
 * Written against the real calendar rather than a frozen date, because
 * `rangeFor` reads the clock itself: pinning a day here would only prove the
 * test passes on that day. What is asserted is the shape of the answer.
 */
const today = toLocalDate();
const thisMonth = format(new Date(), 'yyyy-MM');
const lastMonth = format(subMonths(new Date(), 1), 'yyyy-MM');

describe('rangeFor', () => {
  it('covers the whole of the chosen month', () => {
    expect(rangeFor('month')).toEqual({
      start: toLocalDate(startOfMonth(new Date())),
      end: toLocalDate(endOfMonth(new Date())),
    });
    expect(rangeFor('previous')).toEqual({
      start: toLocalDate(startOfMonth(subMonths(new Date(), 1))),
      end: toLocalDate(endOfMonth(subMonths(new Date(), 1))),
    });
  });
});

describe('datesIn', () => {
  /**
   * This is the regression. The strip used to be clamped to a hard-coded
   * '2026-09-02' - the first entry there had ever been - which for any month
   * entirely before that date left NOTHING: the whole month is earlier than
   * the floor, so the screen showed a total with no days under it and no way
   * to drill into any of them. Reachable in one tap now that an entry can be
   * dated backwards from the editor, and always reachable by importing.
   */
  it('gives last month its days instead of an empty strip', () => {
    const dates = datesIn('previous');
    expect(dates.length).toBeGreaterThanOrEqual(28);
    expect(dates.every((date) => date.startsWith(lastMonth))).toBe(true);
    expect(dates[0]).toBe(`${lastMonth}-01`);
  });

  it('starts this month on the first, not on the day the diary began', () => {
    expect(datesIn('month')[0]).toBe(`${thisMonth}-01`);
  });

  it('stops this month at today, because a day yet to happen has no spending', () => {
    const dates = datesIn('month');
    expect(dates[dates.length - 1]).toBe(today);
    expect(dates.every((date) => date <= today)).toBe(true);
  });

  it('has no gaps: every day is there whether or not money moved', () => {
    // The strip is a calendar, not a list of results. A month showing only
    // the days money was spent cannot answer "was anything spent on the 3rd".
    const dates = datesIn('previous');
    const expected = Number(dates[dates.length - 1].slice(-2));
    expect(dates).toHaveLength(expected);
    dates.forEach((date, index) => {
      expect(date).toBe(`${lastMonth}-${String(index + 1).padStart(2, '0')}`);
    });
  });

  it('is empty rather than wrong when the whole period is still ahead', () => {
    // A month that has not started has no days to show. Asserted through the
    // parameter so the case can be reached at all.
    expect(datesIn('month', '2000-01-01')).toEqual([]);
  });
});
