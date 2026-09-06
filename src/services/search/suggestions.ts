import type { EntityType } from '@/constants/categories';

/**
 * The Ask screen's starting point. Everything here is built from names the
 * user has actually written about, because a suggestion the diary cannot
 * answer is worse than no suggestion: it teaches the user that asking does
 * not work. Nothing on this list is invented.
 *
 * Pure and deterministic, so it is tested rather than trusted.
 */

export const SUGGESTION_KINDS = ['people', 'places', 'spending', 'dates'] as const;
export type SuggestionKind = (typeof SUGGESTION_KINDS)[number];

export const KIND_META: Record<SuggestionKind, { label: string; icon: string }> = {
  people: { label: 'People', icon: 'account-outline' },
  places: { label: 'Places', icon: 'map-marker-outline' },
  spending: { label: 'Spending', icon: 'currency-inr' },
  dates: { label: 'Dates', icon: 'calendar-outline' },
};

export type Suggestion = {
  kind: SuggestionKind;
  /** Asked verbatim when tapped, so it must read as a real question. */
  question: string;
};

export type SuggestionInput = {
  entities: { name: string; type: EntityType }[];
  tags: string[];
};

/** Two per kind is enough to show the shape without becoming a menu. */
const PER_KIND = 2;

/**
 * Questions that need no vocabulary at all. Dates and spending are answerable
 * from the entries themselves, so these are offered even on day one - unlike
 * a person or a place, which needs a name the user has already written.
 */
const ALWAYS: Record<'spending' | 'dates', string[]> = {
  spending: ['How much did I spend last month?', 'What did I spend on this week?'],
  dates: ['What did I do last week?', 'What happened last month?'],
};

function peopleQuestions(input: SuggestionInput): string[] {
  return input.entities
    .filter((entity) => entity.type === 'person')
    .slice(0, PER_KIND)
    .map((entity) => `When did I last see ${entity.name}?`);
}

function placeQuestions(input: SuggestionInput): string[] {
  return input.entities
    .filter((entity) => entity.type === 'place')
    .slice(0, PER_KIND)
    .map((entity) => `When was I last at ${entity.name}?`);
}

function spendingQuestions(input: SuggestionInput): string[] {
  // A tag the user really writes makes the question concrete. Where there is
  // none, the generic form still counts real rows, so it is never a dead end.
  const tagged = input.tags.slice(0, 1).map((tag) => `How much did I spend on ${tag}?`);
  return [...tagged, ...ALWAYS.spending].slice(0, PER_KIND);
}

function dateQuestions(): string[] {
  return ALWAYS.dates.slice(0, PER_KIND);
}

function questionsFor(kind: SuggestionKind, input: SuggestionInput): string[] {
  switch (kind) {
    case 'people':
      return peopleQuestions(input);
    case 'places':
      return placeQuestions(input);
    case 'spending':
      return spendingQuestions(input);
    case 'dates':
      return dateQuestions();
  }
}

/** Every suggestion for one chip. Empty when the user has no such names yet. */
export function suggestionsForKind(kind: SuggestionKind, input: SuggestionInput): Suggestion[] {
  return questionsFor(kind, input).map((question) => ({ kind, question }));
}

/**
 * The default list: one from each kind that has anything, in a fixed order,
 * then a second round. Round-robin rather than grouped, so a user with eleven
 * people does not get a screen of nothing but people.
 */
export function buildSuggestions(input: SuggestionInput, limit = 4): Suggestion[] {
  const byKind = SUGGESTION_KINDS.map((kind) => suggestionsForKind(kind, input));
  const out: Suggestion[] = [];

  for (let round = 0; round < PER_KIND && out.length < limit; round += 1) {
    for (const list of byKind) {
      if (out.length >= limit) break;
      const next = list[round];
      if (next) out.push(next);
    }
  }

  return out;
}

/** Which chips are worth showing: a chip that leads to nothing is not. */
export function availableKinds(input: SuggestionInput): SuggestionKind[] {
  return SUGGESTION_KINDS.filter((kind) => suggestionsForKind(kind, input).length > 0);
}
