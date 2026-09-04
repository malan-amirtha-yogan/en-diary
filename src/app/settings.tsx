import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useEffect, useState } from 'react';
import { Alert, Image, Pressable, ScrollView, StyleSheet, Switch, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { PROCESSING_LABEL } from '@/constants/categories';
import { Radius, Spacing, Typography } from '@/constants/theme';
import { listEntryDates, listProcessingEntries } from '@/db/repositories/entries';
import {
  clearProcessingLog,
  listProcessingLog,
  type ProcessingLogRecord,
} from '@/db/repositories/processing-log';
import { SETTING_USER_NAME, getSetting, setSetting } from '@/db/repositories/settings';
import { getAvatarUri, pickAvatarFromLibrary, removeAvatar, takeAvatarPhoto } from '@/services/avatar';
import { useProcessingTick } from '@/hooks/use-processing';
import { useTheme, useThemeMode } from '@/hooks/use-theme';
import {
  getApiSecret,
  getBackendUrl,
  setApiSecret,
  setBackendUrl,
  testGateway,
} from '@/services/ai/config';
import { backfillEmbeddings } from '@/services/ai/embeddings';
import { exportEntriesToJson } from '@/services/export/json';
import {
  DEFAULT_REMINDER_TIME,
  formatTime,
  getReminder,
  parseTime,
  setReminder,
} from '@/services/reminders';
import { clearQueue } from '@/services/processing/queue';
import { formatShortDate } from '@/lib/date';
import { setThemeMode, type ThemeMode } from '@/store/theme';
import { currentStreak } from '@/lib/streak';
import type { Entry } from '@/types/entry';

/** A few sensible hours, so the common case is one tap and no typing. */
const REMINDER_PRESETS = ['08:00', '13:00', '21:00', '22:30'];

const MODE_LABEL: Record<ThemeMode, string> = {
  system: 'System',
  light: 'Light',
  dark: 'Dark',
};

export default function SettingsScreen() {
  const theme = useTheme();
  const themeMode = useThemeMode();

  const [name, setName] = useState('');
  const [avatarUri, setAvatarUri] = useState<string | null>(null);
  const [streak, setStreak] = useState(0);
  const [exporting, setExporting] = useState(false);
  const [gatewayUrl, setGatewayUrl] = useState('');
  const [secret, setSecret] = useState('');
  const [checking, setChecking] = useState(false);
  const [checkResult, setCheckResult] = useState<string | null>(null);
  const [queueNote, setQueueNote] = useState<string | null>(null);
  const [queue, setQueue] = useState<Entry[]>([]);
  const [indexing, setIndexing] = useState(false);
  const [indexNote, setIndexNote] = useState<string | null>(null);
  const [reminderOn, setReminderOn] = useState(false);
  const [reminderTime, setReminderTime] = useState(DEFAULT_REMINDER_TIME);
  const [customTime, setCustomTime] = useState('');
  const [reminderNote, setReminderNote] = useState<string | null>(null);
  const [log, setLog] = useState<ProcessingLogRecord[]>([]);

  // The queue writes to SQLite, not to this screen, so the tick is what tells
  // the list something moved while it is open.
  const tick = useProcessingTick();

  useEffect(() => {
    let active = true;

    (async () => {
      const [pending, entries] = await Promise.all([listProcessingEntries(), listProcessingLog()]);
      if (!active) return;
      setQueue(pending);
      setLog(entries);
    })();

    return () => {
      active = false;
    };
  }, [tick]);

  useEffect(() => {
    let active = true;

    (async () => {
      const [storedName, dates, url, storedSecret, storedAvatar, reminder] = await Promise.all([
        getSetting(SETTING_USER_NAME),
        listEntryDates(),
        getBackendUrl(),
        getApiSecret(),
        getAvatarUri(),
        getReminder(),
      ]);
      if (!active) return;
      setName(storedName ?? '');
      setStreak(currentStreak(dates));
      setGatewayUrl(url ?? '');
      setSecret(storedSecret ?? '');
      setAvatarUri(storedAvatar);
      setReminderOn(reminder.enabled);
      setReminderTime(reminder.time);
    })();

    return () => {
      active = false;
    };
  }, []);

  /**
   * The switch follows the phone, not the tap: `setReminder` returns what was
   * actually scheduled, so a declined permission leaves the switch off rather
   * than promising a reminder that will never arrive.
   */
  const applyReminder = async (enabled: boolean, time: string) => {
    const applied = await setReminder({ enabled, time });
    setReminderOn(applied.enabled);
    setReminderTime(applied.time);
    setReminderNote(
      enabled && !applied.enabled
        ? 'Android is not allowing notifications for En Diary. Turn them on in system settings, then try again.'
        : null,
    );
  };

  const onCustomTime = () => {
    const value = customTime.trim();
    if (!parseTime(value)) {
      setReminderNote('Use a 24 hour time, like 21:30.');
      return;
    }
    setCustomTime('');
    void applyReminder(reminderOn, value);
  };

  const onEditAvatar = () => {
    const options: { text: string; style?: 'default' | 'cancel' | 'destructive'; onPress?: () => void }[] = [
      {
        text: 'Choose from library',
        onPress: () => {
          void (async () => {
            const uri = await pickAvatarFromLibrary();
            if (uri) setAvatarUri(uri);
          })();
        },
      },
      {
        text: 'Take photo',
        onPress: () => {
          void (async () => {
            const uri = await takeAvatarPhoto();
            if (uri) setAvatarUri(uri);
          })();
        },
      },
    ];
    if (avatarUri) {
      options.push({
        text: 'Remove photo',
        style: 'destructive',
        onPress: () => {
          void (async () => {
            await removeAvatar();
            setAvatarUri(null);
          })();
        },
      });
    }
    options.push({ text: 'Cancel', style: 'cancel' });
    Alert.alert('Edit profile photo', undefined, options);
  };

  const onClearQueue = () => {
    Alert.alert(
      'Clear the queue',
      'Entries waiting, retrying or failed go back to unprocessed. Nothing you wrote is deleted.',
      [
        { text: 'Keep waiting', style: 'cancel' },
        {
          text: 'Clear',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              const cleared = await clearQueue();
              setLog(await listProcessingLog());
              setQueueNote(
                cleared === 0
                  ? 'The queue was already empty.'
                  : `Cleared ${cleared} ${cleared === 1 ? 'entry' : 'entries'} from the queue.`,
              );
            })();
          },
        },
      ],
    );
  };

  // Entries written before embedding existed are invisible to semantic
  // search until they have a vector. One tap catches them up.
  const onPrepareSearch = async () => {
    setIndexing(true);
    setIndexNote(null);
    try {
      const embedded = await backfillEmbeddings();
      setIndexNote(
        embedded === 0
          ? 'Every entry was already prepared.'
          : `Prepared ${embedded} ${embedded === 1 ? 'entry' : 'entries'} for search.`,
      );
    } catch {
      setIndexNote('Could not reach the gateway. Nothing was changed.');
    } finally {
      setIndexing(false);
    }
  };

  const onExport = async () => {
    setExporting(true);
    try {
      const { shared, count } = await exportEntriesToJson();
      if (!shared) {
        Alert.alert('Export ready', `Sharing is unavailable on this device. ${count} entries were written to the app cache.`);
      }
    } catch {
      Alert.alert('Export failed', 'The file could not be written. Try again.');
    } finally {
      setExporting(false);
    }
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]}>
      <View style={styles.header}>
        <ThemedText style={styles.screenTitle}>Settings</ThemedText>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.profile}>
          <Pressable onPress={onEditAvatar} accessibilityRole="button" accessibilityLabel="Edit profile photo" style={styles.avatarWrap}>
            {avatarUri ? (
              <Image source={{ uri: avatarUri }} style={styles.avatarImage} />
            ) : (
              <View style={[styles.avatar, { backgroundColor: theme.accent }]}>
                <ThemedText type="smallBold" themeColor="accentText">
                  {name.trim().charAt(0).toUpperCase() || '·'}
                </ThemedText>
              </View>
            )}
            <View style={[styles.avatarEditBadge, { backgroundColor: theme.backgroundElement, borderColor: theme.background }]}>
              <MaterialCommunityIcons name="pencil-outline" size={12} color={theme.text} />
            </View>
          </Pressable>
          <View style={styles.profileText}>
            <TextInput
              style={[styles.nameInput, { color: theme.text }]}
              value={name}
              onChangeText={setName}
              onEndEditing={() => void setSetting(SETTING_USER_NAME, name.trim())}
              placeholder="Your name"
              placeholderTextColor={theme.textMuted}
              returnKeyType="done"
            />
            <ThemedText style={styles.streak} themeColor="textMuted">
              {streak > 0 ? `${streak} day streak` : 'No streak yet'}
            </ThemedText>
          </View>
        </View>

        <ThemedText style={styles.sectionLabel} themeColor="textMuted">
          Appearance
        </ThemedText>
        <View style={[styles.modes, { backgroundColor: theme.backgroundElement }]}>
          {(['system', 'light', 'dark'] as ThemeMode[]).map((mode) => (
            <Pressable
              key={mode}
              onPress={() => void setThemeMode(mode)}
              accessibilityRole="radio"
              accessibilityState={{ selected: themeMode === mode }}
              style={[
                styles.mode,
                themeMode === mode ? { backgroundColor: theme.backgroundSelected } : null,
              ]}>
              <ThemedText
                type="smallBold"
                themeColor={themeMode === mode ? 'text' : 'textMuted'}>
                {MODE_LABEL[mode]}
              </ThemedText>
            </Pressable>
          ))}
        </View>

        <ThemedText style={styles.sectionLabel} themeColor="textMuted">
          Reminder
        </ThemedText>
        <View style={[styles.field, { backgroundColor: theme.backgroundElement }]}>
          <View style={styles.reminderRow}>
            <View style={styles.reminderText}>
              <ThemedText type="smallBold">Daily nudge</ThemedText>
              <ThemedText type="small" themeColor="textMuted">
                {reminderOn ? `Every day at ${formatTime(reminderTime)}` : 'Off'}
              </ThemedText>
            </View>
            <Switch
              value={reminderOn}
              onValueChange={(next) => void applyReminder(next, reminderTime)}
              accessibilityLabel="Daily writing reminder"
            />
          </View>

          <View style={styles.times}>
            {REMINDER_PRESETS.map((preset) => (
              <Pressable
                key={preset}
                onPress={() => void applyReminder(reminderOn, preset)}
                accessibilityRole="radio"
                accessibilityState={{ selected: reminderTime === preset }}
                style={[
                  styles.time,
                  {
                    borderColor: reminderTime === preset ? theme.accent : theme.border,
                    backgroundColor:
                      reminderTime === preset ? theme.backgroundSelected : 'transparent',
                  },
                ]}>
                <ThemedText
                  type="small"
                  themeColor={reminderTime === preset ? 'text' : 'textMuted'}>
                  {formatTime(preset)}
                </ThemedText>
              </Pressable>
            ))}
          </View>

          <View style={styles.customTime}>
            <TextInput
              style={[styles.input, { color: theme.text, borderColor: theme.border, flex: 1 }]}
              value={customTime}
              onChangeText={setCustomTime}
              placeholder="Another time, as 21:30"
              placeholderTextColor={theme.textMuted}
              keyboardType="numbers-and-punctuation"
              returnKeyType="done"
              onSubmitEditing={onCustomTime}
            />
            <Pressable
              onPress={onCustomTime}
              style={({ pressed }) => [
                styles.smallButton,
                { backgroundColor: pressed ? theme.backgroundSelected : theme.accent },
              ]}>
              <ThemedText type="smallBold" themeColor="accentText">
                Set
              </ThemedText>
            </Pressable>
          </View>

          <ThemedText type="small" themeColor="textMuted">
            {reminderNote ??
              'The reminder says only that it is time to write. Nothing you wrote appears on the lock screen.'}
          </ThemedText>
        </View>

        <ThemedText style={styles.sectionLabel} themeColor="textMuted">
          Summarizing
        </ThemedText>
        <View style={[styles.field, { backgroundColor: theme.backgroundElement }]}>
          <ThemedText style={styles.fieldLabel} themeColor="textMuted">
            Gateway URL
          </ThemedText>
          <TextInput
            style={[styles.fieldInput, { color: theme.text }]}
            value={gatewayUrl}
            onChangeText={(value) => {
              setGatewayUrl(value);
              void setBackendUrl(value);
            }}
            placeholder="https://your-gateway.onrender.com"
            placeholderTextColor={theme.textMuted}
            autoCapitalize="none"
            autoCorrect={false}
            inputMode="url"
          />
        </View>
        <View style={[styles.field, { backgroundColor: theme.backgroundElement }]}>
          <ThemedText style={styles.fieldLabel} themeColor="textMuted">
            Shared secret
          </ThemedText>
          <TextInput
            style={[styles.fieldInput, { color: theme.text }]}
            value={secret}
            onChangeText={(value) => {
              setSecret(value);
              void setApiSecret(value);
            }}
            placeholder="Bearer token from the gateway"
            placeholderTextColor={theme.textMuted}
            autoCapitalize="none"
            autoCorrect={false}
            secureTextEntry
          />
        </View>
        <Pressable
          onPress={async () => {
            setChecking(true);
            setCheckResult(null);
            const result = await testGateway();
            setCheckResult(
              result.ok ? `${result.url} answered. Model: ${result.model}` : result.reason,
            );
            setChecking(false);
          }}
          disabled={checking}
          style={({ pressed }) => [
            styles.row,
            { backgroundColor: pressed ? theme.backgroundSelected : theme.backgroundElement },
          ]}>
          <ThemedText type="smallBold">Test connection</ThemedText>
          <ThemedText type="small" themeColor="textMuted">
            {checking ? 'Checking' : ''}
          </ThemedText>
        </Pressable>
        {checkResult ? (
          <ThemedText style={styles.note} themeColor="textMuted">
            {checkResult}
          </ThemedText>
        ) : null}

        <Pressable
          onPress={onPrepareSearch}
          disabled={indexing}
          style={({ pressed }) => [
            styles.row,
            { backgroundColor: pressed ? theme.backgroundSelected : theme.backgroundElement },
          ]}>
          <ThemedText type="smallBold">Prepare search</ThemedText>
          <ThemedText type="small" themeColor="textMuted">
            {indexing ? 'Working' : 'Older entries'}
          </ThemedText>
        </Pressable>
        {indexNote ? (
          <ThemedText style={styles.note} themeColor="textMuted">
            {indexNote}
          </ThemedText>
        ) : null}

        <ThemedText style={styles.sectionLabel} themeColor="textMuted">
          Queue
        </ThemedText>
        {queue.length === 0 ? (
          <ThemedText style={styles.note} themeColor="textMuted">
            Nothing is waiting. Every entry is either saved or summarized.
          </ThemedText>
        ) : (
          queue.map((entry) => (
            <View
              key={entry.id}
              style={[styles.field, { backgroundColor: theme.backgroundElement }]}>
              <ThemedText style={styles.fieldLabel} themeColor="textMuted">
                {entry.entryDate} · {PROCESSING_LABEL[entry.processingStatus]}
                {entry.processingAttempts > 0 ? ` · ${entry.processingAttempts} attempts` : ''}
              </ThemedText>
              <ThemedText type="small" numberOfLines={1}>
                {entry.title ?? entry.rawText}
              </ThemedText>
              {entry.processingError ? (
                <ThemedText type="small" themeColor="textMuted" numberOfLines={2}>
                  {entry.processingError}
                </ThemedText>
              ) : null}
            </View>
          ))
        )}
        <Pressable
          onPress={onClearQueue}
          style={({ pressed }) => [
            styles.row,
            { backgroundColor: pressed ? theme.backgroundSelected : theme.backgroundElement },
          ]}>
          <ThemedText type="smallBold" style={{ color: theme.danger }}>
            Clear queue
          </ThemedText>
          <ThemedText type="small" themeColor="textMuted">
            Stops entries waiting to summarize
          </ThemedText>
        </Pressable>
        {queueNote ? (
          <ThemedText style={styles.note} themeColor="textMuted">
            {queueNote}
          </ThemedText>
        ) : null}

        <ThemedText style={styles.sectionLabel} themeColor="textMuted">
          Log
        </ThemedText>
        {log.length === 0 ? (
          <ThemedText style={styles.note} themeColor="textMuted">
            Nothing to report. Every attempt so far has gone through.
          </ThemedText>
        ) : (
          log.map((line) => (
            <View
              key={line.id}
              style={[styles.field, { backgroundColor: theme.backgroundElement }]}>
              <ThemedText style={styles.fieldLabel} themeColor="textMuted">
                {formatShortDate(line.entryDate)} · attempt {line.attempt} ·{' '}
                {new Date(line.createdAt).toLocaleTimeString()} ·{' '}
                {line.retryable ? 'gateway problem' : 'rejected'}
              </ThemedText>
              <ThemedText type="small">{line.message}</ThemedText>
            </View>
          ))
        )}
        {log.length > 0 ? (
          <Pressable
            onPress={() => {
              void (async () => {
                await clearProcessingLog();
                setLog([]);
              })();
            }}
            style={({ pressed }) => [
              styles.row,
              { backgroundColor: pressed ? theme.backgroundSelected : theme.backgroundElement },
            ]}>
            <ThemedText type="smallBold">Clear log</ThemedText>
            <ThemedText type="small" themeColor="textMuted">
              {log.length} {log.length === 1 ? 'line' : 'lines'}
            </ThemedText>
          </Pressable>
        ) : null}

        <ThemedText style={styles.note} themeColor="textMuted">
          The secret is kept in the device keystore, never in the diary database.
          Your Gemini key stays on the gateway and never reaches this app.
        </ThemedText>

        <ThemedText style={styles.sectionLabel} themeColor="textMuted">
          Data
        </ThemedText>
        <Pressable
          onPress={onExport}
          disabled={exporting}
          style={({ pressed }) => [
            styles.row,
            { backgroundColor: pressed ? theme.backgroundSelected : theme.backgroundElement },
          ]}>
          <ThemedText type="smallBold">Export</ThemedText>
          <View style={styles.rowRight}>
            <ThemedText type="small" themeColor="textMuted">
              {exporting ? 'Preparing' : 'JSON'}
            </ThemedText>
            <MaterialCommunityIcons name="chevron-right" size={18} color={theme.textMuted} />
          </View>
        </Pressable>

        <ThemedText style={styles.note} themeColor="textMuted">
          App lock and tag management arrive in a later phase.
        </ThemedText>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  modes: { flexDirection: 'row', borderRadius: Radius.small, padding: Spacing.one },
  mode: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: Spacing.two,
    borderRadius: Radius.small,
  },
  container: { flex: 1 },
  header: { paddingHorizontal: Spacing.four, paddingVertical: Spacing.three },
  screenTitle: Typography.title,
  content: { paddingHorizontal: Spacing.four, paddingBottom: Spacing.six, gap: Spacing.two },
  profile: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three, marginBottom: Spacing.four },
  avatarWrap: { width: 56, height: 56 },
  avatar: { width: 56, height: 56, borderRadius: 28, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  avatarImage: { width: 56, height: 56, borderRadius: 28 },
  avatarEditBadge: {
    position: 'absolute',
    right: -2,
    bottom: -2,
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 2,
  },
  profileText: { flex: 1 },
  nameInput: { ...Typography.title, paddingVertical: 0 },
  streak: Typography.caption,
  sectionLabel: { ...Typography.caption, textTransform: 'uppercase', letterSpacing: 0.8, paddingHorizontal: Spacing.two },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: Spacing.three,
    paddingHorizontal: Spacing.three,
    borderRadius: Radius.small,
  },
  rowRight: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one },
  field: { borderRadius: Radius.small, paddingHorizontal: Spacing.three, paddingVertical: Spacing.two, gap: 2 },
  fieldLabel: Typography.caption,
  fieldInput: { ...Typography.body, paddingVertical: Spacing.one },
  reminderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.three,
    paddingVertical: Spacing.one,
  },
  reminderText: { flex: 1, gap: 1 },
  times: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two, paddingTop: Spacing.one },
  time: {
    paddingVertical: 6,
    paddingHorizontal: Spacing.three,
    borderRadius: Radius.small,
    borderWidth: StyleSheet.hairlineWidth,
  },
  customTime: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two, paddingTop: Spacing.two },
  input: {
    ...Typography.body,
    borderRadius: Radius.small,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
  smallButton: {
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.three,
    borderRadius: Radius.small,
  },
  note: { ...Typography.caption, paddingHorizontal: Spacing.two, paddingTop: Spacing.three },
});
