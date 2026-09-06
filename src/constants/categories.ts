/**
 * En Diary — category vocabulary.
 *
 * This is the ONLY place a category is defined. The SQL CHECK constraint,
 * the extraction prompt's enum, calendar dots, Insights bars and tag pills
 * all read from here. Adding a category means editing this file and writing
 * a migration — that friction is deliberate.
 *
 * Categories are CLOSED (10 fixed values, never extended by the model).
 * Tags are OPEN (free-form, model-proposed) and carry no colour.
 */

export const CATEGORIES = [
  'work',
  'family',
  'personal',
  'finance',
  'health',
  'travel',
  'maintenance',
  'pets',
  'tasks',
  'other',
] as const;

export type Category = (typeof CATEGORIES)[number];

export function isCategory(value: string): value is Category {
  return (CATEGORIES as readonly string[]).includes(value);
}

/** Anything the model returns that isn't in the enum lands here. */
export const FALLBACK_CATEGORY: Category = 'other';

export function toCategory(value: string | null | undefined): Category {
  if (!value) return FALLBACK_CATEGORY;
  const normalized = value.trim().toLowerCase();
  return isCategory(normalized) ? normalized : FALLBACK_CATEGORY;
}

type CategoryMeta = {
  label: string;
  /** MaterialCommunityIcons name from @expo/vector-icons. */
  icon: string;
  light: string;
  dark: string;
  /** Shown in Settings so the vocabulary stays legible to the user. */
  hint: string;
};

export const CATEGORY_META: Record<Category, CategoryMeta> = {
  work: {
    label: 'Work',
    icon: 'briefcase-outline',
    light: '#2563EB',
    dark: '#60A5FA',
    hint: 'Job, office, career, professional tasks',
  },
  family: {
    label: 'Family',
    icon: 'account-group-outline',
    light: '#0D9488',
    dark: '#2DD4BF',
    hint: 'Family members, home and family activities',
  },
  personal: {
    label: 'Personal',
    icon: 'account-outline',
    light: '#7C3AED',
    dark: '#A78BFA',
    hint: 'Routines, hobbies, thoughts, leisure',
  },
  finance: {
    label: 'Finance',
    icon: 'currency-inr',
    light: '#4F46E5',
    dark: '#818CF8',
    hint: 'Spending, income, bills, payments',
  },
  health: {
    label: 'Health',
    icon: 'heart-pulse',
    light: '#16A34A',
    dark: '#4ADE80',
    hint: 'Exercise, medicines, appointments, wellbeing',
  },
  travel: {
    label: 'Travel',
    icon: 'map-marker-path',
    light: '#EA580C',
    dark: '#FB923C',
    hint: 'Trips, commuting, journeys',
  },
  maintenance: {
    label: 'Maintenance',
    icon: 'wrench-outline',
    light: '#D97706',
    dark: '#FBBF24',
    hint: 'Vehicles, devices, repairs, servicing',
  },
  pets: {
    label: 'Pets',
    icon: 'paw',
    light: '#E11D48',
    dark: '#FB7185',
    hint: 'Animals, vet visits, feeding and care',
  },
  tasks: {
    label: 'Tasks',
    icon: 'checkbox-marked-circle-outline',
    light: '#0891B2',
    dark: '#22D3EE',
    hint: 'To-dos, errands, chores and deadlines',
  },
  other: {
    label: 'Other',
    icon: 'dots-horizontal',
    light: '#64748B',
    dark: '#94A3B8',
    hint: "Things that don't fit the nine above",
  },
};

export function categoryColor(category: Category, scheme: 'light' | 'dark'): string {
  return CATEGORY_META[category][scheme];
}

/**
 * Entity types. Also closed — the extraction model picks from this list,
 * and 'object' is the catch-all.
 */
export const ENTITY_TYPES = [
  'person',
  'place',
  'vehicle',
  'object',
  'project',
  'organization',
  'activity',
  'animal',
] as const;

export type EntityType = (typeof ENTITY_TYPES)[number];

/**
 * Time-of-day bands. Used when the user wrote "in the evening" rather than
 * a clock time. NEVER derive a clock time from one of these — the whole
 * point is that the app does not invent precision the user didn't write.
 */
export const PERIODS = ['morning', 'afternoon', 'evening', 'night'] as const;
export type Period = (typeof PERIODS)[number];

export const PERIOD_LABEL: Record<Period, string> = {
  morning: 'Morning',
  afternoon: 'Afternoon',
  evening: 'Evening',
  night: 'Night',
};

/**
 * Which way money moved. Without this every number the writer mentioned was
 * counted as spending, so "salary credited 30000" and "spent 30000" produced
 * the same row and a month's total was wrong by twice the amount.
 *
 * Null is a real state, not a gap to fill: an amount whose direction the entry
 * did not make clear. Defaulting it to 'spent' is exactly the bug.
 */
export const AMOUNT_DIRECTIONS = ['spent', 'received'] as const;
export type AmountDirection = (typeof AMOUNT_DIRECTIONS)[number];

export function isAmountDirection(value: string): value is AmountDirection {
  return (AMOUNT_DIRECTIONS as readonly string[]).includes(value);
}

export function toAmountDirection(value: string | null | undefined): AmountDirection | null {
  if (!value) return null;
  const normalized = value.trim().toLowerCase();
  return isAmountDirection(normalized) ? normalized : null;
}

export const DIRECTION_LABEL: Record<AmountDirection, string> = {
  spent: 'Spent',
  received: 'Received',
};

/** How precise an event's time is. Drives whether the UI shows a clock. */
export const TIME_GRANULARITIES = ['exact', 'period', 'none'] as const;
export type TimeGranularity = (typeof TIME_GRANULARITIES)[number];

/** The entry itself — independent of what the AI is doing with it. */
export const ENTRY_STATUSES = ['draft', 'saved', 'deleted'] as const;
export type EntryStatus = (typeof ENTRY_STATUSES)[number];

/** What the AI pipeline is doing. Shown to the user as a badge. */
export const PROCESSING_STATUSES = [
  'idle',
  'queued',
  'summarizing',
  'ready',
  'failed',
  'waiting_connection',
] as const;
export type ProcessingStatus = (typeof PROCESSING_STATUSES)[number];

export const PROCESSING_LABEL: Record<ProcessingStatus, string> = {
  idle: 'Saved locally',
  queued: 'Waiting to summarize',
  summarizing: 'Summarizing',
  ready: 'Summary ready',
  failed: "Couldn't process",
  waiting_connection: 'Waiting for connection',
};
