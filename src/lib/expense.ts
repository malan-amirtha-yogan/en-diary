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

export function expenseTotals(events: EventRecord[]): ExpenseTotals {
  let total = 0;
  let count = 0;
  for (const event of events) {
    if (event.amount === null) continue;
    // Single-currency app: only INR contributes to a meaningful total.
    // Events without currency are from older extractions - include them so
    // the total does not silently undercount what the user wrote.
    if (event.currency !== null && event.currency !== 'INR') continue;
    total += event.amount;
    count += 1;
  }
  return { total, count };
}

export function expenseByCategory(events: EventRecord[]): CategoryExpense[] {
  const map = new Map<Category, { total: number; count: number }>();
  for (const event of events) {
    if (event.amount === null) continue;
    if (event.currency !== null && event.currency !== 'INR') continue;
    const current = map.get(event.category) ?? { total: 0, count: 0 };
    current.total += event.amount;
    current.count += 1;
    map.set(event.category, current);
  }
  return [...map.entries()]
    .map(([category, value]) => ({ category, total: value.total, count: value.count }))
    .sort((a, b) => b.total - a.total);
}

export function hasExpenses(events: EventRecord[]): boolean {
  return events.some((event) => event.amount !== null);
}
