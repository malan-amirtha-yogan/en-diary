import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { EmptyState } from '@/components/ui/empty-state';
import { LoadFailure } from '@/components/ui/load-failure';
import type { AmountDirection } from '@/constants/categories';
import { expenseMeta } from '@/constants/expenses';
import { Radius, Spacing, Typography } from '@/constants/theme';
import {
  moneyByDay,
  spendByExpense,
  type DayMoney,
  type ExpenseSlice,
} from '@/db/repositories/insights';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useTheme } from '@/hooks/use-theme';
import { formatAmount, formatLongDate, fromLocalDate, type LocalDate } from '@/lib/date';
import { datesIn, isPeriod, periodTitle, rangeFor, type Period } from '@/lib/period';
import { reportLoadFailure } from '@/lib/load';

/**
 * One screen for both directions. Spent and Received are the same question
 * asked of opposite halves of one column, and duplicating it would guarantee
 * the two drift apart the first time either is changed.
 */
export default function SpendSummaryScreen() {
  const theme = useTheme();
  const scheme = useColorScheme();
  const router = useRouter();
  const params = useLocalSearchParams<{ direction?: string; period?: string }>();

  const direction: AmountDirection = params.direction === 'received' ? 'received' : 'spent';
  const period: Period = isPeriod(params.period) ? params.period : 'month';

  const [slices, setSlices] = useState<ExpenseSlice[]>([]);
  const [days, setDays] = useState<DayMoney[]>([]);
  const [day, setDay] = useState<LocalDate | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  const range = useMemo(() => rangeFor(period), [period]);

  /**
   * A day that had money in this month has none in the previous one, so the
   * selection is derived rather than stored: switching period drops a date
   * that no longer exists instead of leaving an empty screen behind. Derived,
   * not corrected in an effect - there is no moment where the wrong day is on
   * screen and no extra render to undo it.
   *
   * While the dates are still loading the selection stands, or picking a day
   * would visibly deselect itself on the next frame.
   */
  // Every date the strip shows: the month, never earlier than the day the
  // diary began, never past the month's end. September stops at the 30th and
  // October starts again at the 1st.
  const dates = useMemo(() => datesIn(period), [period]);

  const amountFor = useMemo(() => {
    const byDate = new Map<string, number>();
    for (const row of days) byDate.set(row.date, direction === 'spent' ? row.spent : row.received);
    return byDate;
  }, [days, direction]);

  // Dropped when it is not a date this period offers at all, so switching
  // month cannot leave the 31st selected in a month that has thirty days.
  const activeDay = day && dates.includes(day) ? day : null;

  /**
   * One day, or the whole month when none is picked. A single date is just a
   * range whose ends are equal, so every query below stays the same query and
   * there is no second code path to keep in step with the first.
   */
  const shown = useMemo(
    () => (activeDay ? { start: activeDay, end: activeDay } : range),
    [activeDay, range],
  );

  // Totals per day, for the figure under each date. Not a filter: every date
  // in the month gets a button whether or not it saw money, because a strip
  // that hides the quiet days cannot answer "was anything spent on the 3rd".
  useEffect(() => {
    let active = true;
    (async () => {
      const rows = await moneyByDay(range);
      if (!active) return;
      setDays(rows);
    })().catch((error: unknown) => reportLoadFailure('spend-summary-days', error));
    return () => {
      active = false;
    };
  }, [range]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const rows = await spendByExpense(shown, direction);
        if (!active) return;
        setSlices(rows);
        setLoadError(null);
        setLoaded(true);
      } catch (error) {
        // A total is a claim about the user's money. A read that failed used
        // to leave `slices` empty and print a confident ₹0 over the top of it,
        // which is a number the database never produced - the one thing every
        // figure in this app is meant to be safe from.
        if (!active) return;
        setLoadError(reportLoadFailure('spend-summary', error));
        setLoaded(true);
      }
    })();
    return () => {
      active = false;
    };
  }, [shown, direction]);

  const total = slices.reduce((sum, row) => sum + row.total, 0);
  // Bars are read against the biggest row, not against the total: shares of a
  // total are mostly indistinguishable slivers once one category dominates.
  const largest = slices.reduce((max, row) => Math.max(max, row.total), 0);

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={12} accessibilityLabel="Back">
          <MaterialCommunityIcons name="chevron-left" size={30} color={theme.text} />
        </Pressable>
        <ThemedText style={styles.heading}>
          {direction === 'spent' ? 'Spend summary' : 'Received summary'}
        </ThemedText>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        <ThemedText type="small" themeColor="textMuted" style={styles.period}>
          {activeDay ? formatLongDate(activeDay) : periodTitle(period)}
        </ThemedText>
        {/* A dash, not a zero, when the total could not be counted. */}
        <ThemedText style={styles.total}>
          {loadError ? '—' : (formatAmount(total) ?? '₹0')}
        </ThemedText>

        <LoadFailure message={loadError} />

        {/* Dates as circles, the month's own numbers. Tapping one narrows the
            total, the icons and the breakdown below to that single day; All
            puts the month back. Horizontal because a month of buttons does not
            fit across a phone. */}
        {dates.length > 0 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.dates}>
            <DateCircle label="All" selected={activeDay === null} onPress={() => setDay(null)} />
            {dates.map((date) => (
              <DateCircle
                key={date}
                label={String(fromLocalDate(date).getDate())}
                amount={amountFor.get(date) ?? 0}
                selected={activeDay === date}
                onPress={() => setDay(activeDay === date ? null : date)}
              />
            ))}
          </ScrollView>
        ) : null}

        {loadError ? null : loaded && slices.length === 0 ? (
          <EmptyState
            icon="wallet-outline"
            title={
              activeDay
                ? direction === 'spent'
                  ? 'Nothing spent on this day'
                  : 'Nothing received on this day'
                : direction === 'spent'
                  ? 'Nothing spent in this period'
                  : 'Nothing received in this period'
            }
            body={
              activeDay
                ? 'Pick another date, or All to see the whole month.'
                : 'Amounts appear here once an entry mentioning money has been summarized.'
            }
          />
        ) : (
          <>
            <ThemedText style={styles.sectionHeading}>Categories</ThemedText>
            {slices.map((slice) => (
              <SliceRow
                key={slice.expenseCategory}
                slice={slice}
                largest={largest}
                tint={
                  scheme === 'dark'
                    ? expenseMeta(slice.expenseCategory).dark
                    : expenseMeta(slice.expenseCategory).light
                }
                onPress={() =>
                  router.push({
                    pathname: '/spend-category',
                    // The chosen day travels with the tap: opening Fuel from a
                    // day that shows 450 must not then list the whole month.
                    params: {
                      direction,
                      period,
                      category: slice.expenseCategory,
                      ...(activeDay ? { day: activeDay } : {}),
                    },
                  })
                }
              />
            ))}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

/**
 * A date, and what it cost. The amount is the point of the strip - a row of
 * bare numbers says which dates exist, which the calendar already said. A day
 * with nothing on it stays deliberately blank rather than showing a zero: no
 * money is not the same claim as zero rupees, and a column of zeroes buries
 * the days that did have something.
 */
function DateCircle({
  label,
  amount = 0,
  selected,
  onPress,
}: {
  label: string;
  amount?: number;
  selected: boolean;
  onPress: () => void;
}) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected }}
      accessibilityLabel={
        label === 'All'
          ? 'All days'
          : `Day ${label}${amount > 0 ? `, ${formatAmount(amount)}` : ', nothing'}`
      }
      style={styles.date}>
      <View
        style={[
          styles.dateCircle,
          {
            borderColor: selected ? theme.accent : theme.border,
            backgroundColor: selected ? theme.backgroundSelected : theme.backgroundElement,
          },
        ]}>
        <ThemedText type="smallBold" themeColor={selected ? 'text' : 'textMuted'}>
          {label}
        </ThemedText>
      </View>
      <ThemedText type="small" themeColor={amount > 0 ? 'textSecondary' : 'textMuted'}>
        {amount > 0 ? formatAmount(amount) : ' '}
      </ThemedText>
    </Pressable>
  );
}

function SliceRow({
  slice,
  largest,
  tint,
  onPress,
}: {
  slice: ExpenseSlice;
  largest: number;
  tint: string;
  onPress: () => void;
}) {
  const theme = useTheme();
  const meta = expenseMeta(slice.expenseCategory);
  // Never zero width: a real amount that draws nothing reads as absent rather
  // than as small, and the row above it already says it is the smaller one.
  const share = largest > 0 ? Math.max(slice.total / largest, 0.04) : 0.04;

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={`${meta.label}, ${formatAmount(slice.total) ?? ''}`}
      style={({ pressed }) => [
        styles.row,
        { backgroundColor: pressed ? theme.backgroundSelected : 'transparent' },
      ]}>
      <View style={[styles.iconTile, { backgroundColor: theme.backgroundElement, borderColor: theme.border }]}>
        <ThemedText style={styles.emoji}>{meta.emoji}</ThemedText>
      </View>
      <View style={styles.rowBody}>
        <ThemedText style={styles.rowLabel}>{meta.label}</ThemedText>
        <View style={styles.track}>
          <View style={[styles.bar, { backgroundColor: tint, flex: share }]} />
          <View style={{ flex: 1 - share }} />
        </View>
      </View>
      <ThemedText style={styles.rowAmount}>{formatAmount(slice.total)}</ThemedText>
    </Pressable>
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
  content: { paddingHorizontal: Spacing.four, paddingBottom: Spacing.six },
  period: { textAlign: 'center', marginTop: Spacing.four },
  total: { ...Typography.title, fontSize: 44, lineHeight: 54, textAlign: 'center' },
  dates: { gap: Spacing.two, paddingVertical: Spacing.three, paddingHorizontal: Spacing.one },
  date: { alignItems: 'center', gap: Spacing.one },
  dateCircle: {
    minWidth: 44,
    height: 44,
    paddingHorizontal: Spacing.two,
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sectionHeading: { ...Typography.title, marginTop: Spacing.four, marginBottom: Spacing.two },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingVertical: Spacing.two,
    borderRadius: Radius.medium,
  },
  iconTile: {
    width: 52,
    height: 52,
    borderRadius: Radius.medium,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  emoji: { fontSize: 26, lineHeight: 32 },
  rowBody: { flex: 1, gap: Spacing.one },
  rowLabel: { ...Typography.body, fontSize: 19, lineHeight: 26 },
  track: { flexDirection: 'row', height: 8, borderRadius: 4, overflow: 'hidden' },
  bar: { borderRadius: 4 },
  rowAmount: { ...Typography.body, fontWeight: '700' as const },
});
