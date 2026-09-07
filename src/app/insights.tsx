import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { CategoryBars } from '@/components/insights/category-bars';
import { ThemedText } from '@/components/themed-text';
import { EmptyState } from '@/components/ui/empty-state';
import { LoadFailure } from '@/components/ui/load-failure';
import { Radius, Spacing, Typography } from '@/constants/theme';
import {
  countByCategory,
  countTotals,
  moneyFlow,
  spendByCategory,
  topEntities,
  topTags,
  type CategoryCount,
  type CategorySpend,
  type EntityCount,
  type MoneyFlow,
  type TagCount,
  type Totals,
} from '@/db/repositories/insights';
import { earliestEntryDate } from '@/db/repositories/entries';
import { useTheme } from '@/hooks/use-theme';
import { formatAmount, toLocalDate } from '@/lib/date';
import { DIARY_FLOOR, PERIOD_LABEL, rangeFor, type Period } from '@/lib/period';
import { reportLoadFailure } from '@/lib/load';

export default function InsightsScreen() {
  const theme = useTheme();
  const router = useRouter();

  const [period, setPeriod] = useState<Period>('month');
  const [totals, setTotals] = useState<Totals | null>(null);
  const [allTime, setAllTime] = useState<Totals | null>(null);
  const [categories, setCategories] = useState<CategoryCount[]>([]);
  const [spend, setSpend] = useState<CategorySpend[]>([]);
  const [entities, setEntities] = useState<EntityCount[]>([]);
  const [tags, setTags] = useState<TagCount[]>([]);
  const [flow, setFlow] = useState<MoneyFlow>({ spent: 0, received: 0, unclear: 0 });
  const [loadError, setLoadError] = useState<string | null>(null);

  const range = useMemo(() => rangeFor(period), [period]);

  useEffect(() => {
    let active = true;

    (async () => {
      // The whole diary starts at its own oldest entry, read from the table.
      // It was a constant, and an entry dated before it - which the editor
      // now allows, and an import always could - was left out of the two
      // headline numbers while being counted by everything else.
      const earliest = await earliestEntryDate();
      const wholeDiary = { start: earliest ?? DIARY_FLOOR, end: toLocalDate(new Date()) };

      const [counted, everything, byCategory, spending, people, tagged, money] = await Promise.all([
        countTotals(range),
        countTotals(wholeDiary),
        countByCategory(range),
        spendByCategory(range),
        topEntities(range),
        topTags(range),
        moneyFlow(range),
      ]);
      if (!active) return;
      setTotals(counted);
      setAllTime(everything);
      setCategories(byCategory);
      setSpend(spending);
      setEntities(people);
      setTags(tagged);
      setFlow(money);
      setLoadError(null);
    })().catch((error: unknown) => {
      // Every figure on this screen is meant to be one SQL counted. A failed
      // read left them all at their initial zeros and drew them anyway, which
      // reads as a month in which nothing happened.
      if (active) setLoadError(reportLoadFailure('insights', error));
    });

    return () => {
      active = false;
    };
  }, [range]);

  const spentTotal = spend.reduce((sum, row) => sum + row.total, 0);
  const empty = totals !== null && totals.entries === 0;

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={12} accessibilityLabel="Back">
          <MaterialCommunityIcons name="arrow-left" size={22} color={theme.text} />
        </Pressable>
        <ThemedText style={styles.heading}>Insights</ThemedText>
      </View>

      <View style={styles.periods} accessibilityRole="radiogroup">
        {(['month', 'previous'] as Period[]).map((option) => {
          const active = period === option;
          return (
            <Pressable
              key={option}
              onPress={() => setPeriod(option)}
              accessibilityRole="radio"
              accessibilityState={{ selected: active }}
              style={({ pressed }) => [
                styles.period,
                {
                  borderColor: active ? theme.accent : theme.border,
                  backgroundColor:
                    active || pressed ? theme.backgroundSelected : theme.backgroundElement,
                },
              ]}>
              <ThemedText type="smallBold" themeColor={active ? 'text' : 'textMuted'}>
                {PERIOD_LABEL[option]}
              </ThemedText>
            </Pressable>
          );
        })}
      </View>

      {/* Above the period split on purpose: these two count the whole diary,
          not the chosen month, so putting them inside the scrolling body would
          have them change when the toggle moves and they do not.

          A dash while they are unknown, never a zero. "0 entries" is a claim
          about the diary, and both a failed read and a read still in flight
          used to make it. */}
      <View style={styles.tiles}>
        <Tile label="Entries" value={allTime ? `${allTime.entries}` : '—'} />
        <Tile label="Days written" value={allTime ? `${allTime.days}` : '—'} />
      </View>

      {loadError ? (
        <View style={styles.body}>
          <LoadFailure message={loadError} />
        </View>
      ) : empty ? (
        <View style={styles.body}>
          <EmptyState
            icon="chart-donut"
            title="Nothing written in this period"
            body="Insights count what you wrote. Pick another period, or write an entry."
          />
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.content}>
          {/* Two figures, never one. A credited salary added into spending is
              the bug amount_direction exists to prevent. */}
          {flow.spent > 0 || flow.received > 0 || flow.unclear > 0 ? (
            <View style={styles.section}>
              <ThemedText style={styles.sectionLabel} themeColor="textMuted">
                Money
              </ThemedText>
              <View style={styles.flowRow}>
                <FlowTile
                  label="Spent"
                  value={formatAmount(flow.spent) ?? '0'}
                  icon="arrow-top-right"
                  tint={theme.danger}
                  onPress={() =>
                    router.push({
                      pathname: '/spend-summary',
                      params: { direction: 'spent', period },
                    })
                  }
                />
                <FlowTile
                  label="Received"
                  value={formatAmount(flow.received) ?? '0'}
                  icon="arrow-bottom-left"
                  tint={theme.accent}
                  onPress={() =>
                    router.push({
                      pathname: '/spend-summary',
                      params: { direction: 'received', period },
                    })
                  }
                />
              </View>
              {flow.spent > 0 && flow.received > 0 ? (
                <ThemedText type="small" themeColor="textSecondary">
                  {flow.received >= flow.spent
                    ? `${formatAmount(flow.received - flow.spent)} left over`
                    : `${formatAmount(flow.spent - flow.received)} more out than in`}
                </ThemedText>
              ) : null}
              {flow.unclear > 0 ? (
                <ThemedText type="small" themeColor="textMuted">
                  {formatAmount(flow.unclear)} more was written down without saying whether it
                  went out or came in, so it is in neither figure.
                </ThemedText>
              ) : null}
            </View>
          ) : null}

          {spend.length > 0 ? (
            <View style={styles.section}>
              <View style={styles.sectionHeader}>
                <ThemedText style={styles.sectionLabel} themeColor="textMuted">
                  Spending by category
                </ThemedText>
                <ThemedText type="smallBold">{formatAmount(spentTotal)}</ThemedText>
              </View>
              <CategoryBars
                rows={spend.map((row) => ({ category: row.category, value: row.total }))}
                format={(value) => formatAmount(value) ?? ''}
              />
              <ThemedText type="small" themeColor="textMuted">
                Only amounts you actually wrote down are counted.
              </ThemedText>
            </View>
          ) : null}

          {categories.length > 0 ? (
            <View style={styles.section}>
              <ThemedText style={styles.sectionLabel} themeColor="textMuted">
                What your days were about
              </ThemedText>
              <CategoryBars
                rows={categories.map((row) => ({ category: row.category, value: row.count }))}
                format={(value) => `${value}`}
              />
            </View>
          ) : null}

          {entities.length > 0 ? (
            <View style={styles.section}>
              <ThemedText style={styles.sectionLabel} themeColor="textMuted">
                Who and what came up
              </ThemedText>
              <View style={styles.pills}>
                {entities.map((entity) => (
                  <View
                    key={entity.id}
                    style={[styles.pill, { backgroundColor: theme.backgroundElement }]}>
                    <ThemedText type="small">{entity.name}</ThemedText>
                    <ThemedText type="small" themeColor="textMuted">
                      {entity.count}
                    </ThemedText>
                  </View>
                ))}
              </View>
            </View>
          ) : null}

          {tags.length > 0 ? (
            <View style={styles.section}>
              <ThemedText style={styles.sectionLabel} themeColor="textMuted">
                Tags
              </ThemedText>
              <View style={styles.pills}>
                {tags.map((tag) => (
                  <View
                    key={tag.name}
                    style={[styles.pill, { backgroundColor: theme.backgroundElement }]}>
                    <ThemedText type="small">{tag.name}</ThemedText>
                    <ThemedText type="small" themeColor="textMuted">
                      {tag.count}
                    </ThemedText>
                  </View>
                ))}
              </View>
            </View>
          ) : null}

          {categories.length === 0 && spend.length === 0 ? (
            <ThemedText type="small" themeColor="textMuted">
              Entries here have not been summarized yet, so there is nothing to break down.
            </ThemedText>
          ) : null}
        </ScrollView>
      )}
    </SafeAreaView>
  );
}

function Tile({ label, value }: { label: string; value: string }) {
  const theme = useTheme();
  return (
    <View
      style={[styles.tile, { backgroundColor: theme.backgroundElement, borderColor: theme.border }]}>
      <ThemedText style={styles.tileValue}>{value}</ThemedText>
      <ThemedText type="small" themeColor="textMuted">
        {label}
      </ThemedText>
    </View>
  );
}

/** The arrow repeats the label, so the tint never carries the direction alone. */
function FlowTile({
  label,
  value,
  icon,
  tint,
  onPress,
}: {
  label: string;
  value: string;
  icon: React.ComponentProps<typeof MaterialCommunityIcons>['name'];
  tint: string;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${label} ${value}, see the breakdown`}
      style={({ pressed }) => [
        styles.tile,
        {
          backgroundColor: pressed ? theme.backgroundSelected : theme.backgroundElement,
          borderColor: theme.border,
        },
      ]}>
      <View style={styles.flowLabel}>
        <MaterialCommunityIcons name={icon} size={14} color={tint} />
        <ThemedText type="small" themeColor="textMuted">
          {label}
        </ThemedText>
        <MaterialCommunityIcons name="chevron-right" size={16} color={theme.textMuted} />
      </View>
      <ThemedText style={styles.tileValue}>{value}</ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.three,
  },
  heading: Typography.title,
  periods: {
    flexDirection: 'row',
    gap: Spacing.two,
    marginHorizontal: Spacing.four,
    marginTop: Spacing.three,
    marginBottom: Spacing.two,
  },
  period: {
    flex: 1,
    alignItems: 'center',
    paddingVertical: Spacing.two,
    borderRadius: Radius.large,
    borderWidth: StyleSheet.hairlineWidth,
  },
  body: { flex: 1, justifyContent: 'center' },
  content: {
    paddingHorizontal: Spacing.four,
    paddingBottom: Spacing.six,
    gap: Spacing.five,
  },
  tiles: {
    flexDirection: 'row',
    gap: Spacing.two,
    marginHorizontal: Spacing.four,
    marginBottom: Spacing.three,
  },
  tile: {
    flexGrow: 1,
    flexBasis: '45%',
    gap: Spacing.one,
    padding: Spacing.three,
    borderRadius: Radius.medium,
    borderWidth: StyleSheet.hairlineWidth,
  },
  tileValue: Typography.title,
  flowRow: { flexDirection: 'row', gap: Spacing.two },
  flowLabel: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one },
  section: { gap: Spacing.three },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sectionLabel: Typography.label,
  pills: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  pill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.three,
    borderRadius: Radius.large,
  },
});
