import type { EntryStatus, ProcessingStatus } from '@/constants/categories';
import type { LocalDate } from '@/lib/date';

/**
 * An entry as the app uses it. Repositories return this, never a SQLite row.
 * `status` (does the entry exist) and `processingStatus` (what the AI is
 * doing) are deliberately separate and must not be conflated.
 */
export type Entry = {
  id: number;
  entryDate: LocalDate;
  rawText: string;
  cleanedText: string | null;
  title: string | null;
  summary: string | null;
  status: EntryStatus;
  processingStatus: ProcessingStatus;
  processingAttempts: number;
  processingError: string | null;
  /** The other titles the model proposed, kept for the review screen. */
  suggestedTitles: string[];
  createdAt: string;
  updatedAt: string;
};
