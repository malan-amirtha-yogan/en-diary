import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useRouter } from 'expo-router';
import { endOfMonth, endOfYear, startOfMonth, startOfYear, subMonths } from 'date-fns';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { CategoryBars } from '@/components/insights/category-bars';
import { ThemedText } from '@/components/themed-text';
import { EmptyState } from '@/components/ui/empty-state';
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
import { useTheme } from '@/hooks/use-theme';
import { formatAmount, toLocalDate } from '@/lib/date';
import { reportLoadFailure } from '@/lib/load';

type Period = 'month' | 'previous' | 'year';

const PERIOD_LABEL: Record<Period, string> = {
  month: 'This month',
  previous: 'Last month',
  year: 'This year',
};

function rangeFor(period: Period) {
  const now = new Date();
  if (period === 'year') {
    return { start: toLocalDate(startOfYear(now)), end: toLocalDate(endOfYear(now)) };
  }
  const month = period === 'previous' ? subMonths(now, 1) : now;
  return { start: toLocalDate(startOfMonth(month)), end: toLocalDate(endOfMonth(month)) };
}

export default function InsightsScreen() {
  const theme = useTheme();
  const router = useRouter();

  const [period, setPeriod] = useState<Period>('month');
  const [totals, setTotals] = useState<Totals | null>(null);
  const [categories, setCategories] = useState<CategoryCount[]>([]);
  const [spend, setSpend] = useState<CategorySpend[]>([]);
  const [entities, setEntities] = useState<EntityCount[]>([]);
  const [tags, setTags] = useState<TagCount[]>([]);
  const [flow, setFlow] = useState<MoneyFlow>({ spent: 0, received: 0, unclear: 0 });

  const range = useMemo(() => rangeFor(period), [period]);

  useEffect(() => {
    let active = true;

    (async () => {
      const [counted, byCategory, spending, people, tagged, money] = await Promise.all([
        countTotals(range),
        countByCategory(range),
        spendByCategory(range),
        topEntities(range),
        topTags(range),
        moneyFlow(range),
      ]);
      if (!active) return;
      setTotals(counted);
      setCategories(byCategory);
      setSpend(spending);
      setEntities(people);
      setTags(tagged);
      setFlow(money);
    })().catch((error: unknown) => reportLoadFailure('insights', error));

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
        {(['month', 'previous', 'year'] as Period[]).map((option) => {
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

      {empty ? (
        <View style={styles.body}>
          <EmptyState
            icon="chart-donut"
            title="Nothing written in this period"
            body="Insights count what you wrote. Pick another period, or write an entry."
          />
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.content}>
          <View style={styles.tiles}>
            <Tile label="Entries" value={`${totals?.entries ?? 0}`} />
            <Tile label="Days written" value={`${totals?.days ?? 0}`} />
            <Tile label="Words" value={`${totals?.words ?? 0}`} />
            <Tile label="Events" value={`${totals?.events ?? 0}`} />
          </View>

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
                />
                <FlowTile
                  label="Received"
                  value={formatAmount(flow.received) ?? '0'}
                  icon="arrow-bottom-left"
                  tint={theme.accent}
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
}: {
  label: string;
  value: string;
  icon: React.ComponentProps<typeof MaterialCommunityIcons>['name'];
  tint: string;
}) {
  const theme = useTheme();
  return (
    <View
      style={[styles.tile, { backgroundColor: theme.backgroundElement, borderColor: theme.border }]}>
      <View style={styles.flowLabel}>
        <MaterialCommunityIcons name={icon} size={14} color={tint} />
        <ThemedText type="small" themeColor="textMuted">
          {label}
        </ThemedText>
      </View>
      <ThemedText style={styles.tileValue}>{value}</ThemedText>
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
  tiles: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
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
