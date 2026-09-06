import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Alert, Image, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { SettingsRow } from '@/components/ui/settings-row';
import { PROCESSING_LABEL } from '@/constants/categories';
import { Radius, Spacing, Typography } from '@/constants/theme';
import {
  listDeletedEntries,
  listEntryDates,
  listProcessingEntries,
} from '@/db/repositories/entries';
import { countEscalations } from '@/db/repositories/escalations';
import {
  clearProcessingLog,
  listProcessingLog,
  type ProcessingLogRecord,
} from '@/db/repositories/processing-log';
import { SETTING_USER_NAME, getSetting, setSetting } from '@/db/repositories/settings';
import { getAvatarUri, pickAvatarFromLibrary, removeAvatar, takeAvatarPhoto } from '@/services/avatar';
import { useProcessingTick } from '@/hooks/use-processing';
import { reportLoadFailure } from '@/lib/load';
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
import { describeOutcome, importEntriesFromJson } from '@/services/import/json';
import { clearQueue } from '@/services/processing/queue';
import { formatShortDate } from '@/lib/date';
import { setThemeMode, type ThemeMode } from '@/store/theme';
import { currentStreak } from '@/lib/streak';
import type { Entry } from '@/types/entry';

const MODE_LABEL: Record<ThemeMode, string> = {
  system: 'System',
  light: 'Light',
  dark: 'Dark',
};

/** The icon repeats what the label says. Neither carries the choice alone. */
const MODE_ICON: Record<ThemeMode, React.ComponentProps<typeof MaterialCommunityIcons>['name']> = {
  system: 'theme-light-dark',
  light: 'white-balance-sunny',
  dark: 'moon-waning-crescent',
};

export default function SettingsScreen() {
  const theme = useTheme();
  const themeMode = useThemeMode();
  const router = useRouter();

  const [name, setName] = useState('');
  const [avatarUri, setAvatarUri] = useState<string | null>(null);
  const [streak, setStreak] = useState(0);
  const [exporting, setExporting] = useState(false);
  const [importing, setImporting] = useState(false);
  const [gatewayUrl, setGatewayUrl] = useState('');
  const [secret, setSecret] = useState('');
  const [checking, setChecking] = useState(false);
  const [checkResult, setCheckResult] = useState<string | null>(null);
  const [queueNote, setQueueNote] = useState<string | null>(null);
  const [queue, setQueue] = useState<Entry[]>([]);
  const [indexing, setIndexing] = useState(false);
  const [indexNote, setIndexNote] = useState<string | null>(null);
  const [log, setLog] = useState<ProcessingLogRecord[]>([]);
  const [trashCount, setTrashCount] = useState(0);
  const [escalationCount, setEscalationCount] = useState(0);

  // The queue writes to SQLite, not to this screen, so the tick is what tells
  // the list something moved while it is open.
  const tick = useProcessingTick();

  // Both counts change on the screen the row opens, so they are read on focus
  // rather than on mount - coming back from Trash must not show the old number.
  useFocusEffect(
    useCallback(() => {
      let active = true;
      (async () => {
        const [deleted, escalations] = await Promise.all([
          listDeletedEntries(),
          countEscalations(),
        ]);
        if (!active) return;
        setTrashCount(deleted.length);
        setEscalationCount(escalations);
      })().catch((error: unknown) => reportLoadFailure('settings', error));
      return () => {
        active = false;
      };
    }, []),
  );

  useEffect(() => {
    let active = true;

    (async () => {
      const [pending, entries] = await Promise.all([listProcessingEntries(), listProcessingLog()]);
      if (!active) return;
      setQueue(pending);
      setLog(entries);
    })().catch((error: unknown) => reportLoadFailure('settings', error));

    return () => {
      active = false;
    };
  }, [tick]);

  useEffect(() => {
    let active = true;

    (async () => {
      const [storedName, dates, url, storedSecret, storedAvatar] = await Promise.all([
        getSetting(SETTING_USER_NAME),
        listEntryDates(),
        getBackendUrl(),
        getApiSecret(),
        getAvatarUri(),
      ]);
      if (!active) return;
      setName(storedName ?? '');
      setStreak(currentStreak(dates));
      setGatewayUrl(url ?? '');
      setSecret(storedSecret ?? '');
      setAvatarUri(storedAvatar);
    })().catch((error: unknown) => reportLoadFailure('settings', error));

    return () => {
      active = false;
    };
  }, []);

  const onEditAvatar = () => {
    const options: { text: string; style?: 'default' | 'cancel' | 'destructive'; onPress?: () => void }[] = [
      {
        text: 'Choose from library',
        onPress: () => {
          void (async () => {
            const uri = await pickAvatarFromLibrary();
            if (uri) setAvatarUri(uri);
          })().catch((error: unknown) => reportLoadFailure('settings', error));
        },
      },
      {
        text: 'Take photo',
        onPress: () => {
          void (async () => {
            const uri = await takeAvatarPhoto();
            if (uri) setAvatarUri(uri);
          })().catch((error: unknown) => reportLoadFailure('settings', error));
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
          })().catch((error: unknown) => reportLoadFailure('settings', error));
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
            })().catch((error: unknown) => reportLoadFailure('settings', error));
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

  const onImport = async () => {
    setImporting(true);
    try {
      const result = await importEntriesFromJson();
      if (!result.picked) {
        // Cancelling is not a failure and should not look like one.
        if (result.reason !== 'No file chosen.') Alert.alert('Nothing imported', result.reason);
        return;
      }
      Alert.alert('Import finished', describeOutcome(result.outcome));
      // The new rows are already in SQLite; this is what puts them on screen.
      setTrashCount((await listDeletedEntries()).length);
    } catch (error) {
      Alert.alert(
        'Import failed',
        error instanceof Error ? error.message : 'The file could not be read.',
      );
    } finally {
      setImporting(false);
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
        <View style={styles.modes} accessibilityRole="radiogroup">
          {(['system', 'light', 'dark'] as ThemeMode[]).map((mode) => {
            const active = themeMode === mode;
            return (
              <Pressable
                key={mode}
                onPress={() => void setThemeMode(mode)}
                accessibilityRole="radio"
                accessibilityState={{ selected: active }}
                accessibilityLabel={MODE_LABEL[mode]}
                style={({ pressed }) => [
                  styles.mode,
                  {
                    borderColor: active ? theme.accent : theme.border,
                    backgroundColor:
                      active || pressed ? theme.backgroundSelected : theme.backgroundElement,
                  },
                ]}>
                <MaterialCommunityIcons
                  name={MODE_ICON[mode]}
                  size={22}
                  color={active ? theme.accent : theme.textSecondary}
                />
                <ThemedText type="smallBold" themeColor={active ? 'text' : 'textMuted'}>
                  {MODE_LABEL[mode]}
                </ThemedText>
              </Pressable>
            );
          })}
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
            onChangeText={setGatewayUrl}
            // Saved when the field is left, not on every keystroke: storing
            // "http://192.168.3" the moment it is typed means navigating away
            // mid-edit leaves a saved address that cannot work.
            onEndEditing={() => void setBackendUrl(gatewayUrl)}
            onBlur={() => void setBackendUrl(gatewayUrl)}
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
            onChangeText={setSecret}
            onEndEditing={() => void setApiSecret(secret)}
            onBlur={() => void setApiSecret(secret)}
            placeholder="Bearer token from the gateway"
            placeholderTextColor={theme.textMuted}
            autoCapitalize="none"
            autoCorrect={false}
            secureTextEntry
          />
        </View>
        <SettingsRow
          icon="lan-connect"
          title="Test connection"
          value={checking ? 'Checking' : null}
          disabled={checking}
          onPress={() => {
            void (async () => {
              setChecking(true);
              setCheckResult(null);
              // Both fields save on blur, and tapping this does not always
              // blur them, so what is on screen is what gets tested.
              await Promise.all([setBackendUrl(gatewayUrl), setApiSecret(secret)]);
              const result = await testGateway();
              setCheckResult(
                result.ok
                  ? result.secretChecked
                    ? `${result.url} answered and the secret matches. Model: ${result.model}`
                    : `${result.url} answered, but it is too old to check the secret. Model: ${result.model}`
                  : result.reason,
              );
              setChecking(false);
            })().catch((error: unknown) => reportLoadFailure('settings', error));
          }}
        />
        {checkResult ? (
          <ThemedText style={styles.note} themeColor="textMuted">
            {checkResult}
          </ThemedText>
        ) : null}

        <SettingsRow
          icon="database-search-outline"
          title="Prepare search"
          value={indexing ? 'Working' : 'Older entries'}
          disabled={indexing}
          onPress={() => void onPrepareSearch()}
        />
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
        <SettingsRow
          icon="trash-can-outline"
          title="Clear queue"
          hint="Stops entries waiting to summarize"
          tone="danger"
          onPress={onClearQueue}
        />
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
          <SettingsRow
            icon="notebook-remove-outline"
            title="Clear log"
            value={`${log.length} ${log.length === 1 ? 'line' : 'lines'}`}
            onPress={() => {
              void (async () => {
                await clearProcessingLog();
                setLog([]);
              })().catch((error: unknown) => reportLoadFailure('settings', error));
            }}
          />
        ) : null}

        <ThemedText style={styles.sectionLabel} themeColor="textMuted">
          Answering
        </ThemedText>
        <SettingsRow
          icon="comment-question-outline"
          title="Hard questions"
          value={escalationCount === 0 ? 'None yet' : `${escalationCount} logged`}
          chevron
          onPress={() => router.push('/escalations')}
        />
        <ThemedText style={styles.note} themeColor="textMuted">
          Questions the app could not answer offline, most repeated first. It is
          the list of things worth teaching it next.
        </ThemedText>

        <ThemedText style={styles.note} themeColor="textMuted">
          The secret is kept in the device keystore, never in the diary database.
          Your Gemini key stays on the gateway and never reaches this app.
        </ThemedText>

        <ThemedText style={styles.sectionLabel} themeColor="textMuted">
          Data
        </ThemedText>
        <SettingsRow
          icon="tray-arrow-down"
          title="Export"
          value={exporting ? 'Preparing' : 'JSON'}
          disabled={exporting}
          chevron
          onPress={() => void onExport()}
        />
        <SettingsRow
          icon="tray-arrow-up"
          title="Import"
          value={importing ? 'Reading' : 'JSON'}
          disabled={importing}
          chevron
          onPress={() => void onImport()}
        />
        <ThemedText style={styles.note} themeColor="textMuted">
          Import only adds. An entry already here is left exactly as it is, so
          the same file can be imported twice without doubling anything.
        </ThemedText>

        <SettingsRow
          icon="database-search-outline"
          title="Database"
          value="Inspect"
          chevron
          onPress={() => router.push('/recover')}
        />
        <ThemedText style={styles.note} themeColor="textMuted">
          Reads the database directly, without migrating it, and can copy it out.
          Use it when a screen looks empty: an entry the app cannot read is not
          an entry that is gone.
        </ThemedText>

        <SettingsRow
          icon="delete-outline"
          title="Trash"
          value={
            trashCount === 0 ? 'Empty' : `${trashCount} ${trashCount === 1 ? 'entry' : 'entries'}`
          }
          chevron
          onPress={() => router.push('/trash')}
        />
        <ThemedText style={styles.note} themeColor="textMuted">
          Deleting an entry moves it to the trash. Nothing leaves the phone until
          you remove it there.
        </ThemedText>

        <ThemedText style={styles.note} themeColor="textMuted">
          App lock and reminders arrive with the installable build. Tag
          management is still to come.
        </ThemedText>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  modes: { flexDirection: 'row', gap: Spacing.two },
  mode: {
    flex: 1,
    alignItems: 'center',
    gap: Spacing.two,
    paddingVertical: Spacing.three,
    borderRadius: Radius.medium,
    borderWidth: StyleSheet.hairlineWidth,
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
  field: { borderRadius: Radius.small, paddingHorizontal: Spacing.three, paddingVertical: Spacing.two, gap: 2 },
  fieldLabel: Typography.caption,
  fieldInput: { ...Typography.body, paddingVertical: Spacing.one },
  note: { ...Typography.caption, paddingHorizontal: Spacing.two, paddingTop: Spacing.three },
});
