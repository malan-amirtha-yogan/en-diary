import { parseQuestion, type Vocabulary } from '@/services/search/parser';

// A fixed today, so a relative date means the same thing in a year's time.
const TODAY = '2026-09-02';

const VOCABULARY: Vocabulary = {
  entities: [
    { id: 1, name: 'the bike', aliases: ['bike', 'my bike'] },
    { id: 2, name: 'Amma', aliases: ['amma'] },
    { id: 3, name: 'Ravi Kumar', aliases: ['ravi', 'ravi kumar'] },
    { id: 4, name: 'Ravi Shankar', aliases: ['ravi', 'ravi shankar'] },
  ],
  tags: ['bike service', 'walk', 'coffee'],
};

function parse(question: string) {
  return parseQuestion(question, VOCABULARY, TODAY);
}

describe('abstention', () => {
  it('escalates a question with nothing it recognises', () => {
    const result = parse('what should I do about the thing');
    expect(result.kind).toBe('unresolved');
  });

  it('escalates an empty question', () => {
    expect(parse('   ').kind).toBe('unresolved');
  });

  it('escalates sentiment, which rules must never answer', () => {
    expect(parse('how did I feel about the bike last month').kind).toBe('unresolved');
    expect(parse('why did I spend so much on the bike').kind).toBe('unresolved');
  });

  it('escalates comparison', () => {
    expect(parse('was last month better than this month').kind).toBe('unresolved');
  });

  it('escalates a subject with no recognised question form', () => {
    expect(parse('the bike').kind).toBe('unresolved');
  });
});

describe('ambiguity', () => {
  it('asks rather than guessing when one name fits two entities', () => {
    const result = parse('when did I last see ravi');
    expect(result.kind).toBe('ambiguous');
    if (result.kind !== 'ambiguous') return;
    expect(result.surface).toBe('ravi');
    expect(result.candidates.map((candidate) => candidate.name).sort()).toEqual([
      'Ravi Kumar',
      'Ravi Shankar',
    ]);
  });

  it('resolves when the fuller name is written', () => {
    const result = parse('when did I last see ravi kumar');
    expect(result.kind).toBe('resolved');
    if (result.kind !== 'resolved') return;
    expect(result.query.entity).toEqual({ id: 3, name: 'Ravi Kumar' });
  });
});

describe('intent', () => {
  it('reads a spending question as a sum', () => {
    const result = parse('how much did I spend on the bike last month');
    expect(result.kind).toBe('resolved');
    if (result.kind !== 'resolved') return;
    expect(result.query.intent).toBe('sum');
    expect(result.query.entity?.id).toBe(1);
  });

  it('reads a frequency question as a count', () => {
    const result = parse('how many times did I walk this week');
    expect(result.kind).toBe('resolved');
    if (result.kind !== 'resolved') return;
    expect(result.query.intent).toBe('count');
    expect(result.query.tag).toBe('walk');
  });

  it('reads a recency question as last', () => {
    const result = parse('when did I last take the bike');
    expect(result.kind).toBe('resolved');
    if (result.kind !== 'resolved') return;
    expect(result.query.intent).toBe('last');
  });

  it('reads a clock question as a time, not a list', () => {
    // "At what time" contains "what". Read as a list it answers with a count
    // of entries, which is not what was asked.
    const result = parse('at what time did I reach amma');
    expect(result.kind).toBe('resolved');
    if (result.kind !== 'resolved') return;
    expect(result.query.intent).toBe('time');
  });

  it('reads a browse question as a list', () => {
    const result = parse('show me everything about amma in august');
    expect(result.kind).toBe('resolved');
    if (result.kind !== 'resolved') return;
    expect(result.query.intent).toBe('list');
    expect(result.query.entity?.id).toBe(2);
  });
});

describe('categories and tags', () => {
  it('picks up a category by name', () => {
    const result = parse('what happened in maintenance last week');
    expect(result.kind).toBe('resolved');
    if (result.kind !== 'resolved') return;
    expect(result.query.category).toBe('maintenance');
  });

  it('prefers the longer tag when both match', () => {
    const result = parse('how many bike service entries this year');
    expect(result.kind).toBe('resolved');
    if (result.kind !== 'resolved') return;
    expect(result.query.tag).toBe('bike service');
  });
});

describe('dates', () => {
  const range = (question: string) => {
    const result = parse(question);
    if (result.kind !== 'resolved') throw new Error(`expected resolved, got ${result.kind}`);
    return result.query.range;
  };

  it('resolves today and yesterday', () => {
    expect(range('what did I do today')).toMatchObject({ start: TODAY, end: TODAY });
    expect(range('what did I do yesterday')).toMatchObject({
      start: '2026-09-01',
      end: '2026-09-01',
    });
  });

  it('resolves this week as Monday to Sunday', () => {
    expect(range('what did I do this week')).toMatchObject({
      start: '2026-08-31',
      end: '2026-09-06',
    });
  });

  it('resolves last month to whole calendar months', () => {
    expect(range('what did I do last month')).toMatchObject({
      start: '2026-08-01',
      end: '2026-08-31',
    });
  });

  it('resolves a bare month to the most recent one already past', () => {
    // September is the current month, so "in march" means this year's March.
    expect(range('what did I do in march')).toMatchObject({
      start: '2026-03-01',
      end: '2026-03-31',
    });
    // December has not happened yet this year, so it means last year's.
    expect(range('what did I do in december')).toMatchObject({
      start: '2025-12-01',
      end: '2025-12-31',
    });
  });

  it('honours an explicit year', () => {
    expect(range('what did I do in august 2024')).toMatchObject({
      start: '2024-08-01',
      end: '2024-08-31',
    });
  });

  it('resolves a rolling window', () => {
    expect(range('what did I do in the last 7 days')).toMatchObject({
      start: '2026-08-27',
      end: TODAY,
    });
  });

  it('does not read a month out of a word that merely contains one', () => {
    // "maybe" contains "may"; whole-word matching is what keeps it out.
    const result = parse('what did I maybe do with the bike');
    if (result.kind !== 'resolved') throw new Error('expected resolved');
    expect(result.query.range).toBeNull();
  });
});
