import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { DayRow } from '@/components/diary/day-row';
import { PromptBanner } from '@/components/diary/prompt-banner';
import { ShortcutCard } from '@/components/diary/shortcut-card';
import { ThemedText } from '@/components/themed-text';
import { AvatarButton } from '@/components/ui/avatar-button';
import { LoadFailure } from '@/components/ui/load-failure';
import { Spacing, Typography } from '@/constants/theme';
import { listEntries, listEntryDates } from '@/db/repositories/entries';
import { SETTING_USER_NAME, getSetting } from '@/db/repositories/settings';
import { useProcessingTick } from '@/hooks/use-processing';
import { useTheme } from '@/hooks/use-theme';
import { formatLongDate, toLocalDate } from '@/lib/date';
import { reportLoadFailure } from '@/lib/load';
import { currentStreak } from '@/lib/streak';
import { getAvatarUri } from '@/services/avatar';
import type { Entry } from '@/types/entry';

const RECENT_LIMIT = 3;

export default function HomeScreen() {
  const theme = useTheme();
  const router = useRouter();
  const today = toLocalDate();
  const tick = useProcessingTick();

  const [recent, setRecent] = useState<Entry[]>([]);
  const [streak, setStreak] = useState(0);
  const [daysThisMonth, setDaysThisMonth] = useState(0);
  const [name, setName] = useState<string | null>(null);
  const [avatarUri, setAvatarUri] = useState<string | null>(null);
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
          const [entries, dates, storedName, storedAvatar] = await Promise.all([
            listEntries(RECENT_LIMIT),
            listEntryDates(),
            getSetting(SETTING_USER_NAME),
            getAvatarUri(),
          ]);
          if (!active) return;
          setRecent(entries);
          setStreak(currentStreak(dates, today));
          // The badge counts days written this month, which is a number the
          // calendar itself would show - never a bare dot the user has to guess.
          setDaysThisMonth(dates.filter((date) => date.startsWith(today.slice(0, 7))).length);
          setName(storedName);
          setAvatarUri(storedAvatar);
          setLoadError(null);
          setLoaded(true);
        } catch (error) {
          // Without this the rejection goes unhandled and Home quietly shows
          // "Start your first day" to someone who has written a hundred.
          if (!active) return;
          setLoadError(reportLoadFailure('home', error));
          setLoaded(true);
        }
      })();

      return () => {
        active = false;
      };
    }, [today, tick]),
  );

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <View style={styles.headerText}>
            <ThemedText style={styles.greeting}>
              {name ? `Vanakkam, ${name}` : 'Vanakkam'}
              {streak > 0 ? ' \u{1F525}' : ''}
            </ThemedText>
            <ThemedText style={styles.subtitle} themeColor="textSecondary">
              {formatLongDate(today)}
              {streak > 0 ? ` · ${streak} ${streak === 1 ? 'day' : 'days'}` : ''}
            </ThemedText>
          </View>
          <AvatarButton name={name} imageUri={avatarUri} onPress={() => router.push('/settings')} />
        </View>

        <PromptBanner date={today} />

        {/* Four cards, two by two. Write is the accent one because it is the
            only thing on this screen the user came here to do. */}
        <View style={styles.shortcuts}>
          <ShortcutCard
            icon="pencil-outline"
            title="Write today"
            subtitle="Start a new entry"
            tone="accent"
            onPress={() => router.push('/write')}
          />
          <ShortcutCard
            icon="calendar-blank-outline"
            title="Calendar"
            subtitle="View your days"
            badge={daysThisMonth > 0 ? String(daysThisMonth) : null}
            onPress={() => router.push('/calendar')}
          />
        </View>
        <View style={styles.shortcuts}>
          <ShortcutCard
            icon="chart-donut"
            title="Insights"
            subtitle="Your patterns"
            onPress={() => router.push('/insights')}
          />
          <ShortcutCard
            icon="magnify"
            title="Ask your diary"
            subtitle="Find anything"
            onPress={() => router.push('/search')}
          />
        </View>

        <LoadFailure message={loadError} />

        {recent.length > 0 ? (
          <View style={styles.section}>
            <View style={styles.sectionHeader}>
              <ThemedText style={styles.sectionTitle}>Recent memories</ThemedText>
              <Pressable onPress={() => router.push('/timeline')} hitSlop={8}>
                <ThemedText style={[styles.viewAll, { color: theme.accent }]}>View all</ThemedText>
              </Pressable>
            </View>

            {recent.map((entry) => (
              <DayRow
                key={entry.id}
                entry={entry}
                onPress={() => router.push({ pathname: '/day/[id]', params: { id: String(entry.id) } })}
              />
            ))}
          </View>
        ) : loaded && !loadError ? (
          <View style={styles.empty}>
            <MaterialCommunityIcons name="text-box-outline" size={30} color={theme.textMuted} />
            <ThemedText style={styles.emptyTitle}>Start your first day</ThemedText>
            <ThemedText style={styles.emptyBody} themeColor="textSecondary">
              Write what happened today. En Diary remembers the rest.
            </ThemedText>
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { paddingHorizontal: Spacing.four, paddingBottom: Spacing.six, gap: Spacing.three },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    paddingTop: Spacing.three,
    gap: Spacing.three,
  },
  headerText: { flex: 1, gap: 2 },
  greeting: Typography.title,
  subtitle: Typography.caption,
  shortcuts: { flexDirection: 'row', gap: Spacing.three },
  section: { gap: Spacing.two, marginTop: Spacing.one },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sectionTitle: Typography.label,
  viewAll: Typography.caption,
  empty: { alignItems: 'center', gap: Spacing.two, paddingVertical: Spacing.six },
  emptyTitle: Typography.title,
  emptyBody: { ...Typography.body, textAlign: 'center' },
});
