import {
  addDays,
  endOfMonth,
  endOfWeek,
  endOfYear,
  format,
  parse,
  startOfMonth,
  startOfWeek,
  startOfYear,
  subMonths,
  subWeeks,
  subYears,
} from 'date-fns';

import { CATEGORIES, type Category } from '@/constants/categories';
import { fromLocalDate, toLocalDate, type LocalDate } from '@/lib/date';

/**
 * Tier 1 of retrieval: a question is either understood exactly or handed on.
 * There is no third behaviour. A confident wrong match is worse than an
 * escalation, so everything here abstains rather than guesses.
 *
 * Pure on purpose - no SQL, no network, no React. The vocabulary is passed
 * in, which is what makes this testable without a database.
 */

export type EntityCandidate = { id: number; name: string };

export type Vocabulary = {
  entities: { id: number; name: string; aliases: string[] }[];
  tags: string[];
};

export type DateRange = { start: LocalDate; end: LocalDate; label: string };

export type Intent = 'count' | 'sum' | 'last' | 'list' | 'time';

export type StructuredQuery = {
  intent: Intent;
  entity: EntityCandidate | null;
  category: Category | null;
  tag: string | null;
  range: DateRange | null;
};

export type ParseResult =
  /** One unambiguous reading. Tier 1 can answer this from SQL. */
  | { kind: 'resolved'; query: StructuredQuery }
  /** Several entities answer to the same words. Ask, never guess. */
  | { kind: 'ambiguous'; surface: string; candidates: EntityCandidate[] }
  /** Tier 2 and above get it, and the reason goes in the escalation log. */
  | { kind: 'unresolved'; reason: string };

const MONTHS = [
  'january',
  'february',
  'march',
  'april',
  'may',
  'june',
  'july',
  'august',
  'september',
  'october',
  'november',
  'december',
];

const WEEK_OPTIONS = { weekStartsOn: 1 as const };

function normalize(question: string): string {
  return question
    .toLowerCase()
    .replace(/[?!.,]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function words(text: string): string[] {
  return text.split(' ').filter(Boolean);
}

/** Whole-word containment, so "may" inside "maybe" is not a month. */
function contains(haystack: string[], needle: string): boolean {
  const parts = words(needle);
  if (parts.length === 0) return false;
  for (let index = 0; index + parts.length <= haystack.length; index += 1) {
    if (parts.every((part, offset) => haystack[index + offset] === part)) return true;
  }
  return false;
}

function makeRange(start: Date, end: Date, label: string): DateRange {
  return { start: toLocalDate(start), end: toLocalDate(end), label };
}

/**
 * Only the expressions a person actually writes in a diary question. Anything
 * outside this list is left to a higher tier rather than approximated.
 */
export function parseDateRange(text: string, today: LocalDate): DateRange | null {
  const now = fromLocalDate(today);
  const tokens = words(text);

  if (contains(tokens, 'today')) return makeRange(now, now, 'today');
  if (contains(tokens, 'yesterday')) {
    const day = addDays(now, -1);
    return makeRange(day, day, 'yesterday');
  }
  if (contains(tokens, 'this week')) {
    return makeRange(startOfWeek(now, WEEK_OPTIONS), endOfWeek(now, WEEK_OPTIONS), 'this week');
  }
  if (contains(tokens, 'last week')) {
    const previous = subWeeks(now, 1);
    return makeRange(
      startOfWeek(previous, WEEK_OPTIONS),
      endOfWeek(previous, WEEK_OPTIONS),
      'last week',
    );
  }
  if (contains(tokens, 'this month')) {
    return makeRange(startOfMonth(now), endOfMonth(now), 'this month');
  }
  if (contains(tokens, 'last month')) {
    const previous = subMonths(now, 1);
    return makeRange(startOfMonth(previous), endOfMonth(previous), 'last month');
  }
  if (contains(tokens, 'this year')) {
    return makeRange(startOfYear(now), endOfYear(now), 'this year');
  }
  if (contains(tokens, 'last year')) {
    const previous = subYears(now, 1);
    return makeRange(startOfYear(previous), endOfYear(previous), 'last year');
  }

  const lastDays = text.match(/last (\d{1,3}) days/);
  if (lastDays) {
    const count = Number(lastDays[1]);
    return makeRange(addDays(now, -(count - 1)), now, `the last ${count} days`);
  }

  const onDate = text.match(/\b(\d{4})-(\d{2})-(\d{2})\b/);
  if (onDate) {
    const day = parse(onDate[0], 'yyyy-MM-dd', now);
    return makeRange(day, day, format(day, 'd MMM yyyy'));
  }

  // "in august", "in august 2025". A bare month means the most recent one
  // that has already happened - a diary has no entries in the future.
  const month = MONTHS.findIndex((name) => contains(tokens, name));
  if (month >= 0) {
    const yearMatch = text.match(/\b(20\d{2})\b/);
    const year = yearMatch
      ? Number(yearMatch[1])
      : month > now.getMonth()
        ? now.getFullYear() - 1
        : now.getFullYear();
    const start = new Date(year, month, 1);
    return makeRange(start, endOfMonth(start), format(start, 'MMMM yyyy'));
  }

  return null;
}

function parseIntent(text: string): Intent | null {
  // Before 'list', or "at what time" reads as "what" and gets answered
  // with a count of entries instead of a time.
  if (/\b(what|which) time\b|\bhow (early|late)\b/.test(text)) return 'time';
  if (/\bhow much\b.*\b(spend|spent|cost|costs|pay|paid)\b/.test(text)) return 'sum';
  if (/\b(total|altogether)\b.*\b(spend|spent|cost)\b/.test(text)) return 'sum';
  if (/\bhow (many|often)\b/.test(text)) return 'count';
  if (/\b(last time|most recent|most recently)\b/.test(text)) return 'last';
  if (/\bwhen (did|was|do)\b/.test(text)) return 'last';
  if (/\b(what|show|list|which|find)\b/.test(text)) return 'list';
  return null;
}

function findCategory(tokens: string[]): Category | null {
  return CATEGORIES.find((category) => contains(tokens, category)) ?? null;
}

function findTag(tokens: string[], tags: string[]): string | null {
  // Longest first, so "bike service" wins over "bike" when both are tags.
  const sorted = [...tags].sort((a, b) => b.length - a.length);
  return sorted.find((tag) => contains(tokens, tag.toLowerCase())) ?? null;
}

type EntityMatch = { surface: string; candidates: EntityCandidate[] };

function findEntity(tokens: string[], vocabulary: Vocabulary): EntityMatch | null {
  const hits = new Map<string, Map<number, string>>();

  for (const entity of vocabulary.entities) {
    for (const surface of [entity.name, ...entity.aliases]) {
      const form = surface.toLowerCase().trim();
      if (!form || !contains(tokens, form)) continue;
      const bucket = hits.get(form) ?? new Map<number, string>();
      bucket.set(entity.id, entity.name);
      hits.set(form, bucket);
    }
  }

  if (hits.size === 0) return null;

  // The longest surface form is the most specific reading: "ravi kumar" beats
  // "ravi" when the question contained both.
  const [surface, bucket] = [...hits.entries()].sort((a, b) => b[0].length - a[0].length)[0];
  return {
    surface,
    candidates: [...bucket.entries()].map(([id, name]) => ({ id, name })),
  };
}

/**
 * The three outcomes are the whole contract: resolved, ambiguous, unresolved.
 * `today` is passed in rather than read from the clock, so the same question
 * always parses the same way in a test.
 */
export function parseQuestion(
  question: string,
  vocabulary: Vocabulary,
  today: LocalDate,
): ParseResult {
  const text = normalize(question);
  if (text.length === 0) return { kind: 'unresolved', reason: 'empty question' };

  // Sentiment, comparison and open questions belong to the higher tiers.
  // Rules own dates, entities, aggregations and categories, and nothing else.
  if (/\b(why|feel|feeling|felt|mood|happier|sadder|better|worse|compare|compared)\b/.test(text)) {
    return { kind: 'unresolved', reason: 'asks about feeling, cause or comparison' };
  }

  const tokens = words(text);
  const entity = findEntity(tokens, vocabulary);

  if (entity && entity.candidates.length > 1) {
    return { kind: 'ambiguous', surface: entity.surface, candidates: entity.candidates };
  }

  const category = findCategory(tokens);
  const tag = findTag(tokens, vocabulary.tags);
  const range = parseDateRange(text, today);
  const intent = parseIntent(text);

  const hasSubject = Boolean(entity || category || tag);
  if (!hasSubject && !range) {
    return { kind: 'unresolved', reason: 'no entity, tag, category or date recognised' };
  }
  if (!intent) {
    return { kind: 'unresolved', reason: 'no recognised question form' };
  }

  return {
    kind: 'resolved',
    query: {
      intent,
      entity: entity ? entity.candidates[0] : null,
      category,
      tag,
      range,
    },
  };
}
