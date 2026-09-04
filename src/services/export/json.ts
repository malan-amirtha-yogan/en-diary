import { File, Paths } from 'expo-file-system';
import * as Sharing from 'expo-sharing';

import { listEntries } from '@/db/repositories/entries';
import { toLocalDate } from '@/lib/date';

const EXPORT_VERSION = 1;

/**
 * Lands in Phase 2 on purpose: entries must never be trapped in the app
 * while later migrations reshape the schema.
 */
export async function exportEntriesToJson(): Promise<{ shared: boolean; count: number }> {
  const entries = await listEntries();
  const payload = {
    app: 'En Diary',
    version: EXPORT_VERSION,
    exportedAt: new Date().toISOString(),
    entries,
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
