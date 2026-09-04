import { useSyncExternalStore } from 'react';

import { getVersion, subscribe } from '@/services/processing/queue';

/**
 * Re-renders when the queue changes anything. Screens already reload on
 * focus; this is what makes a badge move while you are looking at it.
 *
 * Deliberately not Zustand: this is one integer with one writer, and a store
 * would be more machinery than the problem has.
 */
export function useProcessingTick(): number {
  return useSyncExternalStore(subscribe, getVersion, getVersion);
}
