import { entryKey, parseImport } from '@/services/import/parse';

/** What Settings, Export writes: camelCase, entries only. */
const exported = {
  app: 'En Diary',
  version: 1,
  exportedAt: '2026-09-07T10:00:00.000Z',
  entries: [
    {
      id: 4,
      entryDate: '2026-09-06',
      rawText: 'Fed the guppy fishes.',
      cleanedText: 'Fed the guppy fishes.',
      title: 'Guppy fishes',
      summary: 'The writer fed their fish.',
      status: 'saved',
      processingStatus: 'ready',
      processingAttempts: 0,
      processingError: null,
      suggestedTitles: ['Guppy fishes', 'A quiet morning'],
      createdAt: '2026-09-06T04:00:00.000Z',
      updatedAt: '2026-09-06T04:30:00.000Z',
    },
  ],
};

/** What Settings, Database writes: raw table rows, snake_case, with events. */
const rawDump = {
  app: 'En Diary',
  raw: true,
  entries: [
    {
      id: 9,
      entry_date: '2026-09-05',
      raw_text: 'Salary credited.',
      cleaned_text: null,
      title: null,
      summary: null,
      status: 'saved',
      processing_status: 'idle',
      suggested_titles: '["Payday","A good day"]',
      created_at: '2026-09-05T04:00:00.000Z',
      updated_at: '2026-09-05T04:00:00.000Z',
    },
  ],
  events: [
    {
      id: 1,
      entry_id: 9,
      action: 'salary credited',
      category: 'finance',
      amount: 30000,
      amount_direction: 'received',
      currency: 'INR',
      event_date: '2026-09-05',
      time_value: null,
      time_granularity: 'none',
      period: null,
      source_text: 'Salary credited.',
      is_user_verified: 0,
    },
  ],
};

describe('parseImport', () => {
  it('reads the camelCase export', () => {
    const plan = parseImport(exported);
    expect(plan.error).toBeNull();
    expect(plan.entries).toHaveLength(1);
    expect(plan.entries[0]).toMatchObject({
      entryDate: '2026-09-06',
      rawText: 'Fed the guppy fishes.',
      title: 'Guppy fishes',
      processingStatus: 'ready',
      suggestedTitles: ['Guppy fishes', 'A quiet morning'],
      sourceId: 4,
    });
  });

  it('reads the raw snake_case dump, including its events', () => {
    const plan = parseImport(rawDump);
    expect(plan.error).toBeNull();
    expect(plan.entries[0]).toMatchObject({ entryDate: '2026-09-05', rawText: 'Salary credited.' });
    // suggested_titles arrives as a JSON string in a raw row.
    expect(plan.entries[0].suggestedTitles).toEqual(['Payday', 'A good day']);
    expect(plan.events).toHaveLength(1);
    expect(plan.events[0]).toMatchObject({
      sourceEntryId: 9,
      amount: 30000,
      amountDirection: 'received',
    });
  });

  it('keeps a deleted entry as deleted rather than resurrecting it', () => {
    const plan = parseImport({
      entries: [{ entry_date: '2026-09-01', raw_text: 'gone', status: 'deleted' }],
    });
    expect(plan.entries[0].status).toBe('deleted');
  });

  it('skips a broken row and imports the rest', () => {
    const plan = parseImport({
      entries: [
        { entryDate: '2026-09-01', rawText: 'good' },
        { entryDate: 'not-a-date', rawText: 'bad date' },
        { entryDate: '2026-09-02', rawText: '   ' },
        null,
        'nonsense',
      ],
    });
    expect(plan.entries).toHaveLength(1);
    expect(plan.skipped).toBe(4);
    expect(plan.error).toBeNull();
  });

  it('drops an event whose entry did not survive', () => {
    const plan = parseImport({
      entries: [{ id: 1, entry_date: '2026-09-01', raw_text: 'kept' }],
      events: [
        { entry_id: 1, action: 'a', source_text: 's' },
        { entry_id: 99, action: 'orphan', source_text: 's' },
      ],
    });
    expect(plan.events).toHaveLength(1);
    expect(plan.events[0].action).toBe('a');
    expect(plan.skipped).toBe(1);
  });

  it('refuses a direction that has no amount behind it', () => {
    const plan = parseImport({
      entries: [{ id: 1, entry_date: '2026-09-01', raw_text: 'x' }],
      events: [{ entry_id: 1, action: 'a', source_text: 's', amount: null, amount_direction: 'spent' }],
    });
    expect(plan.events[0].amountDirection).toBeNull();
  });

  it('refuses a direction the CHECK would not accept', () => {
    const plan = parseImport({
      entries: [{ id: 1, entry_date: '2026-09-01', raw_text: 'x' }],
      events: [{ entry_id: 1, action: 'a', source_text: 's', amount: 10, amount_direction: 'refunded' }],
    });
    expect(plan.events[0].amountDirection).toBeNull();
  });

  it('falls back to a sane status rather than writing one the CHECK rejects', () => {
    const plan = parseImport({
      entries: [{ entry_date: '2026-09-01', raw_text: 'x', status: 'weird', processing_status: 'odd' }],
    });
    expect(plan.entries[0].status).toBe('saved');
    expect(plan.entries[0].processingStatus).toBe('idle');
  });

  it('explains itself on input that is not an export', () => {
    expect(parseImport(null).error).toBe('That file is not an En Diary export.');
    expect(parseImport({ app: 'En Diary' }).error).toBe('That file has no entries in it.');
    expect(parseImport({ entries: [] }).error).toBe('No readable entries in that file.');
    expect(parseImport({ entries: ['junk'] }).error).toBe('No readable entries in that file.');
  });

  it('never throws, whatever it is handed', () => {
    for (const input of [undefined, 0, '', [], { entries: {} }, { entries: [undefined] }]) {
      expect(() => parseImport(input)).not.toThrow();
    }
  });
});

describe('entryKey', () => {
  it('matches the same entry across two databases', () => {
    expect(entryKey('2026-09-06', 'Fed the fish.')).toBe(entryKey('2026-09-06', '  Fed the fish.  '));
  });

  it('separates different days with the same words', () => {
    expect(entryKey('2026-09-06', 'Same')).not.toBe(entryKey('2026-09-07', 'Same'));
  });
});

describe('expense category', () => {
  it('keeps a purpose the export recorded and drops one it does not know', () => {
    const plan = parseImport({
      app: 'En Diary',
      raw: true,
      entries: [
        { id: 1, entry_date: '2026-09-06', raw_text: 'x', created_at: 'c', updated_at: 'u' },
      ],
      events: [
        { entry_id: 1, action: 'a', source_text: 's', amount: 450, expense_category: 'fuel' },
        { entry_id: 1, action: 'b', source_text: 's', amount: 60, expense_category: 'nonsense' },
        { entry_id: 1, action: 'c', source_text: 's', amount: 20 },
        { entry_id: 1, action: 'd', source_text: 's', amount: null, expense_category: 'fuel' },
      ],
    });
    expect(plan.events[0].expenseCategory).toBe('fuel');
    expect(plan.events[1].expenseCategory).toBeNull();
    expect(plan.events[2].expenseCategory).toBeNull();
    // A purpose with no amount is not spending, so it is not carried either.
    expect(plan.events[3].expenseCategory).toBeNull();
  });
});
