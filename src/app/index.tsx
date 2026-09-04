import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { DayRow } from '@/components/diary/day-row';
import { ShortcutCard } from '@/components/diary/shortcut-card';
import { ThemedText } from '@/components/themed-text';
import { AvatarButton } from '@/components/ui/avatar-button';
import { Radius, Spacing, Typography } from '@/constants/theme';
import { listEntries, listEntryDates } from '@/db/repositories/entries';
import { SETTING_USER_NAME, getSetting } from '@/db/repositories/settings';
import { useProcessingTick } from '@/hooks/use-processing';
import { useTheme } from '@/hooks/use-theme';
import { formatLongDate, toLocalDate } from '@/lib/date';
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
  const [name, setName] = useState<string | null>(null);
  const [avatarUri, setAvatarUri] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      // Referencing the queue tick is what moves a status badge while the
      // user is looking at it, rather than only on the next focus.
      void tick;

      (async () => {
        const [entries, dates, storedName, storedAvatar] = await Promise.all([
          listEntries(RECENT_LIMIT),
          listEntryDates(),
          getSetting(SETTING_USER_NAME),
          getAvatarUri(),
        ]);
        if (!active) return;
        setRecent(entries);
        setStreak(currentStreak(dates, today));
        setName(storedName);
        setAvatarUri(storedAvatar);
        setLoaded(true);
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

        <Pressable
          onPress={() => router.push('/write')}
          style={({ pressed }) => [
            styles.writeCard,
            { backgroundColor: pressed ? theme.backgroundSelected : theme.accent },
          ]}>
          <MaterialCommunityIcons name="pencil-outline" size={22} color={theme.accentText} />
          <View style={styles.writeText}>
            <ThemedText style={styles.writeTitle} themeColor="accentText">
              Write today
            </ThemedText>
            <ThemedText style={styles.writeSubtitle} themeColor="accentText">
              Start a new entry
            </ThemedText>
          </View>
        </Pressable>

        <View style={styles.shortcuts}>
          <ShortcutCard
            icon="calendar-blank-outline"
            title="Calendar"
            subtitle="View your days"
            onPress={() => router.push('/calendar')}
          />
          <ShortcutCard
            icon="star-outline"
            title="Highlights"
            subtitle="Last year, and the best of it"
            onPress={() => router.push('/highlights')}
          />
        </View>

        <Pressable
          onPress={() => router.push('/search')}
          style={({ pressed }) => [
            styles.askBar,
            {
              borderColor: theme.border,
              backgroundColor: pressed ? theme.backgroundSelected : theme.backgroundElement,
            },
          ]}>
          <MaterialCommunityIcons name="magnify" size={18} color={theme.textMuted} />
          <ThemedText style={styles.askText} themeColor="textMuted">
            Ask about your days...
          </ThemedText>
          <MaterialCommunityIcons name="microphone-outline" size={18} color={theme.textMuted} />
        </Pressable>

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
        ) : loaded ? (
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
  writeCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    padding: Spacing.four,
    borderRadius: Radius.medium,
  },
  writeText: { flex: 1, gap: 1 },
  writeTitle: Typography.label,
  writeSubtitle: { ...Typography.caption, opacity: 0.85 },
  shortcuts: { flexDirection: 'row', gap: Spacing.three },
  askBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    paddingVertical: Spacing.three,
    paddingHorizontal: Spacing.three,
    borderRadius: Radius.medium,
    borderWidth: StyleSheet.hairlineWidth,
  },
  askText: { ...Typography.caption, flex: 1 },
  section: { gap: Spacing.two, marginTop: Spacing.one },
  sectionHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  sectionTitle: Typography.label,
  viewAll: Typography.caption,
  empty: { alignItems: 'center', gap: Spacing.two, paddingVertical: Spacing.six },
  emptyTitle: Typography.title,
  emptyBody: { ...Typography.body, textAlign: 'center' },
});
