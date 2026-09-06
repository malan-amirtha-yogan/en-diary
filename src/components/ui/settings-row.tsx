import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing, Typography } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

type Props = {
  icon: React.ComponentProps<typeof MaterialCommunityIcons>['name'];
  title: string;
  /** The right-hand value, or what the row is waiting on. */
  value?: string | null;
  /** A second line under the title, for a row whose effect needs saying. */
  hint?: string | null;
  onPress: () => void;
  disabled?: boolean;
  /** Destructive rows read in the danger colour, icon and label together. */
  tone?: 'plain' | 'danger';
  /** Shows the chevron. Off for rows that act in place rather than navigate. */
  chevron?: boolean;
};

export function SettingsRow({
  icon,
  title,
  value = null,
  hint = null,
  onPress,
  disabled = false,
  tone = 'plain',
  chevron = false,
}: Props) {
  const theme = useTheme();
  const danger = tone === 'danger';
  const color = danger ? theme.danger : theme.text;

  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      accessibilityLabel={value ? `${title}, ${value}` : title}
      style={({ pressed }) => [
        styles.row,
        {
          backgroundColor: pressed ? theme.backgroundSelected : theme.backgroundElement,
          opacity: disabled ? 0.6 : 1,
        },
      ]}>
      <MaterialCommunityIcons
        name={icon}
        size={20}
        color={danger ? theme.danger : theme.textSecondary}
      />

      <View style={styles.text}>
        <ThemedText type="smallBold" style={{ color }}>
          {title}
        </ThemedText>
        {hint ? (
          <ThemedText type="small" themeColor="textMuted" numberOfLines={2}>
            {hint}
          </ThemedText>
        ) : null}
      </View>

      {value ? (
        <ThemedText type="small" themeColor="textMuted" numberOfLines={1} style={styles.value}>
          {value}
        </ThemedText>
      ) : null}
      {chevron ? (
        <MaterialCommunityIcons name="chevron-right" size={18} color={theme.textMuted} />
      ) : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    paddingVertical: Spacing.three,
    paddingHorizontal: Spacing.three,
    borderRadius: Radius.medium,
    // 48dp floor, so every row is a comfortable target even without a hint.
    minHeight: 48,
  },
  text: { flex: 1, gap: 1 },
  value: { ...Typography.caption, maxWidth: '45%', textAlign: 'right' },
});
