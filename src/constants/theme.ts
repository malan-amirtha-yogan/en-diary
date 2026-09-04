/**
 * Design tokens. Light and dark are defined together — every colour token
 * exists in both maps, so `useTheme()` can never return a partial palette.
 *
 * Category colours are NOT here. They live in `@/constants/categories.ts`
 * next to the labels and icons that must accompany them (colour never
 * carries meaning alone).
 */

import '@/global.css';

import { Platform } from 'react-native';

export const Colors = {
  light: {
    text: '#11181C',
    textSecondary: '#5B6169',
    textMuted: '#8B8D98',
    background: '#FFFFFF',
    backgroundElement: '#F4F5F7',
    backgroundSelected: '#E6E8EC',
    border: '#DFE1E5',
    accent: '#2563EB',
    accentText: '#FFFFFF',
    danger: '#DC2626',
  },
  dark: {
    text: '#E8EAED',
    textSecondary: '#9AA0A6',
    textMuted: '#6B7178',
    background: '#0B0D10',
    backgroundElement: '#161A20',
    backgroundSelected: '#1F242B',
    border: '#262B33',
    accent: '#3B82F6',
    accentText: '#FFFFFF',
    danger: '#F87171',
  },
} as const;

export type ThemeColor = keyof typeof Colors.light & keyof typeof Colors.dark;

export const Fonts = Platform.select({
  ios: {
    sans: 'system-ui',
    serif: 'ui-serif',
    rounded: 'ui-rounded',
    mono: 'ui-monospace',
  },
  default: {
    sans: 'normal',
    serif: 'serif',
    rounded: 'normal',
    mono: 'monospace',
  },
  web: {
    sans: 'var(--font-display)',
    serif: 'var(--font-serif)',
    rounded: 'var(--font-rounded)',
    mono: 'var(--font-mono)',
  },
});

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

export const Radius = {
  small: 8,
  medium: 12,
  large: 20,
} as const;

export const Typography = {
  display: { fontSize: 32, lineHeight: 40, fontWeight: '700' },
  title: { fontSize: 22, lineHeight: 30, fontWeight: '700' },
  body: { fontSize: 16, lineHeight: 24, fontWeight: '400' },
  bodyEditor: { fontSize: 17, lineHeight: 28, fontWeight: '400' },
  label: { fontSize: 14, lineHeight: 20, fontWeight: '600' },
  caption: { fontSize: 13, lineHeight: 18, fontWeight: '500' },
  tabLabel: { fontSize: 11, fontWeight: '600' },
} as const;

export const BottomTabInset = Platform.select({ ios: 50, android: 80 }) ?? 0;
export const MaxContentWidth = 800;
