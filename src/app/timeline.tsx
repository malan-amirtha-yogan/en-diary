import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { DayRow } from '@/components/diary/day-row';
import { ThemedText } from '@/components/themed-text';
import { EmptyState } from '@/components/ui/empty-state';
import { LoadFailure } from '@/components/ui/load-failure';
import { Radius, Spacing, Typography } from '@/constants/theme';
import { countUnsummarizedEntries, listEntries } from '@/db/repositories/entries';
import { useProcessingTick } from '@/hooks/use-processing';
import { useTheme } from '@/hooks/use-theme';
import { formatMonthYear, fromLocalDate } from '@/lib/date';
import { reportLoadFailure } from '@/lib/load';
import { syncAll } from '@/services/processing/queue';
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
  const [pending, setPending] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const [syncNote, setSyncNote] = useState<string | null>(null);

  const onSync = () => {
    setSyncing(true);
    setSyncNote(null);
    void (async () => {
      try {
        const outcome = await syncAll();
        const parts: string[] = [];
        if (outcome.summarized > 0) {
          parts.push(
            `${outcome.summarized} ${outcome.summarized === 1 ? 'entry' : 'entries'} summarized`,
          );
        }
        if (outcome.embedded > 0) parts.push(`${outcome.embedded} prepared for search`);
        if (outcome.failed > 0) {
          parts.push(`${outcome.failed} could not be processed - see Settings, Log`);
        }
        if (outcome.embedError) parts.push('search indexing could not reach the gateway');
        setSyncNote(
          parts.length > 0 ? `${parts.join(', ')}.` : 'Everything was already up to date.',
        );
        setPending(await countUnsummarizedEntries());
      } catch (error) {
        setSyncNote(reportLoadFailure('sync', error));
      } finally {
        setSyncing(false);
      }
    })();
  };

  useFocusEffect(
    useCallback(() => {
      let active = true;
      // Referencing the queue tick is what moves a status badge while the
      // user is looking at it, rather than only on the next focus.
      void tick;

      (async () => {
        try {
          const [found, unsummarized] = await Promise.all([
            listEntries(),
            countUnsummarizedEntries(),
          ]);
          if (!active) return;
          setEntries(found);
          setPending(unsummarized);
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

        {/* Says what it will do before you press it. A bare "Sync" gives no
            way to tell "nothing to do" from "it did not work". */}
        <Pressable
          onPress={onSync}
          disabled={syncing}
          accessibilityRole="button"
          accessibilityState={{ disabled: syncing, busy: syncing }}
          accessibilityLabel={
            pending > 0 ? `Sync ${pending} unsummarized entries` : 'Sync, everything up to date'
          }
          style={({ pressed }) => [
            styles.sync,
            {
              borderColor: pending > 0 ? theme.accent : theme.border,
              backgroundColor: pressed ? theme.backgroundSelected : theme.backgroundElement,
              opacity: syncing ? 0.7 : 1,
            },
          ]}>
          {syncing ? (
            <ActivityIndicator size="small" color={theme.accent} />
          ) : (
            <MaterialCommunityIcons
              name="sync"
              size={16}
              color={pending > 0 ? theme.accent : theme.textSecondary}
            />
          )}
          <ThemedText type="smallBold" themeColor={pending > 0 ? 'text' : 'textSecondary'}>
            {syncing ? 'Syncing' : pending > 0 ? `Sync ${pending}` : 'Sync'}
          </ThemedText>
        </Pressable>
      </View>

      {syncNote ? (
        <ThemedText type="small" themeColor="textMuted" style={styles.syncNote}>
          {syncNote}
        </ThemedText>
      ) : null}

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
    justifyContent: 'space-between',
    gap: Spacing.three,
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.three,
  },
  title: Typography.title,
  sync: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: Radius.large,
    paddingHorizontal: Spacing.three,
    // 36dp: still a touch target.
    paddingVertical: Spacing.two,
  },
  syncNote: { paddingHorizontal: Spacing.four, paddingBottom: Spacing.two },
  content: { paddingHorizontal: Spacing.four, paddingBottom: Spacing.six, gap: Spacing.four },
  group: { gap: Spacing.one },
  groupLabel: { ...Typography.caption, textTransform: 'uppercase', letterSpacing: 0.8, paddingHorizontal: Spacing.two },
  empty: { flex: 1, justifyContent: 'center' },
  failure: { paddingHorizontal: Spacing.four, paddingBottom: Spacing.two },
});
