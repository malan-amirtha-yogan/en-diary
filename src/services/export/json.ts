import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

import { listEntries } from '@/db/repositories/entries';
import { listAllEvents } from '@/db/repositories/events';
import { toLocalDate } from '@/lib/date';

/**
 * 2, because the shape gained `events`. The importer reads either version -
 * it keys off whether the array is present rather than off this number - but
 * a file that says 1 genuinely has no events in it, and that is worth being
 * able to tell from a file that has none because there are none.
 */
const EXPORT_VERSION = 2;

/**
 * Lands in Phase 2 on purpose: entries must never be trapped in the app
 * while later migrations reshape the schema.
 *
 * Events go with them. Without them this was a lossy backup of the only copy
 * that exists: the writing came back, the structure did not, and every screen
 * built on events - Insights, the money totals, tier 1 - was empty afterwards
 * while the entries still said `ready`.
 */
export async function exportEntriesToJson(): Promise<{ shared: boolean; count: number }> {
  const [entries, events] = await Promise.all([listEntries(), listAllEvents()]);
  const payload = {
    app: 'En Diary',
    version: EXPORT_VERSION,
    exportedAt: new Date().toISOString(),
    entries,
    events,
  };

  const file = new File(Paths.cache, `en-diary-${toLocalDate()}.json`);
  file.create({ overwrite: true });
  file.write(JSON.stringify(payload, null, 2));

  if (!(await Sharing.isAvailableAsync())) {
    return { shared: false, count: entries.length };
  }

  await Sharing.shareAsync(file.uri, {
    mimeType: 'application/json',
    dialogTitle: 'Export En Diary',
    UTI: 'public.json',
  });
  return { shared: true, count: entries.length };
}
