import { SETTING_THEME, getSetting, setSetting } from '@/db/repositories/settings';

/**
 * The user's choice, which is not the same thing as the device's. 'system'
 * means follow the phone; the other two override it.
 *
 * Same shape as the processing queue's store: one value, one writer, and a
 * `useSyncExternalStore` subscription. Still no reason for Zustand.
 */
export type ThemeMode = 'system' | 'light' | 'dark';

const MODES: ThemeMode[] = ['system', 'light', 'dark'];

let mode: ThemeMode = 'system';
const listeners = new Set<() => void>();

function isMode(value: string | null): value is ThemeMode {
  return value !== null && (MODES as string[]).includes(value);
}

export function getThemeMode(): ThemeMode {
  return mode;
}

export function subscribeToTheme(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/**
 * Read once at start, before the first screen paints. A stored dark mode that
 * arrives late would show as a flash of the wrong theme.
 */
export async function loadThemeMode(): Promise<void> {
  const stored = await getSetting(SETTING_THEME);
  if (isMode(stored)) {
    mode = stored;
    listeners.forEach((listener) => listener());
  }
}

export async function setThemeMode(next: ThemeMode): Promise<void> {
  mode = next;
  listeners.forEach((listener) => listener());
  // The screen has already changed by the time this lands; the write is only
  // so it survives a restart.
  await setSetting(SETTING_THEME, next);
}
