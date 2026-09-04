import { differenceInCalendarDays } from 'date-fns';

import { fromLocalDate, toLocalDate, type LocalDate } from '@/lib/date';

/**
 * Consecutive days ending today or yesterday. Yesterday still counts so the
 * streak does not appear to break before the user has written today.
 */
export function currentStreak(datesDescending: LocalDate[], today = toLocalDate()): number {
  if (datesDescending.length === 0) return 0;

  const todayDate = fromLocalDate(today);
  const gapToNewest = differenceInCalendarDays(todayDate, fromLocalDate(datesDescending[0]));
  if (gapToNewest > 1) return 0;

  let streak = 1;
  for (let index = 1; index < datesDescending.length; index += 1) {
    const gap = differenceInCalendarDays(
      fromLocalDate(datesDescending[index - 1]),
      fromLocalDate(datesDescending[index]),
    );
    if (gap !== 1) break;
    streak += 1;
  }
  return streak;
}
