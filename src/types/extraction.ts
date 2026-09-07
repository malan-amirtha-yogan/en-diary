import type {
  AmountDirection,
  Category,
  EntityType,
  Period,
  TimeGranularity,
} from '@/constants/categories';
import type { LocalDate } from '@/lib/date';
import type { ExpenseCategory } from '@/constants/expenses';

/**
 * Mirrors the gateway's ProcessEntryResponse. Every optional field is a real
 * null here - the sentinels the model returns are normalised away server side
 * and must never reach this type.
 */
export type ExtractedEvent = {
  action: string;
  category: Category;
  entityName: string | null;
  entityType: EntityType | null;
  amount: number | null;
  /** Null when the entry did not make the direction clear. Never guessed. */
  amountDirection: AmountDirection | null;
  /** What the money was for, as opposed to what the day was about. */
  expenseCategory: ExpenseCategory | null;
  currency: string | null;
  eventDate: LocalDate;
  timeValue: string | null;
  timeGranularity: TimeGranularity;
  period: Period | null;
  sourceText: string;
  confidence: number;
};

export type ExtractionResult = {
  titles: string[];
  summary: string;
  cleanedText: string;
  tags: string[];
  events: ExtractedEvent[];
  model: string;
  promptVersion: string;
};

export type ExtractionInput = {
  rawText: string;
  entryDate: LocalDate;
  knownTags: string[];
};

/**
 * Behind an interface so the implementation can be swapped - a different
 * provider, or a fake in a test - without touching the queue that calls it.
 */
export type Extractor = {
  processEntry(input: ExtractionInput): Promise<ExtractionResult>;
};

export class ExtractionError extends Error {
  /** Transient failures are worth retrying; a 4xx is not. */
  readonly retryable: boolean;

  constructor(message: string, retryable: boolean) {
    super(message);
    this.name = 'ExtractionError';
    this.retryable = retryable;
  }
}
