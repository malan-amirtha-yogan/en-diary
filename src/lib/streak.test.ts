import { currentStreak } from '@/lib/streak';

const TODAY = '2026-09-07';

describe('currentStreak', () => {
  it('counts consecutive days ending today', () => {
    expect(currentStreak(['2026-09-07', '2026-09-06', '2026-09-05'], TODAY)).toBe(3);
  });

  it('still counts a run that ends yesterday', () => {
    // Yesterday keeps the streak alive: it must not appear to break before the
    // user has had a chance to write today.
    expect(currentStreak(['2026-09-06', '2026-09-05'], TODAY)).toBe(2);
  });

  it('is zero once the newest entry is older than yesterday', () => {
    expect(currentStreak(['2026-09-04', '2026-09-03'], TODAY)).toBe(0);
  });

  it('stops at the first gap', () => {
    expect(currentStreak(['2026-09-07', '2026-09-06', '2026-09-04'], TODAY)).toBe(2);
  });

  it('is zero for an empty diary', () => {
    expect(currentStreak([], TODAY)).toBe(0);
  });

  /**
   * The gap check only ever looked for dates too far in the PAST, so a date in
   * the future passed straight through as the newest one and then broke the
   * chain behind itself. The result was a streak of 1 for a day nobody has
   * lived through, with the real streak ending today hidden underneath it.
   *
   * New entries cannot be dated forward any more, but ones written before that
   * rule - and any that arrive from an import - already can be.
   */
  describe('a day that has not happened is not part of the streak', () => {
    it('ignores a future date and counts the real run underneath it', () => {
      expect(
        currentStreak(['2026-12-25', '2026-09-07', '2026-09-06', '2026-09-05'], TODAY),
      ).toBe(3);
    });

    it('does not let a future date stand in for having written recently', () => {
      // Nothing here is within a day of today, so there is no streak - a
      // Christmas-dated typo must not report one.
      expect(currentStreak(['2026-12-25', '2026-09-01'], TODAY)).toBe(0);
    });

    it('counts today itself, which is not the future', () => {
      expect(currentStreak([TODAY], TODAY)).toBe(1);
    });

    it('is zero when every date is in the future', () => {
      expect(currentStreak(['2027-01-01', '2026-12-25'], TODAY)).toBe(0);
    });
  });
});
