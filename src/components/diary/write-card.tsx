import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing, Typography } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

type Props = {
  todayEntryCount: number;
  onPress: () => void;
};

export function WriteCard({ todayEntryCount, onPress }: Props) {
  const theme = useTheme();
  const written = todayEntryCount > 0;

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.card,
        { backgroundColor: pressed ? theme.backgroundSelected : theme.accent },
      ]}>
      <MaterialCommunityIcons
        name={written ? 'plus' : 'pencil-outline'}
        size={22}
        color={theme.background}
      />
      <View style={styles.text}>
        <ThemedText style={[styles.title, { color: theme.background }]}>
          {written ? 'Add another entry' : 'Write about today'}
        </ThemedText>
        <ThemedText style={[styles.hint, { color: theme.background }]}>
          {written
            ? `${todayEntryCount} ${todayEntryCount === 1 ? 'entry' : 'entries'} so far today`
            : 'A paragraph is enough'}
        </ThemedText>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    borderRadius: Radius.large,
    padding: Spacing.four,
  },
  text: { flex: 1, gap: Spacing.half },
  title: Typography.title,
  hint: { ...Typography.caption, opacity: 0.85 },
});
