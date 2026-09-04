import type { LocalDate } from '@/lib/date';

/**
 * Every answer carries the entries it was built from. There is no answer
 * without provenance - a chip that opens the entry is what makes the claim
 * checkable, and it is not optional at any tier.
 */
export type AnswerSource = {
  entryId: number;
  entryDate: LocalDate;
  title: string | null;
  /** The line the answer leaned on, when the tier can point at one. */
  snippet: string | null;
};

/** Which tier produced this. Shown to the user and written to the log. */
export type AnswerTier = 1 | 2 | 3 | 4;

export type Answer = {
  text: string;
  sources: AnswerSource[];
  tier: AnswerTier;
};
