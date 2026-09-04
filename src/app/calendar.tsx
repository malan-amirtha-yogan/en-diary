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

import { MonthGrid } from '@/components/calendar/month-grid';
import { PeriodSwitcher, type Period } from '@/components/calendar/period-switcher';
import { DayRow } from '@/components/diary/day-row';
import { ThemedText } from '@/components/themed-text';
import { Spacing, Typography } from '@/constants/theme';
import { listEntriesInRange } from '@/db/repositories/entries';
import { useProcessingTick } from '@/hooks/use-processing';
import { useTheme } from '@/hooks/use-theme';
import { toLocalDate } from '@/lib/date';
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

  const range = useMemo(() => rangeFor(period, anchor), [period, anchor]);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      // Referencing the queue tick is what moves a status badge while the
      // user is looking at it, rather than only on the next focus.
      void tick;

      (async () => {
        const found = await listEntriesInRange(toLocalDate(range.start), toLocalDate(range.end));
        if (active) setEntries(found);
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

  const openWriteFor = (date: string) =>
    router.push({ pathname: '/write', params: { date } });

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
          <MonthGrid
            anchor={period === 'week' ? range.start : anchor}
            markedDates={markedDates}
            onSelectDay={(date) => {
              const match = entries.find((entry) => entry.entryDate === date);
              if (match) router.push({ pathname: '/day/[id]', params: { id: String(match.id) } });
            }}
            onLongPressDay={openWriteFor}
          />
        )}

        <View style={styles.agenda}>
          {entries.length === 0 ? (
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
