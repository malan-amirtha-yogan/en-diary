import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing, Typography } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { LocalDate } from '@/lib/date';
import { lineForDate } from '@/lib/prompt';

export function PromptBanner({ date }: { date: LocalDate }) {
  const theme = useTheme();

  return (
    <View style={[styles.banner, { backgroundColor: theme.backgroundElement }]}>
      <View style={[styles.glyph, { backgroundColor: theme.backgroundSelected }]}>
        <MaterialCommunityIcons name="feather" size={16} color={theme.accent} />
      </View>
      <ThemedText style={styles.text} themeColor="textSecondary">
        {lineForDate(date)}
      </ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    padding: Spacing.three,
    borderRadius: Radius.medium,
  },
  glyph: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  text: { ...Typography.caption, flex: 1 },
});
