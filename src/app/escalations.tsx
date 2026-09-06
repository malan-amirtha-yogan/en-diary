import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { EmptyState } from '@/components/ui/empty-state';
import { Radius, Spacing, Typography } from '@/constants/theme';
import {
  clearEscalations,
  countEscalations,
  listEscalationsByFrequency,
  type EscalationGroup,
} from '@/db/repositories/escalations';
import { useTheme } from '@/hooks/use-theme';
import { reportLoadFailure } from '@/lib/load';

/**
 * Tier 1 answers offline and cannot fabricate, so every question it declines
 * is a rule it does not have yet. Ordered by how often each question came
 * back: asked once is noise, asked eleven times is the next rule to write.
 */
const TIER_LABEL: Record<number, string> = {
  0: 'Nothing could answer it',
  1: 'Answered by rules',
  2: 'Answered by keyword search',
  3: 'Answered by the model, from your entries',
  4: 'Answered by the model reading the question',
};

function tierLabel(tier: number): string {
  return TIER_LABEL[tier] ?? 'Unknown';
}

function askedAgo(iso: string): string {
  const asked = new Date(iso);
  return Number.isNaN(asked.getTime()) ? '' : asked.toLocaleDateString();
}

export default function EscalationsScreen() {
  const theme = useTheme();
  const router = useRouter();

  const [groups, setGroups] = useState<EscalationGroup[]>([]);
  const [total, setTotal] = useState(0);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      const [found, count] = await Promise.all([
        listEscalationsByFrequency(),
        countEscalations(),
      ]);
      if (!active) return;
      setGroups(found);
      setTotal(count);
      setLoaded(true);
    })().catch((error: unknown) => reportLoadFailure('escalations', error));
    return () => {
      active = false;
    };
  }, []);

  const onClear = () => {
    Alert.alert(
      'Clear the question log',
      'This removes the record of which questions the app struggled with. Nothing you wrote is deleted.',
      [
        { text: 'Keep it', style: 'cancel' },
        {
          text: 'Clear',
          style: 'destructive',
          onPress: () => {
            void (async () => {
              await clearEscalations();
              setGroups([]);
              setTotal(0);
            })();
          },
        },
      ],
    );
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={12} accessibilityLabel="Back">
          <MaterialCommunityIcons name="arrow-left" size={22} color={theme.text} />
        </Pressable>
        <View style={styles.headerText}>
          <ThemedText style={styles.heading}>Hard questions</ThemedText>
          <ThemedText style={styles.subheading} themeColor="textMuted">
            Questions the offline answer could not handle, most repeated first.
          </ThemedText>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {groups.length === 0 ? (
          loaded ? (
            <EmptyState
              icon="comment-question-outline"
              title="Nothing to show"
              body="Every question so far was answered without the app having to reach further. Ask a few and check back."
            />
          ) : null
        ) : (
          <>
            <ThemedText style={styles.note} themeColor="textMuted">
              {groups.length} {groups.length === 1 ? 'question' : 'distinct questions'} across{' '}
              {total} {total === 1 ? 'ask' : 'asks'}.
            </ThemedText>

            {groups.map((group) => (
              <View
                key={group.question + group.lastAskedAt}
                style={[styles.card, { backgroundColor: theme.backgroundElement }]}>
                <View style={styles.cardTop}>
                  <ThemedText type="small" style={styles.question}>
                    {group.question}
                  </ThemedText>
                  <View style={[styles.count, { backgroundColor: theme.backgroundSelected }]}>
                    <ThemedText type="smallBold">{group.hits}×</ThemedText>
                  </View>
                </View>
                <ThemedText style={styles.cardMeta} themeColor="textMuted">
                  {tierLabel(group.lastAnsweredBy)} · last asked {askedAgo(group.lastAskedAt)}
                </ThemedText>
                <ThemedText type="small" themeColor="textSecondary">
                  {group.lastReason}
                </ThemedText>
              </View>
            ))}

            <ThemedText style={styles.note} themeColor="textMuted">
              A question near the top is one worth teaching the app to answer
              offline. The wording is kept exactly as it was asked.
            </ThemedText>

            <Pressable
              onPress={onClear}
              style={({ pressed }) => [
                styles.row,
                { backgroundColor: pressed ? theme.backgroundSelected : theme.backgroundElement },
              ]}>
              <ThemedText type="smallBold" style={{ color: theme.danger }}>
                Clear question log
              </ThemedText>
              <ThemedText type="small" themeColor="textMuted">
                {total} {total === 1 ? 'line' : 'lines'}
              </ThemedText>
            </Pressable>
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    gap: Spacing.three,
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.three,
  },
  headerText: { flex: 1, gap: 2 },
  heading: Typography.title,
  subheading: Typography.caption,
  content: { paddingHorizontal: Spacing.four, paddingBottom: Spacing.six, gap: Spacing.two },
  card: {
    borderRadius: Radius.small,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.three,
    gap: Spacing.one,
  },
  cardTop: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.two },
  question: { flex: 1 },
  count: {
    borderRadius: Radius.small,
    paddingHorizontal: Spacing.two,
    paddingVertical: 2,
  },
  cardMeta: Typography.caption,
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: Spacing.three,
    paddingHorizontal: Spacing.three,
    borderRadius: Radius.small,
  },
  note: { ...Typography.caption, paddingHorizontal: Spacing.two, paddingTop: Spacing.three },
});
