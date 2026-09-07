import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { EmptyState } from '@/components/ui/empty-state';
import { LoadFailure } from '@/components/ui/load-failure';
import { Radius, Spacing, Typography } from '@/constants/theme';
import {
  listDeletedEntries,
  purgeDeletedEntries,
  purgeEntry,
  restoreEntry,
} from '@/db/repositories/entries';
import { useTheme } from '@/hooks/use-theme';
import { entryHeadline, formatShortDate } from '@/lib/date';
import { reportLoadFailure } from '@/lib/load';
import type { Entry } from '@/types/entry';

/**
 * Deleting is soft, so the row survives and this is where it waits. Restoring
 * brings back the writing but not the structure the model derived from it -
 * that was removed on delete and is rebuilt by summarizing again. The screen
 * says so rather than letting the user discover it.
 */
export default function TrashScreen() {
  const theme = useTheme();
  const router = useRouter();

  const [entries, setEntries] = useState<Entry[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const found = await listDeletedEntries();
        if (!active) return;
        setEntries(found);
        setLoadError(null);
        setLoaded(true);
      } catch (error) {
        // "Nothing deleted" and "I could not read the trash" are the same
        // picture, and the second one is alarming when it is wrong - this is
        // the screen someone opens when they think an entry has gone.
        if (!active) return;
        setLoadError(reportLoadFailure('trash', error));
        setLoaded(true);
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  /**
   * Every action here waits for the write before it changes the list.
   *
   * They used to drop the row from the list first and let the promise go
   * unhandled, so a failed write looked exactly like a successful one: the
   * entry vanished from the trash and, being neither restored nor removed, was
   * reachable from nowhere until the screen was opened again. On the one
   * screen in the app whose whole job is getting an entry back, an action that
   * silently does nothing is the worst thing it could do.
   */
  const act = (task: () => Promise<void>, failure: string) => {
    void task().catch((error: unknown) => {
      Alert.alert(failure, reportLoadFailure('trash', error));
    });
  };

  const onRestore = (entry: Entry) => {
    act(async () => {
      const restored = await restoreEntry(entry.id);
      // Guarded on `status = 'deleted'`, so a stale id changes no rows. Saying
      // "restored" then would be a claim about a row that was never touched.
      if (!restored) {
        Alert.alert('Already restored', 'This entry is not in the trash any more.');
      }
      setEntries((current) => current.filter((row) => row.id !== entry.id));
    }, 'Could not restore that entry');
  };

  const onPurge = (entry: Entry) => {
    Alert.alert(
      'Delete forever',
      'This removes what you wrote on ' +
        `${formatShortDate(entry.entryDate)}. It cannot be undone, and it is not in any export you made after this point.`,
      [
        { text: 'Keep it', style: 'cancel' },
        {
          text: 'Delete forever',
          style: 'destructive',
          onPress: () => {
            act(async () => {
              await purgeEntry(entry.id);
              setEntries((current) => current.filter((row) => row.id !== entry.id));
            }, 'Could not delete that entry');
          },
        },
      ],
    );
  };

  const onEmpty = () => {
    Alert.alert(
      'Empty the trash',
      `This removes ${entries.length} ${entries.length === 1 ? 'entry' : 'entries'} for good. It cannot be undone.`,
      [
        { text: 'Keep them', style: 'cancel' },
        {
          text: 'Empty',
          style: 'destructive',
          onPress: () => {
            act(async () => {
              await purgeDeletedEntries();
              setEntries([]);
            }, 'Could not empty the trash');
          },
        },
      ],
    );
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={12} accessibilityLabel="Back">
          <MaterialCommunityIcons name="arrow-left" size={22} color={theme.text} />
        </Pressable>
        <View style={styles.headerText}>
          <ThemedText style={styles.heading}>Trash</ThemedText>
          <ThemedText style={styles.subheading} themeColor="textMuted">
            Deleted entries stay here until you remove them.
          </ThemedText>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <LoadFailure message={loadError} />

        {loadError ? null : entries.length === 0 ? (
          loaded ? (
            <EmptyState
              icon="trash-can-outline"
              title="Nothing deleted"
              body="Entries you delete wait here so you can put them back."
            />
          ) : null
        ) : (
          <>
            {entries.map((entry) => (
              <View
                key={entry.id}
                style={[styles.card, { backgroundColor: theme.backgroundElement }]}>
                <ThemedText style={styles.cardMeta} themeColor="textMuted">
                  {formatShortDate(entry.entryDate)}
                </ThemedText>
                <ThemedText type="small" numberOfLines={3}>
                  {entryHeadline(entry.rawText, entry.title)}
                </ThemedText>
                <View style={styles.actions}>
                  <Pressable
                    onPress={() => onRestore(entry)}
                    style={({ pressed }) => [
                      styles.action,
                      {
                        borderColor: theme.border,
                        backgroundColor: pressed ? theme.backgroundSelected : 'transparent',
                      },
                    ]}>
                    <MaterialCommunityIcons
                      name="restore"
                      size={16}
                      color={theme.text}
                    />
                    <ThemedText type="smallBold">Restore</ThemedText>
                  </Pressable>
                  <Pressable
                    onPress={() => onPurge(entry)}
                    style={({ pressed }) => [
                      styles.action,
                      {
                        borderColor: theme.border,
                        backgroundColor: pressed ? theme.backgroundSelected : 'transparent',
                      },
                    ]}>
                    <MaterialCommunityIcons
                      name="delete-forever-outline"
                      size={16}
                      color={theme.danger}
                    />
                    <ThemedText type="smallBold" style={{ color: theme.danger }}>
                      Delete forever
                    </ThemedText>
                  </Pressable>
                </View>
              </View>
            ))}

            <ThemedText style={styles.note} themeColor="textMuted">
              Restoring brings back what you wrote. The summary and tags the app
              worked out are rebuilt the next time you summarize the entry.
            </ThemedText>

            <Pressable
              onPress={onEmpty}
              style={({ pressed }) => [
                styles.row,
                { backgroundColor: pressed ? theme.backgroundSelected : theme.backgroundElement },
              ]}>
              <ThemedText type="smallBold" style={{ color: theme.danger }}>
                Empty trash
              </ThemedText>
              <ThemedText type="small" themeColor="textMuted">
                {entries.length} {entries.length === 1 ? 'entry' : 'entries'}
              </ThemedText>
            </Pressable>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    gap: Spacing.three,
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.three,
  },
  headerText: { flex: 1, gap: 2 },
  heading: Typography.title,
  subheading: Typography.caption,
  content: { paddingHorizontal: Spacing.four, paddingBottom: Spacing.six, gap: Spacing.two },
  card: {
    borderRadius: Radius.small,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.three,
    gap: Spacing.two,
  },
  cardMeta: Typography.caption,
  actions: { flexDirection: 'row', gap: Spacing.two, paddingTop: Spacing.one },
  action: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
    borderWidth: 1,
    borderRadius: Radius.small,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: Spacing.three,
    paddingHorizontal: Spacing.three,
    borderRadius: Radius.small,
  },
  note: { ...Typography.caption, paddingHorizontal: Spacing.two, paddingTop: Spacing.three },
});
