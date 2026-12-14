import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import {
  addMonths,
  addWeeks,
  addYears,
  endOfMonth,
  endOfWeek,
  endOfYear,
  format,
  startOfMonth,
  startOfWeek,
  startOfYear,
} from 'date-fns';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { CategoryLegend } from '@/components/calendar/category-legend';
import { MonthGrid } from '@/components/calendar/month-grid';
import { PeriodSwitcher, type Period } from '@/components/calendar/period-switcher';
import { DayRow } from '@/components/diary/day-row';
import { ThemedText } from '@/components/themed-text';
import { LoadFailure } from '@/components/ui/load-failure';
import { CATEGORIES } from '@/constants/categories';
import { Spacing, Typography } from '@/constants/theme';
import { listEntriesInRange } from '@/db/repositories/entries';
import { listDayCategories, type DayCategory } from '@/db/repositories/insights';
import { useProcessingTick } from '@/hooks/use-processing';
import { useTheme } from '@/hooks/use-theme';
import { isFutureDate, toLocalDate } from '@/lib/date';
import { reportLoadFailure } from '@/lib/load';
import type { Entry } from '@/types/entry';

const WEEK_STARTS_ON = 1;

function rangeFor(period: Period, anchor: Date) {
  if (period === 'week') {
    return {
      start: startOfWeek(anchor, { weekStartsOn: WEEK_STARTS_ON }),
      end: endOfWeek(anchor, { weekStartsOn: WEEK_STARTS_ON }),
      title: `${format(startOfWeek(anchor, { weekStartsOn: WEEK_STARTS_ON }), 'd MMM')} – ${format(endOfWeek(anchor, { weekStartsOn: WEEK_STARTS_ON }), 'd MMM yyyy')}`,
    };
  }
  if (period === 'year') {
    return { start: startOfYear(anchor), end: endOfYear(anchor), title: format(anchor, 'yyyy') };
  }
  return { start: startOfMonth(anchor), end: endOfMonth(anchor), title: format(anchor, 'MMMM yyyy') };
}

function shift(period: Period, anchor: Date, direction: 1 | -1): Date {
  if (period === 'week') return addWeeks(anchor, direction);
  if (period === 'year') return addYears(anchor, direction);
  return addMonths(anchor, direction);
}

export default function CalendarScreen() {
  const theme = useTheme();
  const router = useRouter();
  const tick = useProcessingTick();

  const [period, setPeriod] = useState<Period>('month');
  const [anchor, setAnchor] = useState(new Date());
  const [entries, setEntries] = useState<Entry[]>([]);
  const [dayCategories, setDayCategories] = useState<DayCategory[]>([]);
  const [loadError, setLoadError] = useState<string | null>(null);

  const today = toLocalDate();

  const range = useMemo(() => rangeFor(period, anchor), [period, anchor]);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      // Referencing the queue tick is what moves a status badge while the
      // user is looking at it, rather than only on the next focus.
      void tick;

      (async () => {
        try {
          const start = toLocalDate(range.start);
          const end = toLocalDate(range.end);
          const [found, days] = await Promise.all([
            listEntriesInRange(start, end),
            listDayCategories({ start, end }),
          ]);
          if (!active) return;
          setEntries(found);
          setDayCategories(days);
          setLoadError(null);
        } catch (error) {
          // A month that could not be read must not draw as a month with
          // nothing written in it.
          if (!active) return;
          setLoadError(reportLoadFailure('calendar', error));
        }
      })();

      return () => {
        active = false;
      };
    }, [range.start, range.end, tick]),
  );

  const markedDates = useMemo(
    () => new Set(entries.map((entry) => entry.entryDate)),
    [entries],
  );

  const categoryByDate = useMemo(
    () => new Map(dayCategories.map((day) => [day.date, day.category])),
    [dayCategories],
  );

  // Only the categories actually on the grid, so the legend never names a
  // colour that is not drawn.
  const legend = useMemo(() => {
    const present = new Set(dayCategories.map((day) => day.category));
    return CATEGORIES.filter((category) => present.has(category));
  }, [dayCategories]);

  // Long-press writes an entry dated to that day, which is the other way a
  // future-dated entry could be created. The grid draws those days faint and
  // does not fire for them; this refuses in case one ever gets through.
  const openWriteFor = (date: string) => {
    if (isFutureDate(date)) return;
    router.push({ pathname: '/write', params: { date } });
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]}>
      <View style={styles.header}>
        <View style={styles.topRow}>
          <Pressable onPress={() => router.back()} hitSlop={12} accessibilityLabel="Back">
            <MaterialCommunityIcons name="arrow-left" size={22} color={theme.text} />
          </Pressable>
          <ThemedText style={styles.screenTitle}>Calendar</ThemedText>
          <View style={styles.headerSpacer} />
        </View>

        <View style={styles.switcherRow}>
          <PeriodSwitcher value={period} onChange={setPeriod} />
        </View>

        <View style={styles.titleRow}>
          <Pressable onPress={() => setAnchor(shift(period, anchor, -1))} hitSlop={10}>
            <MaterialCommunityIcons name="chevron-left" size={24} color={theme.textSecondary} />
          </Pressable>
          <ThemedText style={styles.title}>{range.title}</ThemedText>
          <Pressable onPress={() => setAnchor(shift(period, anchor, 1))} hitSlop={10}>
            <MaterialCommunityIcons name="chevron-right" size={24} color={theme.textSecondary} />
          </Pressable>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {period === 'year' ? null : (
          <>
            <MonthGrid
              anchor={period === 'week' ? range.start : anchor}
              markedDates={markedDates}
              categoryByDate={categoryByDate}
              // No entry can exist on a day that has not happened, and
              // long-pressing one would have created a future-dated entry.
              maxDate={today}
              onSelectDay={(date) => {
                const match = entries.find((entry) => entry.entryDate === date);
                if (match) router.push({ pathname: '/day/[id]', params: { id: String(match.id) } });
              }}
              onLongPressDay={openWriteFor}
            />
            <CategoryLegend categories={legend} />
          </>
        )}

        <LoadFailure message={loadError} />

        <View style={styles.agenda}>
          {loadError ? null : entries.length === 0 ? (
            <ThemedText type="small" themeColor="textMuted" style={styles.emptyAgenda}>
              {period === 'year'
                ? 'Nothing written this year yet.'
                : 'Nothing written in this period. Long-press a day to write one dated to it.'}
            </ThemedText>
          ) : (
            entries.map((entry) => (
              <DayRow
                key={entry.id}
                entry={entry}
                onPress={() => router.push({ pathname: '/day/[id]', params: { id: String(entry.id) } })}
              />
            ))
          )}
        </View>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: { paddingHorizontal: Spacing.four, paddingTop: Spacing.three, gap: Spacing.three },
  topRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  screenTitle: Typography.label,
  headerSpacer: { width: 22 },
  // Centred, per the flow reference: the switcher sits under the title rather
  // than pinned to one edge.
  switcherRow: { alignItems: 'center' },
  titleRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { ...Typography.label, flex: 1, textAlign: 'center' },
  content: { paddingHorizontal: Spacing.four, paddingTop: Spacing.three, paddingBottom: Spacing.six, gap: Spacing.four },
  agenda: { gap: Spacing.one },
  emptyAgenda: { textAlign: 'center', paddingVertical: Spacing.four },
});
