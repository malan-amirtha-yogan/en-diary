/**
 * What money was FOR, which is a different question from what the day was
 * about. `category` stays the day's subject (work, family, health...) and this
 * answers "what did this rupee buy" - the dimension a spending screen needs
 * and the one the old enum could never give: "fuel" and "groceries" are both
 * "maintenance" or "other" there, which is useless on a summary.
 *
 * Purpose, never merchant. "Amazon" is where money went, not what it was for,
 * and the entity on the event already records where. A merchant in this list
 * would put the same dosa under `food` when bought at a canteen and under
 * `amazon` when delivered.
 */
export const EXPENSE_CATEGORIES = [
  'fuel',
  'groceries',
  'dining',
  'transport',
  'vehicle',
  'health',
  'shopping',
  'bills',
  'pets',
  'transfers',
  'income',
  'refunds',
  'other',
] as const;

export type ExpenseCategory = (typeof EXPENSE_CATEGORIES)[number];

export function isExpenseCategory(value: string): value is ExpenseCategory {
  return (EXPENSE_CATEGORIES as readonly string[]).includes(value);
}

/** Anything unrecognised lands here rather than being dropped from the totals. */
export const FALLBACK_EXPENSE: ExpenseCategory = 'other';

type ExpenseMeta = {
  label: string;
  /**
   * A colour emoji, not an icon font. The reference design's tiles are emoji
   * glyphs, Android renders them through Noto Color Emoji with no asset to
   * ship, and it keeps the icon as plain data - swapping in real artwork later
   * means changing this string and the tile component, nothing else.
   */
  emoji: string;
  light: string;
  dark: string;
  /** Which of the writer's own words this value absorbs. */
  hint: string;
};

export const EXPENSE_META: Record<ExpenseCategory, ExpenseMeta> = {
  fuel: {
    label: 'Fuel',
    emoji: '⛽',
    light: '#4F46E5',
    dark: '#818CF8',
    hint: 'Petrol, diesel, a fill up',
  },
  groceries: {
    label: 'Grocery & Essentials',
    emoji: '🛒',
    light: '#16A34A',
    dark: '#4ADE80',
    hint: 'Kirana, supermarket, vegetables, milk, household supplies',
  },
  dining: {
    label: 'Food & Dining',
    emoji: '🍔',
    light: '#F97316',
    dark: '#FB923C',
    hint: 'Eating out, delivery, canteen, tea and snacks',
  },
  transport: {
    label: 'Travel & Transport',
    emoji: '🚌',
    light: '#0EA5E9',
    dark: '#38BDF8',
    hint: 'Bus, train, cab, flight, tolls, parking, hotel',
  },
  vehicle: {
    label: 'Automotive Services',
    emoji: '🚗',
    light: '#65A30D',
    dark: '#A3E635',
    hint: 'Servicing, repairs, spares, insurance for a vehicle',
  },
  health: {
    label: 'Health & Wellness',
    emoji: '💊',
    light: '#DB2777',
    dark: '#F472B6',
    hint: 'Medicines, pharmacy, doctor, tests, hospital, gym',
  },
  shopping: {
    label: 'Shopping & Lifestyle',
    emoji: '🛍️',
    light: '#F59E0B',
    dark: '#FBBF24',
    hint: 'Clothes, gadgets, things ordered online, gifts',
  },
  bills: {
    label: 'Bills & Utilities',
    emoji: '🧾',
    light: '#6366F1',
    dark: '#A5B4FC',
    hint: 'Recharge, electricity, rent, subscriptions, fees',
  },
  pets: {
    label: 'Pet Care',
    emoji: '🐾',
    light: '#A855F7',
    dark: '#C084FC',
    hint: 'Pet food, vet, grooming, anything for an animal',
  },
  transfers: {
    label: 'Transfers',
    emoji: '💸',
    light: '#22C55E',
    dark: '#86EFAC',
    hint: 'Money handed to or sent to a person, lending, repaying',
  },
  income: {
    label: 'Salary & Income',
    emoji: '💰',
    light: '#059669',
    dark: '#34D399',
    hint: 'Salary, wages, freelance payment, money earned',
  },
  refunds: {
    label: 'Refunds & Cashback',
    emoji: '💵',
    light: '#14B8A6',
    dark: '#2DD4BF',
    hint: 'A returned order, cashback, a reimbursement',
  },
  other: {
    label: 'Uncategorised',
    emoji: '❓',
    light: '#64748B',
    dark: '#94A3B8',
    hint: 'Money whose purpose the entry never said',
  },
};

/**
 * The safe way to look one up. A value read back from SQLite is only as good
 * as what was written: an older build, a hand-edited database, or an import
 * carrying a value this build has never heard of all produce a string that is
 * not in the enum. Indexing EXPENSE_META with it returns undefined and the row
 * crashes on `meta.emoji`, taking the whole screen with it over one bad row.
 * Falling back keeps the money visible and labelled Uncategorised.
 */
export function expenseMeta(value: string | null | undefined) {
  return value && isExpenseCategory(value)
    ? EXPENSE_META[value]
    : EXPENSE_META[FALLBACK_EXPENSE];
}
