import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { subYears } from 'date-fns';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { DayRow } from '@/components/diary/day-row';
import { ThemedText } from '@/components/themed-text';
import { EmptyState } from '@/components/ui/empty-state';
import { Radius, Spacing, Typography } from '@/constants/theme';
import {
  biggestSpendAmount,
  listHighlights,
  onThisDay,
  type Highlight,
  type OnThisDay,
} from '@/db/repositories/highlights';
import { useTheme } from '@/hooks/use-theme';
import { entryHeadline, formatAmount, formatShortDate, toLocalDate } from '@/lib/date';

const HIGHLIGHT_META: Record<Highlight['kind'], { icon: string; label: string }> = {
  busiest: { icon: 'lightning-bolt-outline', label: 'Busiest day' },
  longest: { icon: 'text-long', label: 'Longest entry' },
  'biggest-spend': { icon: 'cash-multiple', label: 'Biggest spend' },
  first: { icon: 'flag-outline', label: 'First entry' },
};

/**
 * The diary read backwards: this day in earlier years, and the handful of
 * days the last twelve months will be remembered by. Everything here is a
 * real entry, so every card is a tap back to it.
 */
export default function HighlightsScreen() {
  const theme = useTheme();
  const router = useRouter();
  const today = toLocalDate();

  const [years, setYears] = useState<OnThisDay[]>([]);
  const [highlights, setHighlights] = useState<Highlight[]>([]);
  const [topSpend, setTopSpend] = useState<number | null>(null);
  const [loaded, setLoaded] = useState(false);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      const range = { start: toLocalDate(subYears(new Date(), 1)), end: today };

      (async () => {
        const [past, best, spend] = await Promise.all([
          onThisDay(today),
          listHighlights(range),
          biggestSpendAmount(range),
        ]);
        if (!active) return;
        setYears(past);
        setHighlights(best);
        setTopSpend(spend);
        setLoaded(true);
      })();

      return () => {
        active = false;
      };
    }, [today]),
  );

  const empty = loaded && years.length === 0 && highlights.length === 0;

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={12} accessibilityLabel="Back">
          <MaterialCommunityIcons name="arrow-left" size={22} color={theme.text} />
        </Pressable>
        <ThemedText style={styles.heading}>Highlights</ThemedText>
        <Pressable
          onPress={() => router.push('/insights')}
          hitSlop={12}
          accessibilityLabel="Insights">
          <MaterialCommunityIcons name="chart-donut" size={20} color={theme.textSecondary} />
        </Pressable>
      </View>

      {empty ? (
        <View style={styles.body}>
          <EmptyState
            icon="star-outline"
            title="Nothing to look back on yet"
            body="Once you have written for a while, this day in earlier years shows up here."
          />
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.content}>
          <View style={styles.section}>
            <ThemedText style={styles.sectionLabel} themeColor="textMuted">
              On this day
            </ThemedText>

            {years.length === 0 ? (
              <ThemedText type="small" themeColor="textMuted">
                Nothing written on {formatShortDate(today)} in an earlier year. Come back next
                year.
              </ThemedText>
            ) : (
              years.map((year) => (
                <View key={year.yearsAgo} style={styles.yearGroup}>
                  <ThemedText type="smallBold">
                    {year.yearsAgo === 1 ? 'A year ago' : `${year.yearsAgo} years ago`}
                  </ThemedText>
                  {year.entries.map((entry) => (
                    <DayRow
                      key={entry.id}
                      entry={entry}
                      onPress={() => router.push(`/day/${entry.id}`)}
                    />
                  ))}
                </View>
              ))
            )}
          </View>

          {highlights.length > 0 ? (
            <View style={styles.section}>
              <ThemedText style={styles.sectionLabel} themeColor="textMuted">
                The last twelve months
              </ThemedText>

              {highlights.map((highlight) => {
                const meta = HIGHLIGHT_META[highlight.kind];
                // Only the spend card has a number worth putting up front.
                const amount =
                  highlight.kind === 'biggest-spend' ? formatAmount(topSpend) : null;

                return (
                  <Pressable
                    key={highlight.kind}
                    onPress={() => router.push(`/day/${highlight.entryId}`)}
                    style={({ pressed }) => [
                      styles.card,
                      {
                        borderColor: theme.border,
                        backgroundColor: pressed
                          ? theme.backgroundSelected
                          : theme.backgroundElement,
                      },
                    ]}>
                    <MaterialCommunityIcons
                      name={meta.icon as never}
                      size={18}
                      color={theme.textSecondary}
                    />
                    <View style={styles.cardText}>
                      <ThemedText type="small" themeColor="textMuted">
                        {meta.label} · {formatShortDate(highlight.entryDate)}
                      </ThemedText>
                      <ThemedText style={styles.cardTitle} numberOfLines={1}>
                        {entryHeadline('', highlight.title)}
                      </ThemedText>
                      <ThemedText type="small" themeColor="textMuted">
                        {amount ? `${amount} · ` : ''}
                        {highlight.detail}
                      </ThemedText>
                    </View>
                    <MaterialCommunityIcons
                      name="chevron-right"
                      size={18}
                      color={theme.textMuted}
                    />
                  </Pressable>
                );
              })}
            </View>
          ) : null}
        </ScrollView>
      )}
    </SafeAreaView>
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
  content: { paddingHorizontal: Spacing.four, paddingBottom: Spacing.six, gap: Spacing.four },
  section: { gap: Spacing.two },
  sectionLabel: Typography.caption,
  yearGroup: { gap: Spacing.one },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    padding: Spacing.three,
    borderRadius: Radius.medium,
    borderWidth: StyleSheet.hairlineWidth,
  },
  cardText: { flex: 1, gap: 1 },
  cardTitle: Typography.label,
});
