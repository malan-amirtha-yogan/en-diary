import { getDatabase } from '@/db/database';

/**
 * The `settings` table exists so there is no reason to reach for
 * AsyncStorage. Secrets do not go here - those belong in SecureStore.
 */
export async function getSetting(key: string): Promise<string | null> {
  const db = await getDatabase();
  const row = await db.getFirstAsync<{ value: string }>(
    'SELECT value FROM settings WHERE key = ?',
    key,
  );
  return row?.value ?? null;
}

export async function setSetting(key: string, value: string): Promise<void> {
  const db = await getDatabase();
  await db.runAsync(
    `INSERT INTO settings (key, value) VALUES (?, ?)
     ON CONFLICT (key) DO UPDATE SET value = excluded.value`,
    key,
    value,
  );
}

export const SETTING_USER_NAME = 'user_name';
export const SETTING_THEME = 'theme_mode';
export const SETTING_AVATAR_URI = 'user_avatar_uri';
export const SETTING_REMINDER_ENABLED = 'reminder_enabled';
export const SETTING_REMINDER_TIME = 'reminder_time';
