import { postToGateway } from '@/services/ai/gateway';
import type { Category } from '@/constants/categories';
import type { LocalDate } from '@/lib/date';

/**
 * The two network halves of retrieval. Tier 3 sends entries and gets a
 * sentence back; tier 4 sends the question alone and gets a query back. In
 * neither case does the model decide what the numbers are.
 */

type AnswerResponse = {
  answer: string;
  used_entry_ids: number[];
  model: string;
  prompt_version: string;
};

export type SynthesisEntry = {
  entryId: number;
  entryDate: LocalDate;
  text: string;
};

export async function synthesizeAnswer(
  question: string,
  entries: SynthesisEntry[],
): Promise<{ text: string; usedEntryIds: number[] }> {
  const response = await postToGateway<AnswerResponse>('/answer', {
    question,
    entries: entries.map((entry) => ({
      entry_id: entry.entryId,
      entry_date: entry.entryDate,
      text: entry.text,
    })),
  });

  return { text: response.answer, usedEntryIds: response.used_entry_ids };
}

type UnderstandResponse = {
  intent: 'count' | 'sum' | 'last' | 'list' | 'unsupported';
  entity_name: string | null;
  category: Category | null;
  tag: string | null;
  start_date: LocalDate | null;
  end_date: LocalDate | null;
  model: string;
  prompt_version: string;
};

export type Understanding = {
  intent: UnderstandResponse['intent'];
  entityName: string | null;
  category: Category | null;
  tag: string | null;
  startDate: LocalDate | null;
  endDate: LocalDate | null;
};

/** Tier 4. No entry text is sent - only the question and the vocabulary. */
export async function understandQuestion(input: {
  question: string;
  today: LocalDate;
  entities: string[];
  tags: string[];
}): Promise<Understanding> {
  const response = await postToGateway<UnderstandResponse>('/understand', {
    question: input.question,
    today: input.today,
    entities: input.entities,
    tags: input.tags,
  });

  return {
    intent: response.intent,
    entityName: response.entity_name,
    category: response.category,
    tag: response.tag,
    startDate: response.start_date,
    endDate: response.end_date,
  };
}
