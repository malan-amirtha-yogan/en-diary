/**
 * Learn more about light and dark modes:
 * https://docs.expo.dev/guides/color-schemes/
 */

import { useSyncExternalStore } from 'react';

import { Colors } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { getThemeMode, subscribeToTheme, type ThemeMode } from '@/store/theme';

export function useThemeMode(): ThemeMode {
  return useSyncExternalStore(subscribeToTheme, getThemeMode, getThemeMode);
}

/** What the app actually paints with: the choice, or the phone if it has none. */
export function useColorTheme(): 'light' | 'dark' {
  const scheme = useColorScheme();
  const mode = useThemeMode();
  if (mode !== 'system') return mode;
  return scheme === 'dark' ? 'dark' : 'light';
}

export function useTheme() {
  return Colors[useColorTheme()];
}
