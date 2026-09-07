import { describeOutcome } from '@/services/import/json';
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

/**
 * `events` carries CHECK constraints on category, time_granularity and
 * period. Every one of these used to pass the file's own string through, so a
 * single odd value raised a constraint error inside the insert loop - after
 * earlier entries had been written, with no count and no way to tell which
 * row did it. Narrowing here is what makes the restore total.
 */
describe('an event is narrowed to what the schema accepts', () => {
  const withEvent = (event: Record<string, unknown>) =>
    parseImport({
      entries: [{ id: 1, entry_date: '2026-09-06', raw_text: 'x' }],
      events: [{ entry_id: 1, action: 'a', source_text: 's', ...event }],
    }).events[0];

  it('replaces a category the CHECK would reject', () => {
    expect(withEvent({ category: 'Finance' }).category).toBe('finance');
    expect(withEvent({ category: 'groceries' }).category).toBe('other');
    expect(withEvent({ category: null }).category).toBe('other');
    expect(withEvent({}).category).toBe('other');
  });

  it('replaces a time granularity the CHECK would reject', () => {
    expect(withEvent({ time_granularity: 'roughly' }).timeGranularity).toBe('none');
    expect(withEvent({ time_granularity: 'exact', time_value: '18:40' }).timeGranularity).toBe(
      'exact',
    );
  });

  it('replaces a period the CHECK would reject', () => {
    expect(withEvent({ time_granularity: 'period', period: 'teatime' }).period).toBeNull();
    expect(withEvent({ time_granularity: 'period', period: 'Evening' }).period).toBe('evening');
  });

  it('never keeps a precision with nothing behind it', () => {
    // Claimed exact, no clock: falls back to whatever is really there.
    const noClock = withEvent({ time_granularity: 'exact', time_value: null, period: 'morning' });
    expect(noClock).toMatchObject({ timeGranularity: 'period', period: 'morning', timeValue: null });

    const nothing = withEvent({ time_granularity: 'exact', time_value: null });
    expect(nothing).toMatchObject({ timeGranularity: 'none', period: null, timeValue: null });

    // Claimed a part of the day, named none.
    expect(withEvent({ time_granularity: 'period' }).timeGranularity).toBe('none');

    // A clock on a row that says the time was never stated is not a clock.
    expect(withEvent({ time_granularity: 'none', time_value: '18:40' }).timeValue).toBeNull();
  });

  it('refuses a negative amount rather than letting it into a total', () => {
    // Direction is its own column. A minus sign would be summed at face value.
    expect(withEvent({ amount: -500 }).amount).toBeNull();
    expect(withEvent({ amount: 0 }).amount).toBe(0);
  });

  it('narrows an entity type and keeps the name that travels', () => {
    expect(withEvent({ entity_name: 'Amma', entity_type: 'person' })).toMatchObject({
      entityName: 'Amma',
      entityType: 'person',
    });
    // Ids are not portable between databases, so the name is what is carried
    // and the type only decides how it resolves.
    expect(withEvent({ entity_name: 'Amma', entity_type: 'deity' }).entityType).toBe('object');
    expect(withEvent({ entity_name: null }).entityName).toBeNull();
  });
});

/**
 * Every money query in Insights filters on currency = 'INR'. An amount with a
 * null currency was therefore counted by Day detail, which accepts null, and
 * by nothing else - two screens disagreeing about one rupee. Migration 009
 * repaired the rows already on file; nothing stopped an import putting them
 * straight back.
 */
describe('an imported amount always carries the currency', () => {
  const currencyOf = (event: Record<string, unknown>) =>
    parseImport({
      entries: [{ id: 1, entry_date: '2026-09-06', raw_text: 'x' }],
      events: [{ entry_id: 1, action: 'a', source_text: 's', ...event }],
    }).events[0].currency;

  it('stamps rupees on any amount, however the file left it', () => {
    expect(currencyOf({ amount: 450 })).toBe('INR');
    expect(currencyOf({ amount: 450, currency: null })).toBe('INR');
    // Single-currency app: a foreign currency in the file is not a total this
    // app can add up, and 'INR' is the only thing an amount here ever means.
    expect(currencyOf({ amount: 450, currency: 'USD' })).toBe('INR');
  });

  it('leaves a row with no amount with no currency', () => {
    expect(currencyOf({ amount: null, currency: 'INR' })).toBeNull();
    expect(currencyOf({})).toBeNull();
  });
});

/**
 * `event_date` is what every Insights range filters on. It used to fall
 * through to '' when the file's value was not a date - which satisfies NOT
 * NULL, matches no BETWEEN that exists, and leaves an event that is counted as
 * restored and visible nowhere. Migration 008 exists because of that value.
 */
describe('an event date is a date or it is the entry it belongs to', () => {
  const plan = parseImport({
    entries: [
      { id: 1, entry_date: '2026-09-06', raw_text: 'a' },
      { id: 2, entry_date: '2026-08-14', raw_text: 'b' },
    ],
    events: [
      { entry_id: 1, action: 'dated', source_text: 's', event_date: '2026-09-01' },
      { entry_id: 1, action: 'the 12th', source_text: 's', event_date: '12th' },
      { entry_id: 1, action: 'empty', source_text: 's', event_date: '' },
      { entry_id: 2, action: 'missing', source_text: 's' },
    ],
  });

  it('keeps a real date the writer gave', () => {
    expect(plan.events[0].eventDate).toBe('2026-09-01');
  });

  it('falls back to the entry own day, never to a blank', () => {
    expect(plan.events[1].eventDate).toBe('2026-09-06');
    expect(plan.events[2].eventDate).toBe('2026-09-06');
    expect(plan.events[3].eventDate).toBe('2026-08-14');
  });

  it('leaves every event on a day a range can find', () => {
    for (const event of plan.events) {
      expect(event.eventDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    }
  });
});

/**
 * An export with no events cannot restore them, so its entries must not come
 * back saying `ready`: they looked summarized while having no events at all,
 * so Insights stayed empty and Sync - which only picks up idle and failed -
 * agreed there was nothing to do.
 */
describe('carriesEvents', () => {
  it('is false for a file with no events array', () => {
    expect(parseImport({ entries: [{ entry_date: '2026-09-06', raw_text: 'x' }] }).carriesEvents)
      .toBe(false);
  });

  it('is true for a file that has one, even an empty one', () => {
    expect(
      parseImport({ entries: [{ entry_date: '2026-09-06', raw_text: 'x' }], events: [] })
        .carriesEvents,
    ).toBe(true);
  });
});

/**
 * The shape `exportEntriesToJson` actually writes at version 2: `listEntries`
 * rows and `listAllEvents` rows, both camelCase, straight out of the mappers.
 *
 * Written out by hand rather than generated, because the failure this guards
 * against is a FIELD NAME drifting apart between the two files - which no
 * amount of type checking on either side alone would catch, since the export
 * writes `unknown`-shaped JSON and the import reads it back.
 */
const exportedV2 = {
  app: 'En Diary',
  version: 2,
  exportedAt: '2026-09-07T10:00:00.000Z',
  entries: [
    {
      id: 12,
      entryDate: '2026-09-06',
      rawText: 'Amma made dinner. Gave Amma 500 for the vegetables.',
      cleanedText: 'Amma made dinner. Gave Amma 500 for the vegetables.',
      title: 'Dinner with Amma',
      summary: 'Amma cooked; the writer gave her 500 for vegetables.',
      status: 'saved',
      processingStatus: 'ready',
      processingAttempts: 0,
      processingError: null,
      suggestedTitles: ['Dinner with Amma', 'A quiet evening'],
      createdAt: '2026-09-06T14:00:00.000Z',
      updatedAt: '2026-09-06T14:30:00.000Z',
    },
  ],
  events: [
    {
      id: 40,
      entryId: 12,
      entityId: 3,
      entityName: 'Amma',
      entityType: 'person',
      action: 'made dinner',
      category: 'family',
      amount: null,
      amountDirection: null,
      expenseCategory: null,
      currency: null,
      eventDate: '2026-09-06',
      timeValue: null,
      timeGranularity: 'period',
      period: 'evening',
      sourceText: 'Amma made dinner.',
      isUserVerified: false,
    },
    {
      id: 41,
      entryId: 12,
      entityId: 3,
      entityName: 'Amma',
      entityType: 'person',
      action: 'gave money for vegetables',
      category: 'finance',
      amount: 500,
      amountDirection: 'spent',
      expenseCategory: 'groceries',
      currency: 'INR',
      eventDate: '2026-09-06',
      timeValue: null,
      timeGranularity: 'none',
      period: null,
      sourceText: 'Gave Amma 500 for the vegetables.',
      isUserVerified: true,
    },
  ],
};

/**
 * Export used to write entries alone, so restoring from it brought back the
 * writing and none of the structure - and left the entries saying `ready`, so
 * Insights was empty and Sync agreed there was nothing to do. This is the
 * assertion that the backup is a real one.
 */
describe('an export round-trips through the importer', () => {
  const plan = parseImport(exportedV2);

  it('loses no entry', () => {
    expect(plan.error).toBeNull();
    expect(plan.skipped).toBe(0);
    expect(plan.entries).toHaveLength(1);
    expect(plan.entries[0]).toMatchObject({
      entryDate: '2026-09-06',
      title: 'Dinner with Amma',
      summary: 'Amma cooked; the writer gave her 500 for vegetables.',
      status: 'saved',
      processingStatus: 'ready',
      suggestedTitles: ['Dinner with Amma', 'A quiet evening'],
      sourceId: 12,
    });
  });

  it('loses no event, and reads every field name the export writes', () => {
    expect(plan.carriesEvents).toBe(true);
    expect(plan.events).toHaveLength(2);

    expect(plan.events[0]).toMatchObject({
      sourceEntryId: 12,
      action: 'made dinner',
      category: 'family',
      // The precision survives exactly: an evening stays an evening, and it
      // does not acquire a clock on the way through.
      timeGranularity: 'period',
      period: 'evening',
      timeValue: null,
      amount: null,
      currency: null,
      entityName: 'Amma',
      entityType: 'person',
      isUserVerified: false,
    });

    expect(plan.events[1]).toMatchObject({
      sourceEntryId: 12,
      action: 'gave money for vegetables',
      category: 'finance',
      amount: 500,
      amountDirection: 'spent',
      expenseCategory: 'groceries',
      currency: 'INR',
      eventDate: '2026-09-06',
      entityName: 'Amma',
      entityType: 'person',
      // A hand correction must survive a backup, or reprocessing after a
      // restore silently undoes it.
      isUserVerified: true,
    });
  });

  it('keeps the entity name, which is what makes an id portable', () => {
    // entityId 3 belongs to the database that issued it. The name is resolved
    // again on the way in; without it, Insights' top entities come back empty.
    for (const event of plan.events) {
      expect(event.entityName).toBe('Amma');
    }
  });
});

describe('describeOutcome', () => {
  const none = { imported: 0, duplicates: 0, inTrash: 0, unreadable: 0, events: 0 };

  it('says what happened', () => {
    expect(describeOutcome({ ...none, imported: 4, events: 26 })).toBe(
      '4 entries added, 26 events restored.',
    );
    expect(describeOutcome({ ...none, imported: 1 })).toBe('1 entry added.');
  });

  /**
   * An entry that is already here but in the trash is not re-added - the user
   * deleted it, and an import must not undo that. It used to be counted with
   * the ordinary duplicates, so the message read "4 already here and left
   * alone" while the timeline stayed empty: an import that appeared to have
   * found everything and changed nothing visible. On the screen someone opens
   * when they think their diary is gone, that is the worst possible wording.
   */
  it('sends the user to the trash rather than saying everything is fine', () => {
    const text = describeOutcome({ ...none, inTrash: 4 });
    expect(text).toContain('in the trash');
    expect(text).toContain('Settings, Trash');
    expect(text).not.toContain('already here and left alone');
  });

  it('counts a trashed entry apart from a live duplicate', () => {
    const text = describeOutcome({ ...none, duplicates: 2, inTrash: 1 });
    expect(text).toContain('2 already here and left alone');
    expect(text).toContain('1 entry is already here but in the trash');
  });

  it('says nothing about the trash when nothing is in it', () => {
    expect(describeOutcome({ ...none, imported: 2, duplicates: 1 })).not.toContain('trash');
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
