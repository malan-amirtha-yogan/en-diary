import { clampToToday, isFutureDate } from '@/lib/date';

const TODAY = '2026-09-08';

describe('isFutureDate', () => {
  it('is false for today', () => {
    expect(isFutureDate(TODAY, TODAY)).toBe(false);
  });

  it('is false for every day before today', () => {
    for (const date of ['2026-09-07', '2026-08-31', '2025-12-31', '2020-01-01']) {
      expect(isFutureDate(date, TODAY)).toBe(false);
    }
  });

  it('is true for tomorrow and beyond', () => {
    for (const date of ['2026-09-09', '2026-10-01', '2027-01-01', '2099-12-31']) {
      expect(isFutureDate(date, TODAY)).toBe(true);
    }
  });

  it('compares by date, not by string length or digit order', () => {
    // The zero padding is what makes string comparison safe: without it
    // '2026-9-9' would sort after '2026-10-01'.
    expect(isFutureDate('2026-10-01', '2026-09-30')).toBe(true);
    expect(isFutureDate('2026-09-30', '2026-10-01')).toBe(false);
    expect(isFutureDate('2027-01-01', '2026-12-31')).toBe(true);
  });

  it('handles a month and a year boundary', () => {
    expect(isFutureDate('2026-10-01', '2026-09-30')).toBe(true);
    expect(isFutureDate('2026-12-31', '2027-01-01')).toBe(false);
  });
});

describe('clampToToday', () => {
  it('leaves a past date alone', () => {
    expect(clampToToday('2026-09-01', TODAY)).toBe('2026-09-01');
  });

  it('leaves today alone', () => {
    expect(clampToToday(TODAY, TODAY)).toBe(TODAY);
  });

  it('pulls a future date back to today', () => {
    expect(clampToToday('2026-12-25', TODAY)).toBe(TODAY);
    expect(clampToToday('2099-01-01', TODAY)).toBe(TODAY);
  });

  it('is idempotent', () => {
    const once = clampToToday('2030-01-01', TODAY);
    expect(clampToToday(once, TODAY)).toBe(once);
  });
});
