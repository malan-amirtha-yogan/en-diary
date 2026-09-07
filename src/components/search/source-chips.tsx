import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing, Typography } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { formatDayMonth } from '@/lib/date';
import type { AnswerSource } from '@/types/answer';

type Props = { sources: AnswerSource[] };

/**
 * No answer without provenance. Each chip opens the entry the claim came
 * from, so nothing the app says has to be taken on trust.
 *
 * The date only. These used to carry a snippet of the entry too, which meant
 * a one-line answer arrived under a paragraph of the writing it came from -
 * text the asker had written themselves and could open in one tap. The link
 * is the provenance; repeating the entry is not.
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
          <MaterialCommunityIcons name="text-box-outline" size={13} color={theme.textMuted} />
          <ThemedText type="small" themeColor="textSecondary">
            {formatDayMonth(source.entryDate)}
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
