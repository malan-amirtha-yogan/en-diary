import * as Notifications from 'expo-notifications';
import { Platform } from 'react-native';

import {
  getSetting,
  setSetting,
  SETTING_REMINDER_ENABLED,
  SETTING_REMINDER_TIME,
} from '@/db/repositories/settings';

/**
 * One daily nudge to write, scheduled by the phone. Nothing is sent from a
 * server and nothing about the entry is in the notification - it says only
 * that it is time to write, because a lock screen is not private.
 */

// Without a handler the reminder is swallowed while the app is open, which
// is exactly when the user is most likely to be looking at yesterday.
Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: false,
    shouldSetBadge: false,
  }),
});

export const DEFAULT_REMINDER_TIME = '21:00';

/** HH:MM, 24 hour. The same shape the event editor accepts for a clock. */
const CLOCK = /^([01]\d|2[0-3]):([0-5]\d)$/;

const IDENTIFIER = 'en-diary-daily-reminder';
const ANDROID_CHANNEL = 'reminders';

export type Reminder = { enabled: boolean; time: string };

export function parseTime(value: string): { hour: number; minute: number } | null {
  const match = CLOCK.exec(value);
  if (!match) return null;
  return { hour: Number(match[1]), minute: Number(match[2]) };
}

/** "21:00" -> "9:00 pm", for the settings row. */
export function formatTime(value: string): string {
  const parsed = parseTime(value);
  if (!parsed) return value;
  const suffix = parsed.hour < 12 ? 'am' : 'pm';
  const hour = parsed.hour % 12 === 0 ? 12 : parsed.hour % 12;
  return `${hour}:${String(parsed.minute).padStart(2, '0')} ${suffix}`;
}

export async function getReminder(): Promise<Reminder> {
  const [enabled, time] = await Promise.all([
    getSetting(SETTING_REMINDER_ENABLED),
    getSetting(SETTING_REMINDER_TIME),
  ]);
  return {
    enabled: enabled === '1',
    time: time && parseTime(time) ? time : DEFAULT_REMINDER_TIME,
  };
}

/**
 * Android will not show a notification without a channel, and creating one
 * that already exists is a no-op, so this runs before every schedule rather
 * than once at start.
 */
async function ensureChannel(): Promise<void> {
  if (Platform.OS !== 'android') return;
  await Notifications.setNotificationChannelAsync(ANDROID_CHANNEL, {
    name: 'Writing reminders',
    importance: Notifications.AndroidImportance.DEFAULT,
  });
}

/** Returns false when the user declined; the caller then leaves it switched off. */
async function ensurePermission(): Promise<boolean> {
  const current = await Notifications.getPermissionsAsync();
  if (current.granted) return true;
  if (!current.canAskAgain) return false;
  const asked = await Notifications.requestPermissionsAsync();
  return asked.granted;
}

export async function cancelReminder(): Promise<void> {
  await Notifications.cancelScheduledNotificationAsync(IDENTIFIER).catch(() => {
    // Nothing scheduled under that identifier. Cancelling twice is not an error.
  });
}

/**
 * Replaces whatever was scheduled, so turning the reminder off and on, or
 * moving its time, can never leave two of them behind.
 */
export async function scheduleReminder(time: string): Promise<boolean> {
  const parsed = parseTime(time);
  if (!parsed) return false;
  if (!(await ensurePermission())) return false;

  await ensureChannel();
  await cancelReminder();
  await Notifications.scheduleNotificationAsync({
    identifier: IDENTIFIER,
    content: {
      title: 'Write today',
      body: 'A paragraph is enough.',
    },
    trigger: {
      type: Notifications.SchedulableTriggerInputTypes.DAILY,
      hour: parsed.hour,
      minute: parsed.minute,
      channelId: ANDROID_CHANNEL,
    },
  });
  return true;
}

/**
 * The one entry point the UI uses. Persists the choice only after the phone
 * has accepted it, so a switch that is on always means one is really queued.
 */
export async function setReminder(next: Reminder): Promise<Reminder> {
  if (!next.enabled) {
    await cancelReminder();
    await setSetting(SETTING_REMINDER_ENABLED, '0');
    await setSetting(SETTING_REMINDER_TIME, next.time);
    return { enabled: false, time: next.time };
  }

  const scheduled = await scheduleReminder(next.time);
  await setSetting(SETTING_REMINDER_ENABLED, scheduled ? '1' : '0');
  await setSetting(SETTING_REMINDER_TIME, next.time);
  return { enabled: scheduled, time: next.time };
}

/**
 * Re-arms the reminder on app start. A daily trigger survives a restart, but
 * not a reinstall or a cleared app, and the phone is the only place this
 * schedule lives.
 */
export async function resumeReminder(): Promise<void> {
  const reminder = await getReminder();
  if (!reminder.enabled) return;
  const scheduled = await Notifications.getAllScheduledNotificationsAsync();
  if (scheduled.some((notification) => notification.identifier === IDENTIFIER)) return;
  await scheduleReminder(reminder.time);
}
