import { lineForDate } from '@/lib/prompt';

describe('lineForDate', () => {
  it('gives the same line all day', () => {
    expect(lineForDate('2026-09-06')).toBe(lineForDate('2026-09-06'));
  });

  it('gives every day of a month a line', () => {
    for (let day = 1; day <= 31; day += 1) {
      expect(lineForDate(`2026-09-${String(day).padStart(2, '0')}`)).toBeTruthy();
    }
  });

  it('does not sit on one line for a whole month', () => {
    const seen = new Set<string>();
    for (let day = 1; day <= 31; day += 1) {
      seen.add(lineForDate(`2026-09-${String(day).padStart(2, '0')}`));
    }
    expect(seen.size).toBeGreaterThan(1);
  });
});
