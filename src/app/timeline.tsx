import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { DayRow } from '@/components/diary/day-row';
import { ThemedText } from '@/components/themed-text';
import { EmptyState } from '@/components/ui/empty-state';
import { LoadFailure } from '@/components/ui/load-failure';
import { Spacing, Typography } from '@/constants/theme';
import { listEntries } from '@/db/repositories/entries';
import { useProcessingTick } from '@/hooks/use-processing';
import { useTheme } from '@/hooks/use-theme';
import { formatMonthYear, fromLocalDate } from '@/lib/date';
import { reportLoadFailure } from '@/lib/load';
import type { Entry } from '@/types/entry';

type MonthGroup = { key: string; label: string; entries: Entry[] };

function groupByMonth(entries: Entry[]): MonthGroup[] {
  const groups: MonthGroup[] = [];
  for (const entry of entries) {
    const key = entry.entryDate.slice(0, 7);
    const last = groups[groups.length - 1];
    if (last?.key === key) {
      last.entries.push(entry);
    } else {
      groups.push({ key, label: formatMonthYear(fromLocalDate(entry.entryDate)), entries: [entry] });
    }
  }
  return groups;
}

export default function TimelineScreen() {
  const theme = useTheme();
  const router = useRouter();
  const tick = useProcessingTick();
  const [entries, setEntries] = useState<Entry[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      // Referencing the queue tick is what moves a status badge while the
      // user is looking at it, rather than only on the next focus.
      void tick;

      (async () => {
        try {
          const found = await listEntries();
          if (!active) return;
          setEntries(found);
          setLoadError(null);
          setLoaded(true);
        } catch (error) {
          // An unreadable timeline must not render as an empty one.
          if (!active) return;
          setLoadError(reportLoadFailure('timeline', error));
          setLoaded(true);
        }
      })();

      return () => {
        active = false;
      };
    }, [tick]),
  );

  const groups = useMemo(() => groupByMonth(entries), [entries]);

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]}>
      <View style={styles.header}>
        <ThemedText style={styles.title}>Timeline</ThemedText>
      </View>

      {loadError ? (
        <View style={styles.failure}>
          <LoadFailure message={loadError} />
        </View>
      ) : null}

      {loaded && !loadError && entries.length === 0 ? (
        <View style={styles.empty}>
          <EmptyState
            icon="timeline-text-outline"
            title="Nothing written yet"
            body="Every entry you write shows up here, newest first."
          />
        </View>
      ) : (
        <ScrollView contentContainerStyle={styles.content}>
          {groups.map((group) => (
            <View key={group.key} style={styles.group}>
              <ThemedText style={styles.groupLabel} themeColor="textMuted">
                {group.label}
              </ThemedText>
              {group.entries.map((entry) => (
                <DayRow
                  key={entry.id}
                  entry={entry}
                  onPress={() => router.push({ pathname: '/day/[id]', params: { id: String(entry.id) } })}
                />
              ))}
            </View>
          ))}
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
  title: Typography.title,
  content: { paddingHorizontal: Spacing.four, paddingBottom: Spacing.six, gap: Spacing.four },
  group: { gap: Spacing.one },
  groupLabel: { ...Typography.caption, textTransform: 'uppercase', letterSpacing: 0.8, paddingHorizontal: Spacing.two },
  empty: { flex: 1, justifyContent: 'center' },
  failure: { paddingHorizontal: Spacing.four, paddingBottom: Spacing.two },
});
