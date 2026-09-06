import type { Category } from '@/constants/categories';
import type { EventRecord } from '@/db/repositories/events';

/**
 * Money moves in two directions and they must never be added together.
 * "Salary credited 30000" and "spent 30000" are opposites; summing them as
 * one figure was wrong by twice the amount and reported a good month as an
 * expensive one.
 *
 * An amount whose direction the entry never made clear counts as neither. It
 * is reported separately rather than folded into spending, because guessing
 * is the bug this exists to prevent.
 */

export type MoneyTotals = {
  spent: number;
  received: number;
  /** Amounts with no direction in the text. Deliberately not in either total. */
  unclear: number;
  spentCount: number;
  receivedCount: number;
  unclearCount: number;
};

export type CategoryExpense = {
  category: Category;
  total: number;
  count: number;
};

/** Single-currency app, so only rupees contribute to a meaningful total. */
function countable(event: EventRecord): boolean {
  if (event.amount === null) return false;
  // Events without a currency predate the field. Include them rather than
  // silently undercounting what the user wrote.
  return event.currency === null || event.currency === 'INR';
}

export function moneyTotals(events: EventRecord[]): MoneyTotals {
  const totals: MoneyTotals = {
    spent: 0,
    received: 0,
    unclear: 0,
    spentCount: 0,
    receivedCount: 0,
    unclearCount: 0,
  };

  for (const event of events) {
    if (!countable(event)) continue;
    const amount = event.amount as number;
    if (event.amountDirection === 'spent') {
      totals.spent += amount;
      totals.spentCount += 1;
    } else if (event.amountDirection === 'received') {
      totals.received += amount;
      totals.receivedCount += 1;
    } else {
      totals.unclear += amount;
      totals.unclearCount += 1;
    }
  }

  return totals;
}

/** Spending only. A credit has no place in a breakdown of what went out. */
export function expenseByCategory(events: EventRecord[]): CategoryExpense[] {
  const map = new Map<Category, { total: number; count: number }>();
  for (const event of events) {
    if (!countable(event) || event.amountDirection !== 'spent') continue;
    const current = map.get(event.category) ?? { total: 0, count: 0 };
    current.total += event.amount as number;
    current.count += 1;
    map.set(event.category, current);
  }
  return [...map.entries()]
    .map(([category, value]) => ({ category, total: value.total, count: value.count }))
    .sort((a, b) => b.total - a.total);
}

/** True when there is any money at all to show, in either direction. */
export function hasMoney(events: EventRecord[]): boolean {
  return events.some((event) => event.amount !== null);
}

/**
 * What is left after the month's spending is taken off what came in. Only
 * meaningful when both sides exist - a net figure built from spending alone
 * is just the spending with a minus sign, which reads as a loss that is not
 * one.
 */
export function netTotal(totals: MoneyTotals): number | null {
  if (totals.spentCount === 0 || totals.receivedCount === 0) return null;
  return totals.received - totals.spent;
}
