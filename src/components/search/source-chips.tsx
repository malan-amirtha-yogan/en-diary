import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing, Typography } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { entryHeadline, formatDayMonth } from '@/lib/date';
import type { AnswerSource } from '@/types/answer';

type Props = { sources: AnswerSource[] };

/**
 * No answer without provenance. Each chip opens the entry the claim came
 * from, so nothing the app says has to be taken on trust.
 */
export function SourceChips({ sources }: Props) {
  const theme = useTheme();
  const router = useRouter();

  if (sources.length === 0) return null;

  return (
    <View style={styles.row}>
      {sources.map((source) => (
        <Pressable
          key={source.entryId}
          onPress={() => router.push(`/day/${source.entryId}`)}
          accessibilityRole="link"
          accessibilityLabel={`Open the entry from ${formatDayMonth(source.entryDate)}`}
          style={({ pressed }) => [
            styles.chip,
            {
              borderColor: theme.border,
              backgroundColor: pressed ? theme.backgroundSelected : theme.backgroundElement,
            },
          ]}>
          <ThemedText type="small" themeColor="textSecondary">
            {formatDayMonth(source.entryDate)}
          </ThemedText>
          <ThemedText type="small" numberOfLines={1} style={styles.label}>
            {entryHeadline(source.snippet ?? '', source.title)}
          </ThemedText>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    maxWidth: '100%',
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.three,
    borderRadius: Radius.large,
    borderWidth: StyleSheet.hairlineWidth,
  },
  label: { ...Typography.caption, flexShrink: 1 },
});
