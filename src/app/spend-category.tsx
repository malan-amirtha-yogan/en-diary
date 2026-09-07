import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { EmptyState } from '@/components/ui/empty-state';
import { LoadFailure } from '@/components/ui/load-failure';
import type { AmountDirection } from '@/constants/categories';
import { expenseMeta, isExpenseCategory, type ExpenseCategory } from '@/constants/expenses';
import { Radius, Spacing, Typography } from '@/constants/theme';
import { listExpenses, type ExpenseLine } from '@/db/repositories/insights';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useTheme } from '@/hooks/use-theme';
import { formatAmount, formatLongDate } from '@/lib/date';
import { isPeriod, periodTitle, rangeFor, type Period } from '@/lib/period';
import { reportLoadFailure } from '@/lib/load';

/** Every amount behind one slice of the summary, and the entry each came from. */
export default function SpendCategoryScreen() {
  const theme = useTheme();
  const scheme = useColorScheme();
  const router = useRouter();
  const params = useLocalSearchParams<{
    direction?: string;
    period?: string;
    category?: string;
    day?: string;
  }>();

  const direction: AmountDirection = params.direction === 'received' ? 'received' : 'spent';
  const period: Period = isPeriod(params.period) ? params.period : 'month';
  const category: ExpenseCategory =
    params.category && isExpenseCategory(params.category) ? params.category : 'other';

  const [lines, setLines] = useState<ExpenseLine[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  // A single day is a range whose ends are equal, so the query does not change.
  const range = useMemo(() => {
    const whole = rangeFor(period);
    const day = params.day;
    return day && day >= whole.start && day <= whole.end ? { start: day, end: day } : whole;
  }, [period, params.day]);
  const meta = expenseMeta(category);
  const tint = scheme === 'dark' ? meta.dark : meta.light;

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const rows = await listExpenses(range, direction, category);
        if (!active) return;
        setLines(rows);
        setLoadError(null);
        setLoaded(true);
      } catch (error) {
        // `loaded` stayed false, so neither the empty state nor the list drew
        // anything: a failed read was a blank screen under a confident ₹0.
        if (!active) return;
        setLoadError(reportLoadFailure('spend-category', error));
        setLoaded(true);
      }
    })();
    return () => {
      active = false;
    };
  }, [range, direction, category]);

  const total = lines.reduce((sum, row) => sum + row.amount, 0);

  /**
   * Day by day, because that is how spending is actually read back: not "what
   * did fuel cost this month" but "which days did I buy fuel, and how much
   * went that day". The rows arrive newest first and already in date order, so
   * this only has to break them where the date changes.
   */
  const days = useMemo(() => {
    const grouped: { date: string; total: number; lines: ExpenseLine[] }[] = [];
    for (const line of lines) {
      const last = grouped[grouped.length - 1];
      if (last && last.date === line.date) {
        last.lines.push(line);
        last.total += line.amount;
      } else {
        grouped.push({ date: line.date, total: line.amount, lines: [line] });
      }
    }
    return grouped;
  }, [lines]);

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={12} accessibilityLabel="Back">
          <MaterialCommunityIcons name="chevron-left" size={30} color={theme.text} />
        </Pressable>
        <ThemedText style={styles.heading}>{meta.label}</ThemedText>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <View style={[styles.iconTile, { backgroundColor: theme.backgroundElement, borderColor: theme.border }]}>
          <ThemedText style={styles.emoji}>{meta.emoji}</ThemedText>
        </View>
        <ThemedText type="small" themeColor="textMuted" style={styles.period}>
          {params.day ? formatLongDate(range.start) : periodTitle(period)} ·{' '}
          {direction === 'spent' ? 'spent' : 'received'}
        </ThemedText>
        {/* A dash, not a zero, when the amounts could not be read. */}
        <ThemedText style={[styles.total, { color: tint }]}>
          {loadError ? '—' : (formatAmount(total) ?? '₹0')}
        </ThemedText>

        <LoadFailure message={loadError} />

        {loadError ? null : loaded && lines.length === 0 ? (
          <EmptyState
            icon="wallet-outline"
            title="Nothing here in this period"
            body={meta.hint}
          />
        ) : (
          days.map((day) => (
            <View key={day.date} style={styles.day}>
              <View style={styles.dayHeader}>
                <ThemedText type="smallBold" themeColor="textMuted">
                  {formatLongDate(day.date)}
                </ThemedText>
                <ThemedText type="smallBold" themeColor="textMuted">
                  {formatAmount(day.total)}
                </ThemedText>
              </View>
              {day.lines.map((line) => (
                <Pressable
                  key={line.id}
                  onPress={() =>
                    router.push({ pathname: '/day/[id]', params: { id: String(line.entryId) } })
                  }
                  accessibilityRole="button"
                  accessibilityLabel={`${line.action}, ${formatAmount(line.amount) ?? ''}`}
                  style={({ pressed }) => [
                    styles.line,
                    {
                      borderColor: theme.border,
                      backgroundColor: pressed ? theme.backgroundSelected : theme.backgroundElement,
                    },
                  ]}>
                  <View style={styles.lineBody}>
                    <ThemedText style={styles.lineAction}>{line.action}</ThemedText>
                    {line.entityName ? (
                      <ThemedText type="small" themeColor="textMuted">
                        {line.entityName}
                      </ThemedText>
                    ) : null}
                  </View>
                  <ThemedText style={styles.lineAmount}>{formatAmount(line.amount)}</ThemedText>
                </Pressable>
              ))}
            </View>
          ))
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
    paddingHorizontal: Spacing.three,
    paddingTop: Spacing.two,
  },
  heading: Typography.title,
  content: { paddingHorizontal: Spacing.four, paddingBottom: Spacing.six, gap: Spacing.two },
  iconTile: {
    alignSelf: 'center',
    width: 64,
    height: 64,
    borderRadius: Radius.medium,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: Spacing.four,
  },
  emoji: { fontSize: 32, lineHeight: 40 },
  period: { textAlign: 'center' },
  total: { ...Typography.title, fontSize: 40, lineHeight: 50, textAlign: 'center', marginBottom: Spacing.three },
  line: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    padding: Spacing.three,
    borderRadius: Radius.medium,
    borderWidth: StyleSheet.hairlineWidth,
  },
  day: { gap: Spacing.one, marginTop: Spacing.two },
  dayHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.one,
    paddingBottom: Spacing.one,
  },
  lineBody: { flex: 1, gap: Spacing.one },
  lineAction: Typography.body,
  lineAmount: { ...Typography.body, fontWeight: '700' as const },
});
