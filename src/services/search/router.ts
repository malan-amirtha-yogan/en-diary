import { listVocabularyEntities } from '@/db/repositories/entities';
import { appendEscalation } from '@/db/repositories/escalations';
import { listTagNames } from '@/db/repositories/tags';
import { toLocalDate } from '@/lib/date';
import { synthesizeAnswer, understandQuestion } from '@/services/ai/answer';
import { answerFromFts } from '@/services/search/fts';
import { findRelevantEntries } from '@/services/search/semantic';
import { parseQuestion, type EntityCandidate, type StructuredQuery } from '@/services/search/parser';
import { answerFromSql } from '@/services/search/sql';
import type { Answer } from '@/types/answer';

/**
 * The four tiers, in order, and a question only ever moves up when the tier
 * below it declines. Nothing here calls a model to phrase something SQL can
 * phrase itself.
 *
 *   1. parse -> SQL -> format string      offline, cannot fabricate
 *   2. FTS5 keyword match -> snippets     offline
 *   3. semantic search -> synthesis       network, entries leave the phone
 *   4. model reads the question -> SQL    network, only the question leaves
 */

export type AskResult =
  | { kind: 'answer'; answer: Answer }
  /** One tap decides it. Never resolved by guessing, and never by a model. */
  | { kind: 'ambiguous'; question: string; surface: string; candidates: EntityCandidate[] }
  | { kind: 'unanswered'; reason: string };

export async function loadVocabulary() {
  const [entities, tags] = await Promise.all([listVocabularyEntities(), listTagNames()]);
  return { entities, tags };
}

/**
 * Tier 3: the entries closest to the question, read by the model, cited back.
 * Null when nothing is embedded yet or nothing is close enough - a model
 * asked to answer from unrelated entries will find something to say anyway.
 */
async function semanticAnswer(question: string): Promise<Answer | null> {
  const relevant = await findRelevantEntries(question);
  if (!relevant || relevant.length === 0) return null;

  const { text, usedEntryIds } = await synthesizeAnswer(
    question,
    relevant.map((entry) => ({
      entryId: entry.entryId,
      entryDate: entry.entryDate,
      text: entry.text,
    })),
  );

  // Chips are what the model actually cited. If it cited nothing, everything
  // it was shown is offered instead - an answer never ships without sources.
  const cited = usedEntryIds.length > 0 ? usedEntryIds : relevant.map((entry) => entry.entryId);
  const sources = relevant
    .filter((entry) => cited.includes(entry.entryId))
    .map((entry) => ({
      entryId: entry.entryId,
      entryDate: entry.entryDate,
      title: entry.title,
      snippet: null,
    }));

  return { text, sources, tier: 3 };
}

/**
 * Tier 4: the model turns the question into a query and the phone runs it.
 * The numbers still come from SQL - the model never counts anything, and no
 * entry text is sent.
 */
async function understoodAnswer(
  question: string,
  vocabulary: Awaited<ReturnType<typeof loadVocabulary>>,
): Promise<Answer | null> {
  const understanding = await understandQuestion({
    question,
    today: toLocalDate(),
    entities: vocabulary.entities.map((entity) => entity.name),
    tags: vocabulary.tags,
  });

  if (understanding.intent === 'unsupported') return null;

  // A name the model returned that is not in the vocabulary is a name the
  // user never wrote, so it filters on nothing rather than on a guess.
  const entity =
    vocabulary.entities.find(
      (candidate) => candidate.name.toLowerCase() === understanding.entityName?.toLowerCase(),
    ) ?? null;

  const range =
    understanding.startDate && understanding.endDate
      ? {
          start: understanding.startDate,
          end: understanding.endDate,
          label: `${understanding.startDate} to ${understanding.endDate}`,
        }
      : null;

  const query: StructuredQuery = {
    intent: understanding.intent,
    entity: entity ? { id: entity.id, name: entity.name } : null,
    category: understanding.category,
    tag: vocabulary.tags.includes(understanding.tag ?? '') ? understanding.tag : null,
    range,
  };

  if (!query.entity && !query.category && !query.tag && !query.range) return null;

  const answer = await answerFromSql(query);
  return answer ? { ...answer, tier: 4 } : null;
}

/** Tier 2 onwards, once tier 1 has declined and said why. */
async function escalate(
  question: string,
  reason: string,
  vocabulary: Awaited<ReturnType<typeof loadVocabulary>>,
): Promise<AskResult> {
  const keyword = await answerFromFts(question);
  if (keyword) {
    await appendEscalation({ question, answeredBy: 2, reason });
    return { kind: 'answer', answer: keyword };
  }

  // Everything below this point costs a network call, so it only runs once
  // both offline tiers have genuinely declined.
  try {
    const semantic = await semanticAnswer(question);
    if (semantic) {
      await appendEscalation({ question, answeredBy: 3, reason });
      return { kind: 'answer', answer: semantic };
    }

    const understood = await understoodAnswer(question, vocabulary);
    if (understood) {
      await appendEscalation({ question, answeredBy: 4, reason });
      return { kind: 'answer', answer: understood };
    }
  } catch (error) {
    await appendEscalation({
      question,
      answeredBy: 0,
      reason: `${reason} / ${error instanceof Error ? error.message : 'gateway failed'}`,
    });
    return {
      kind: 'unanswered',
      reason: 'The gateway could not be reached, so only your offline entries were searched.',
    };
  }

  await appendEscalation({ question, answeredBy: 0, reason });
  return {
    kind: 'unanswered',
    reason: 'Nothing in your entries matches that yet.',
  };
}

export async function ask(question: string): Promise<AskResult> {
  const vocabulary = await loadVocabulary();
  const parsed = parseQuestion(question, vocabulary, toLocalDate());

  if (parsed.kind === 'ambiguous') {
    return {
      kind: 'ambiguous',
      question,
      surface: parsed.surface,
      candidates: parsed.candidates,
    };
  }

  if (parsed.kind === 'unresolved') {
    return escalate(question, parsed.reason, vocabulary);
  }

  // Tier 1 can parse a question and still have nothing to answer it with -
  // a time nobody wrote down, say. That is an escalation, not an answer.
  const answer = await answerFromSql(parsed.query);
  if (!answer) {
    return escalate(question, `tier 1 has no ${parsed.query.intent} to give`, vocabulary);
  }

  return { kind: 'answer', answer };
}

/**
 * The answer to a clarification tap. The user picked which entity they meant,
 * so the question is re-run with that decision already made rather than
 * parsed again and found ambiguous a second time.
 */
export async function askWithEntity(
  question: string,
  entity: EntityCandidate,
): Promise<AskResult> {
  const vocabulary = await loadVocabulary();
  // Only the chosen entity is in scope, so the same words now have one
  // reading. Everything else about the question parses exactly as before.
  const narrowed = {
    entities: vocabulary.entities.filter((candidate) => candidate.id === entity.id),
    tags: vocabulary.tags,
  };
  const parsed = parseQuestion(question, narrowed, toLocalDate());

  if (parsed.kind === 'resolved') {
    const query: StructuredQuery = { ...parsed.query, entity };
    const answer = await answerFromSql(query);
    if (answer) return { kind: 'answer', answer };
  }

  return escalate(
    question,
    parsed.kind === 'unresolved' ? parsed.reason : 'still ambiguous',
    vocabulary,
  );
}
