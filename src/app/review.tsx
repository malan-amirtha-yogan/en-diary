import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { EventEditor } from '@/components/diary/event-editor';
import { EventRow } from '@/components/diary/event-row';
import { ExpenseSummary } from '@/components/diary/expense-summary';
import { TagPill } from '@/components/diary/tag-pill';
import { ThemedText } from '@/components/themed-text';
import { LoadFailure } from '@/components/ui/load-failure';
import { Radius, Spacing, Typography } from '@/constants/theme';
import { getEntryById, setEntryTitle } from '@/db/repositories/entries';
import { listEventsForEntry, updateEvent, type EventPatch, type EventRecord } from '@/db/repositories/events';
import { listTagsForEntry, setEntryTags } from '@/db/repositories/tags';
import { useTheme } from '@/hooks/use-theme';
import { reportLoadFailure } from '@/lib/load';
import type { Entry } from '@/types/entry';

export default function ReviewScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const entryId = Number(id);

  const [entry, setEntry] = useState<Entry | null>(null);
  const [events, setEvents] = useState<EventRecord[]>([]);
  const [tags, setTags] = useState<string[]>([]);
  const [title, setTitle] = useState('');
  const [customTitle, setCustomTitle] = useState('');
  const [newTag, setNewTag] = useState('');
  const [editing, setEditing] = useState<EventRecord | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [reloadToken, setReloadToken] = useState(0);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      // Referencing the token here is what re-runs this after an event edit.
      void reloadToken;

      (async () => {
        try {
          const [found, foundEvents, foundTags] = await Promise.all([
            getEntryById(entryId),
            listEventsForEntry(entryId),
            listTagsForEntry(entryId),
          ]);
          if (!active) return;
          // Filtered like every other screen: a deleted entry is in the trash,
          // and offering to retitle and retag it writes to a row the user
          // believes is gone.
          setEntry(found && found.status !== 'deleted' ? found : null);
          setEvents(foundEvents);
          setTags(foundTags);
          setTitle((current) => current || (found?.title ?? ''));
          setLoadError(null);
          setLoaded(true);
        } catch (error) {
          // Was logged and nothing else, and `!entry` renders a bare coloured
          // rectangle - so a read failure here was an app that had simply
          // stopped, with no message and no way back.
          if (!active) return;
          setLoadError(reportLoadFailure('review', error));
          setLoaded(true);
        }
      })();

      return () => {
        active = false;
      };
    }, [entryId, reloadToken]),
  );

  const onSaveEvent = async (patch: EventPatch) => {
    if (!editing) return;
    await updateEvent(editing.id, patch);
    setEditing(null);
    setReloadToken((token) => token + 1);
  };

  const onDone = async () => {
    const chosen = customTitle.trim() || title.trim();
    if (chosen) await setEntryTitle(entryId, chosen);
    await setEntryTags(entryId, tags);
    router.back();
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
        <View style={styles.headerText}>
          <ThemedText style={styles.heading}>Name this day</ThemedText>
          <ThemedText style={styles.subheading} themeColor="textMuted">
            The first one is already applied. Change it any time.
          </ThemedText>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {entry.suggestedTitles.map((suggestion) => {
          const selected = !customTitle.trim() && suggestion === title;
          return (
            <Pressable
              key={suggestion}
              onPress={() => {
                setTitle(suggestion);
                setCustomTitle('');
              }}
              style={[
                styles.titleChip,
                {
                  borderColor: selected ? theme.accent : theme.border,
                  backgroundColor: selected ? theme.backgroundSelected : theme.backgroundElement,
                },
              ]}>
              <ThemedText style={styles.titleChipText}>{suggestion}</ThemedText>
              {selected ? (
                <MaterialCommunityIcons name="check" size={18} color={theme.accent} />
              ) : null}
            </Pressable>
          );
        })}

        <TextInput
          style={[
            styles.input,
            { color: theme.text, backgroundColor: theme.backgroundElement, borderColor: theme.border },
          ]}
          value={customTitle}
          onChangeText={setCustomTitle}
          placeholder="Write your own title"
          placeholderTextColor={theme.textMuted}
        />

        <ThemedText style={styles.sectionLabel}>Tags found</ThemedText>
        <View style={styles.tags}>
          {tags.map((tag) => (
            <TagPill key={tag} label={tag} onPress={() => setTags(tags.filter((t) => t !== tag))} />
          ))}
        </View>
        <View style={styles.addTagRow}>
          <TextInput
            style={[styles.tagInput, { color: theme.text, backgroundColor: theme.backgroundElement }]}
            value={newTag}
            onChangeText={setNewTag}
            placeholder="Add a tag"
            placeholderTextColor={theme.textMuted}
            autoCapitalize="none"
            onSubmitEditing={() => {
              const cleaned = newTag.trim().toLowerCase();
              if (cleaned && !tags.includes(cleaned)) setTags([...tags, cleaned]);
              setNewTag('');
            }}
          />
        </View>
        <ThemedText style={styles.hint} themeColor="textMuted">
          Tap a tag to remove it.
        </ThemedText>

        {events.length > 0 ? (
          <>
            <ThemedText style={styles.sectionLabel}>Extracted events</ThemedText>
            <ExpenseSummary events={events} />
            {events.map((event) => (
              <EventRow key={event.id} event={event} onEdit={() => setEditing(event)} />
            ))}
          </>
        ) : null}

        <Pressable
          onPress={onDone}
          style={({ pressed }) => [
            styles.save,
            { backgroundColor: pressed ? theme.backgroundSelected : theme.accent },
          ]}>
          <ThemedText type="smallBold" themeColor="accentText">
            Save entry
          </ThemedText>
        </Pressable>
      </ScrollView>

      {/* Keyed and mounted per event: the editor seeds its fields in useState, so one long-lived instance would save the nulls it was born with over the real event. */}
      {editing ? (
        <EventEditor
          key={editing.id}
          event={editing}
          onCancel={() => setEditing(null)}
          onSave={onSaveEvent}
        />
      ) : null}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { flexDirection: 'row', gap: Spacing.three, paddingHorizontal: Spacing.four, paddingVertical: Spacing.three },
  headerText: { flex: 1, gap: 2 },
  heading: Typography.title,
  subheading: Typography.caption,
  content: { paddingHorizontal: Spacing.four, paddingBottom: Spacing.six, gap: Spacing.two },
  titleChip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: Spacing.two,
    paddingVertical: Spacing.three,
    paddingHorizontal: Spacing.three,
    borderRadius: Radius.small,
    borderWidth: StyleSheet.hairlineWidth,
  },
  titleChipText: { ...Typography.label, flex: 1 },
  input: {
    ...Typography.body,
    borderRadius: Radius.small,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.three,
  },
  sectionLabel: { ...Typography.label, marginTop: Spacing.four },
  tags: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  addTagRow: { flexDirection: 'row', gap: Spacing.two },
  tagInput: { ...Typography.caption, flex: 1, borderRadius: Radius.small, paddingHorizontal: Spacing.three, paddingVertical: Spacing.two },
  hint: Typography.caption,
  save: {
    marginTop: Spacing.five,
    paddingVertical: Spacing.three,
    borderRadius: Radius.small,
    alignItems: 'center',
  },
  failure: { paddingHorizontal: Spacing.four },
  missing: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: Spacing.one },
});
