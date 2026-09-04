import { toMatchQuery } from '@/services/search/fts';

describe('toMatchQuery', () => {
  it('drops question scaffolding and keeps the content words', () => {
    expect(toMatchQuery('what did I do with the bike')).toBe('"bike"');
  });

  it('keeps every distinct content word', () => {
    expect(toMatchQuery('bike service at Anna Nagar')).toBe(
      '"bike" AND "service" AND "anna" AND "nagar"',
    );
  });

  it('does not repeat a word written twice', () => {
    expect(toMatchQuery('bike bike service')).toBe('"bike" AND "service"');
  });

  it('abstains when only scaffolding is left', () => {
    expect(toMatchQuery('what did I do')).toBeNull();
    expect(toMatchQuery('   ')).toBeNull();
  });

  it('quotes terms so FTS5 syntax in the question cannot leak through', () => {
    // Unquoted, `*` is an operator and `"` would end a phrase. `and` never
    // survives that far - it is a stopword before it can be an operator.
    expect(toMatchQuery('bike AND * "service"')).toBe('"bike" AND "service"');
  });
});
