import type { AmountDirection } from '@/constants/categories';
import type { EventRecord } from '@/db/repositories/events';
import { expenseByCategory, hasMoney, moneyTotals, netTotal } from '@/lib/expense';

let nextId = 1;

function event(
  amount: number | null,
  amountDirection: AmountDirection | null,
  overrides: Partial<EventRecord> = {},
): EventRecord {
  return {
    id: nextId++,
    entryId: 1,
    entityId: null,
    entityName: null,
    action: 'did a thing',
    category: 'finance',
    amount,
    amountDirection,
    expenseCategory: null,
    currency: amount === null ? null : 'INR',
    eventDate: '2026-09-06',
    timeValue: null,
    timeGranularity: 'none',
    period: null,
    sourceText: 'did a thing',
    isUserVerified: false,
    ...overrides,
  };
}

describe('moneyTotals', () => {
  it('never adds a credit into spending', () => {
    const totals = moneyTotals([event(30, 'spent'), event(30000, 'received')]);
    expect(totals.spent).toBe(30);
    expect(totals.received).toBe(30000);
  });

  it('keeps an amount with no direction out of both totals', () => {
    const totals = moneyTotals([event(500, null)]);
    expect(totals.spent).toBe(0);
    expect(totals.received).toBe(0);
    expect(totals.unclear).toBe(500);
    expect(totals.unclearCount).toBe(1);
  });

  it('counts each side separately', () => {
    const totals = moneyTotals([
      event(30, 'spent'),
      event(250, 'spent'),
      event(120, 'received'),
    ]);
    expect(totals.spentCount).toBe(2);
    expect(totals.receivedCount).toBe(1);
    expect(totals.spent).toBe(280);
  });

  it('ignores events with no amount', () => {
    expect(moneyTotals([event(null, null)])).toMatchObject({
      spent: 0,
      received: 0,
      unclear: 0,
    });
  });

  it('skips a foreign currency but keeps a legacy null one', () => {
    const totals = moneyTotals([
      event(100, 'spent', { currency: 'USD' }),
      event(40, 'spent', { currency: null }),
    ]);
    expect(totals.spent).toBe(40);
  });
});

describe('expenseByCategory', () => {
  it('breaks down spending only', () => {
    const rows = expenseByCategory([
      event(30, 'spent', { category: 'finance' }),
      event(70, 'spent', { category: 'travel' }),
      event(30000, 'received', { category: 'finance' }),
    ]);
    expect(rows).toEqual([
      { category: 'travel', total: 70, count: 1 },
      { category: 'finance', total: 30, count: 1 },
    ]);
  });

  it('leaves out amounts with no direction', () => {
    expect(expenseByCategory([event(500, null)])).toEqual([]);
  });
});

describe('netTotal', () => {
  it('is what is left after spending', () => {
    expect(netTotal(moneyTotals([event(30000, 'received'), event(1000, 'spent')]))).toBe(29000);
  });

  it('declines when only one side exists', () => {
    expect(netTotal(moneyTotals([event(1000, 'spent')]))).toBeNull();
    expect(netTotal(moneyTotals([event(1000, 'received')]))).toBeNull();
  });
});

describe('hasMoney', () => {
  it('is true for a credit, not just for spending', () => {
    expect(hasMoney([event(30000, 'received')])).toBe(true);
  });

  it('is false when nothing carries an amount', () => {
    expect(hasMoney([event(null, null)])).toBe(false);
  });
});
