import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { EmptyState } from '@/components/ui/empty-state';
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

  useEffect(() => {
    let active = true;
    (async () => {
      const found = await listDeletedEntries();
      if (!active) return;
      setEntries(found);
      setLoaded(true);
    })().catch((error: unknown) => reportLoadFailure('trash', error));
    return () => {
      active = false;
    };
  }, []);

  const onRestore = (entry: Entry) => {
    void (async () => {
      await restoreEntry(entry.id);
      setEntries((current) => current.filter((row) => row.id !== entry.id));
    })();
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
            void (async () => {
              await purgeEntry(entry.id);
              setEntries((current) => current.filter((row) => row.id !== entry.id));
            })();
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
            void (async () => {
              await purgeDeletedEntries();
              setEntries([]);
            })();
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
        {entries.length === 0 ? (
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
