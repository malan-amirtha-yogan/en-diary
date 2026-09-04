import type { Category } from '@/constants/categories';
import type { EventRecord } from '@/db/repositories/events';

export type ExpenseTotals = {
  total: number;
  count: number;
};

export type CategoryExpense = {
  category: Category;
  total: number;
  count: number;
};

/**
 * The one rule for what counts as spending, shared with the SQL in
 * `SPEND_FILTER`. Every amount carries INR since migration 006, so the test
 * is simply whether the writer wrote a number down - "spent a lot" has none
 * and contributes nothing.
 */
export function isSpend(event: EventRecord): boolean {
  return event.amount !== null;
}

export function expenseTotals(events: EventRecord[]): ExpenseTotals {
  let total = 0;
  let count = 0;
  for (const event of events) {
    if (!isSpend(event)) continue;
    total += event.amount ?? 0;
    count += 1;
  }
  return { total, count };
}

export function expenseByCategory(events: EventRecord[]): CategoryExpense[] {
  const map = new Map<Category, { total: number; count: number }>();
  for (const event of events) {
    if (!isSpend(event)) continue;
    const current = map.get(event.category) ?? { total: 0, count: 0 };
    current.total += event.amount ?? 0;
    current.count += 1;
    map.set(event.category, current);
  }
  return [...map.entries()]
    .map(([category, value]) => ({ category, total: value.total, count: value.count }))
    .sort((a, b) => b.total - a.total);
}

export function hasExpenses(events: EventRecord[]): boolean {
  return events.some(isSpend);
}

/** The same rule as `isSpend`, for the queries that count in SQL. */
export const SPEND_FILTER = "e.amount IS NOT NULL AND e.currency = 'INR'";
