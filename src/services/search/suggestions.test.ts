import {
  availableKinds,
  buildSuggestions,
  suggestionsForKind,
  type SuggestionInput,
} from '@/services/search/suggestions';

const empty: SuggestionInput = { entities: [], tags: [] };

const populated: SuggestionInput = {
  entities: [
    { name: 'Appa', type: 'person' },
    { name: 'Amma', type: 'person' },
    { name: 'Ravi', type: 'person' },
    { name: 'Office', type: 'place' },
    { name: 'Bike', type: 'vehicle' },
  ],
  tags: ['food', 'recharge'],
};

describe('suggestionsForKind', () => {
  it('builds people questions from names the user has written', () => {
    expect(suggestionsForKind('people', populated).map((s) => s.question)).toEqual([
      'When did I last see Appa?',
      'When did I last see Amma?',
    ]);
  });

  it('offers no people when none have been written about', () => {
    expect(suggestionsForKind('people', empty)).toEqual([]);
  });

  it('offers no places when none have been written about', () => {
    expect(suggestionsForKind('places', empty)).toEqual([]);
  });

  it('never suggests an entity of an unrelated type', () => {
    const questions = suggestionsForKind('places', populated).map((s) => s.question);
    expect(questions).toEqual(['When was I last at Office?']);
    expect(questions.join(' ')).not.toContain('Bike');
  });

  it('answers dates and spending even with no vocabulary at all', () => {
    expect(suggestionsForKind('dates', empty).length).toBeGreaterThan(0);
    expect(suggestionsForKind('spending', empty).length).toBeGreaterThan(0);
  });

  it('uses a real tag in a spending question when there is one', () => {
    expect(suggestionsForKind('spending', populated)[0].question).toBe(
      'How much did I spend on food?',
    );
  });
});

describe('buildSuggestions', () => {
  it('round-robins across kinds rather than grouping them', () => {
    expect(buildSuggestions(populated, 4).map((s) => s.kind)).toEqual([
      'people',
      'places',
      'spending',
      'dates',
    ]);
  });

  it('honours the limit', () => {
    expect(buildSuggestions(populated, 2)).toHaveLength(2);
  });

  it('falls back to what is answerable on an empty diary', () => {
    const kinds = buildSuggestions(empty, 4).map((s) => s.kind);
    expect(kinds).not.toContain('people');
    expect(kinds).not.toContain('places');
    expect(kinds.length).toBeGreaterThan(0);
  });

  it('is deterministic for the same input', () => {
    expect(buildSuggestions(populated)).toEqual(buildSuggestions(populated));
  });
});

describe('availableKinds', () => {
  it('hides chips that would lead to nothing', () => {
    expect(availableKinds(empty)).toEqual(['spending', 'dates']);
  });

  it('shows every chip once there are people and places', () => {
    expect(availableKinds(populated)).toEqual(['people', 'places', 'spending', 'dates']);
  });
});
