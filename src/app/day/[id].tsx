import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { EventRow } from '@/components/diary/event-row';
import { ExpenseSummary } from '@/components/diary/expense-summary';
import { StatusBadge } from '@/components/diary/status-badge';
import { TagPill } from '@/components/diary/tag-pill';
import { ThemedText } from '@/components/themed-text';
import { LoadFailure } from '@/components/ui/load-failure';
import { Radius, Spacing, Typography } from '@/constants/theme';
import { deleteEntry, getEntryById } from '@/db/repositories/entries';
import { listEventsForEntry, type EventRecord } from '@/db/repositories/events';
import { listTagsForEntry } from '@/db/repositories/tags';
import { useProcessingTick } from '@/hooks/use-processing';
import { useTheme } from '@/hooks/use-theme';
import { countWords, entryHeadline, formatShortDate } from '@/lib/date';
import { reportLoadFailure } from '@/lib/load';
import type { Entry } from '@/types/entry';

export default function DayDetailScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const entryId = Number(id);
  const tick = useProcessingTick();

  const [entry, setEntry] = useState<Entry | null>(null);
  const [events, setEvents] = useState<EventRecord[]>([]);
  const [tags, setTags] = useState<string[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      // Referencing the queue tick here is what re-runs this while an entry
      // finishes summarizing behind the screen.
      void tick;

      (async () => {
        try {
          const [found, foundEvents, foundTags] = await Promise.all([
            getEntryById(entryId),
            listEventsForEntry(entryId),
            listTagsForEntry(entryId),
          ]);
          if (!active) return;
          setEntry(found && found.status !== 'deleted' ? found : null);
          setEvents(foundEvents);
          setTags(foundTags);
          setLoadError(null);
          setLoaded(true);
        } catch (error) {
          // The catch used to sit on the promise and only log. `loaded` never
          // became true, so an unreadable entry drew a header with nothing
          // under it and stayed that way - no message, no route out. An entry
          // that could not be read must not look like an entry that is gone,
          // and neither may look like a hung screen.
          if (!active) return;
          setLoadError(reportLoadFailure('day', error));
          setLoaded(true);
        }
      })();

      return () => {
        active = false;
      };
    }, [entryId, tick]),
  );

  const confirmDelete = () => {
    Alert.alert('Delete this entry?', 'It will be removed from your diary.', [
      { text: 'Keep', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          await deleteEntry(entryId);
          router.back();
        },
      },
    ]);
  };

  if (!entry) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]}>
        <View style={styles.header}>
          <Pressable onPress={() => router.back()} hitSlop={12} accessibilityLabel="Back">
            <MaterialCommunityIcons name="arrow-left" size={22} color={theme.text} />
          </Pressable>
        </View>
        {loadError ? (
          <View style={styles.failure}>
            <LoadFailure message={loadError} />
          </View>
        ) : loaded ? (
          <View style={styles.missing}>
            <ThemedText type="smallBold">Entry not found</ThemedText>
            <ThemedText type="small" themeColor="textSecondary">
              It may have been deleted.
            </ThemedText>
          </View>
        ) : null}
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={12} accessibilityLabel="Back">
          <MaterialCommunityIcons name="arrow-left" size={22} color={theme.text} />
        </Pressable>
        <ThemedText style={styles.headerTitle}>Day detail</ThemedText>
        <Pressable onPress={confirmDelete} hitSlop={12} accessibilityLabel="Delete entry">
          <MaterialCommunityIcons name="dots-vertical" size={22} color={theme.text} />
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <ThemedText style={styles.title}>{entryHeadline(entry.rawText, entry.title)}</ThemedText>
        <View style={styles.metaRow}>
          <ThemedText style={styles.meta} themeColor="textSecondary">
            {formatShortDate(entry.entryDate)} · {countWords(entry.rawText)} words
            {events.length > 0 ? ` · ${events.length} events` : ''}
          </ThemedText>
          <StatusBadge status={entry.processingStatus} />
        </View>

        {entry.summary ? (
          <View style={styles.section}>
            <ThemedText style={styles.sectionLabel} themeColor="textMuted">
              Summary
            </ThemedText>
            <ThemedText style={styles.body}>{entry.summary}</ThemedText>
          </View>
        ) : null}

        {events.length > 0 ? (
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <ThemedText style={styles.sectionLabel} themeColor="textMuted">
                Extracted events
              </ThemedText>
              <Pressable
                onPress={() => router.push({ pathname: '/review', params: { id: String(entryId) } })}
                hitSlop={8}>
                <ThemedText style={[styles.edit, { color: theme.accent }]}>Edit</ThemedText>
              </Pressable>
            </View>
            <ExpenseSummary events={events} />
            {events.map((event) => (
              <EventRow key={event.id} event={event} />
            ))}
          </View>
        ) : null}

        {tags.length > 0 ? (
          <View style={styles.tags}>
            {tags.map((tag) => (
              <TagPill key={tag} label={tag} />
            ))}
          </View>
        ) : null}

        <View style={[styles.divider, { backgroundColor: theme.border }]} />

        <ThemedText style={styles.sectionLabel} themeColor="textMuted">
          What you wrote
        </ThemedText>
        <ThemedText style={styles.body}>{entry.rawText.trim()}</ThemedText>

        <Pressable
          onPress={() => router.push({ pathname: '/write', params: { id: String(entryId) } })}
          style={({ pressed }) => [
            styles.editButton,
            {
              borderColor: theme.border,
              backgroundColor: pressed ? theme.backgroundSelected : theme.backgroundElement,
            },
          ]}>
          <MaterialCommunityIcons name="pencil-outline" size={16} color={theme.text} />
          <ThemedText type="smallBold">Edit</ThemedText>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.three,
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.three,
  },
  headerTitle: { ...Typography.label, flex: 1, textAlign: 'center' },
  content: { paddingHorizontal: Spacing.four, paddingBottom: Spacing.six, gap: Spacing.two },
  title: Typography.display,
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.three },
  meta: Typography.caption,
  section: { gap: Spacing.one, marginTop: Spacing.three },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sectionLabel: { ...Typography.caption, textTransform: 'uppercase', letterSpacing: 0.8 },
  edit: Typography.caption,
  body: Typography.body,
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two, marginTop: Spacing.three },
  divider: { height: StyleSheet.hairlineWidth, marginVertical: Spacing.four },
  editButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: Spacing.two,
    marginTop: Spacing.four,
    paddingVertical: Spacing.three,
    borderRadius: Radius.small,
    borderWidth: StyleSheet.hairlineWidth,
  },
  missing: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: Spacing.one },
  failure: { paddingHorizontal: Spacing.four },
});
