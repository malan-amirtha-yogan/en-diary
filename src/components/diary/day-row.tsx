import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Pressable, StyleSheet, View } from 'react-native';

import { StatusBadge } from '@/components/diary/status-badge';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing, Typography } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { countWords, entryHeadline, formatDayMonth } from '@/lib/date';
import type { Entry } from '@/types/entry';

type Props = {
  entry: Entry;
  onPress: () => void;
};

/**
 * The icon tile is neutral until Phase 3. An entry has no category of its
 * own - categories live on events, and there are no events yet - so tinting
 * the tile now would be inventing one. The date and word count sit beside it,
 * so the tile never carries meaning alone.
 */
export function DayRow({ entry, onPress }: Props) {
  const theme = useTheme();
  const words = countWords(entry.rawText);

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.row,
        { backgroundColor: pressed ? theme.backgroundSelected : theme.backgroundElement },
      ]}>
      <View style={[styles.tile, { backgroundColor: theme.backgroundSelected }]}>
        <MaterialCommunityIcons name="notebook-outline" size={18} color={theme.textSecondary} />
      </View>

      <View style={styles.text}>
        <ThemedText style={styles.date} themeColor="textMuted">
          {formatDayMonth(entry.entryDate)}
        </ThemedText>
        <ThemedText numberOfLines={1} style={styles.title}>
          {entryHeadline(entry.rawText, entry.title)}
        </ThemedText>
        <View style={styles.metaRow}>
          <ThemedText style={styles.meta} themeColor="textMuted">
            {words} {words === 1 ? 'word' : 'words'}
          </ThemedText>
          <StatusBadge status={entry.processingStatus} />
        </View>
      </View>

      <MaterialCommunityIcons name="chevron-right" size={20} color={theme.textMuted} />
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    padding: Spacing.three,
    borderRadius: Radius.medium,
  },
  tile: { width: 34, height: 34, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, gap: 1 },
  date: Typography.caption,
  title: Typography.label,
  metaRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  meta: Typography.caption,
});
