import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { CategoryBars } from '@/components/insights/category-bars';
import { ThemedText } from '@/components/themed-text';
import { EmptyState } from '@/components/ui/empty-state';
import { CATEGORY_META, ENTITY_TYPE_LABEL } from '@/constants/categories';
import { Radius, Spacing, Typography } from '@/constants/theme';
import {
  countEntityCategories,
  getEntitySummary,
  listEntityEvents,
  type EntityCategoryCount,
  type EntityEvent,
  type EntitySummary,
} from '@/db/repositories/entities';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useTheme } from '@/hooks/use-theme';
import { formatAmount, formatShortDate } from '@/lib/date';

/**
 * One person, place or thing, and everything the diary knows about it. Every
 * row is a tap back to the entry it came from - the page states nothing it
 * cannot show you the source of.
 */
export default function EntityScreen() {
  const theme = useTheme();
  const scheme = useColorScheme();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const entityId = Number(id);

  const [summary, setSummary] = useState<EntitySummary | null>(null);
  const [categories, setCategories] = useState<EntityCategoryCount[]>([]);
  const [events, setEvents] = useState<EntityEvent[]>([]);
  const [loaded, setLoaded] = useState(false);

  useFocusEffect(
    useCallback(() => {
      let active = true;

      (async () => {
        const [found, counted, history] = await Promise.all([
          getEntitySummary(entityId),
          countEntityCategories(entityId),
          listEntityEvents(entityId),
        ]);
        if (!active) return;
        setSummary(found);
        setCategories(counted);
        setEvents(history);
        setLoaded(true);
      })();

      return () => {
        active = false;
      };
    }, [entityId]),
  );

  const header = (
    <View style={styles.header}>
      <Pressable onPress={() => router.back()} hitSlop={12} accessibilityLabel="Back">
        <MaterialCommunityIcons name="arrow-left" size={22} color={theme.text} />
      </Pressable>
      <ThemedText style={styles.heading} numberOfLines={1}>
        {summary?.entity.name ?? 'Entity'}
      </ThemedText>
    </View>
  );

  if (loaded && !summary) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]}>
        {header}
        <View style={styles.body}>
          <EmptyState
            icon="help-circle-outline"
            title="Not in your diary"
            body="This name has no entries behind it any more. It may have been in an entry you deleted."
          />
        </View>
      </SafeAreaView>
    );
  }

  // The aliases are the writer's own words for this thing, so they belong on
  // the page: they are why "my bike" and "the bike" are one history.
  const otherNames = (summary?.aliases ?? []).filter(
    (alias) => alias !== summary?.entity.name.toLowerCase(),
  );

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]}>
      {header}

      <ScrollView contentContainerStyle={styles.content}>
        {summary ? (
          <>
            <ThemedText type="small" themeColor="textMuted">
              {ENTITY_TYPE_LABEL[summary.entity.type]}
              {summary.firstSeen
                ? ` · since ${formatShortDate(summary.firstSeen)}`
                : ''}
            </ThemedText>

            <View style={styles.tiles}>
              <Tile label="Mentions" value={`${summary.events}`} />
              <Tile label="Entries" value={`${summary.entries}`} />
              {summary.spend !== null ? (
                <Tile label="Spent" value={formatAmount(summary.spend) ?? '-'} />
              ) : null}
            </View>

            {otherNames.length > 0 ? (
              <View style={styles.section}>
                <ThemedText style={styles.sectionLabel} themeColor="textMuted">
                  Also written as
                </ThemedText>
                <View style={styles.pills}>
                  {otherNames.map((alias) => (
                    <View
                      key={alias}
                      style={[styles.pill, { backgroundColor: theme.backgroundElement }]}>
                      <ThemedText type="small">{alias}</ThemedText>
                    </View>
                  ))}
                </View>
              </View>
            ) : null}

            {categories.length > 0 ? (
              <View style={styles.section}>
                <ThemedText style={styles.sectionLabel} themeColor="textMuted">
                  What it comes up in
                </ThemedText>
                <CategoryBars
                  rows={categories.map((row) => ({ category: row.category, value: row.count }))}
                  format={(value) => `${value}`}
                />
              </View>
            ) : null}

            <View style={styles.section}>
              <ThemedText style={styles.sectionLabel} themeColor="textMuted">
                History
              </ThemedText>

              {events.length === 0 ? (
                <ThemedText type="small" themeColor="textMuted">
                  Nothing recorded yet. Entries mentioning this name have not been summarized.
                </ThemedText>
              ) : (
                events.map((event) => {
                  const meta = CATEGORY_META[event.category];
                  const tint = meta[scheme === 'dark' ? 'dark' : 'light'];
                  const amount = formatAmount(event.amount);

                  return (
                    <Pressable
                      key={event.id}
                      onPress={() => router.push(`/day/${event.entryId}`)}
                      style={({ pressed }) => [
                        styles.event,
                        {
                          borderColor: theme.border,
                          backgroundColor: pressed
                            ? theme.backgroundSelected
                            : theme.backgroundElement,
                        },
                      ]}>
                      <View style={[styles.dot, { backgroundColor: tint }]} />
                      <View style={styles.eventText}>
                        <ThemedText type="small" themeColor="textMuted">
                          {formatShortDate(event.entryDate)} · {meta.label}
                        </ThemedText>
                        <ThemedText style={styles.action}>{event.action}</ThemedText>
                        <ThemedText type="small" themeColor="textMuted">
                          {amount ? `${amount} · ` : ''}
                          {event.sourceText}
                        </ThemedText>
                      </View>
                      <MaterialCommunityIcons
                        name="chevron-right"
                        size={18}
                        color={theme.textMuted}
                      />
                    </Pressable>
                  );
                })
              )}
            </View>
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

function Tile({ label, value }: { label: string; value: string }) {
  const theme = useTheme();
  return (
    <View style={[styles.tile, { backgroundColor: theme.backgroundElement }]}>
      <ThemedText style={styles.tileValue}>{value}</ThemedText>
      <ThemedText type="small" themeColor="textMuted">
        {label}
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.three,
  },
  heading: { ...Typography.title, flex: 1 },
  body: { flex: 1, justifyContent: 'center' },
  content: { paddingHorizontal: Spacing.four, paddingBottom: Spacing.six, gap: Spacing.three },
  tiles: { flexDirection: 'row', gap: Spacing.two },
  tile: { flex: 1, gap: 2, padding: Spacing.three, borderRadius: Radius.medium },
  tileValue: Typography.title,
  section: { gap: Spacing.two },
  sectionLabel: Typography.caption,
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  pill: { paddingVertical: 4, paddingHorizontal: Spacing.two, borderRadius: Radius.small },
  event: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    padding: Spacing.three,
    borderRadius: Radius.medium,
    borderWidth: StyleSheet.hairlineWidth,
  },
  dot: { width: 8, height: 8, borderRadius: 4 },
  eventText: { flex: 1, gap: 1 },
  action: Typography.label,
});
