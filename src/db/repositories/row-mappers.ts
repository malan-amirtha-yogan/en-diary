import {
  ENTRY_STATUSES,
  PROCESSING_STATUSES,
  type EntryStatus,
  type ProcessingStatus,
} from '@/constants/categories';

/**
 * A CHECK constraint guarantees these values, but the column is TEXT so the
 * row arrives as a plain string. Narrow it here rather than casting at every
 * call site — a mismatch means the schema and the constants have drifted,
 * and that should be loud rather than silent.
 */
export function narrowStatus(value: string, kind: 'entry'): EntryStatus;
export function narrowStatus(value: string, kind: 'processing'): ProcessingStatus;
export function narrowStatus(
  value: string,
  kind: 'entry' | 'processing',
): EntryStatus | ProcessingStatus {
  const allowed: readonly string[] = kind === 'entry' ? ENTRY_STATUSES : PROCESSING_STATUSES;
  if (!allowed.includes(value)) {
    throw new Error(`Unknown ${kind} status in database: ${value}`);
  }
  return value as EntryStatus & ProcessingStatus;
}
