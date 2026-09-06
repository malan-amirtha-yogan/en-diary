import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing, Typography } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

type Props = {
  icon: React.ComponentProps<typeof MaterialCommunityIcons>['name'];
  title: string;
  subtitle: string;
  onPress: () => void;
  /** `accent` is the one card the eye should land on first. One per grid. */
  tone?: 'plain' | 'accent';
  /**
   * A count worth noticing - days written this month, entries waiting. Never
   * a bare dot: a mark the user cannot read the meaning of is decoration, and
   * colour on its own is not allowed to carry it either.
   */
  badge?: string | null;
};

export function ShortcutCard({
  icon,
  title,
  subtitle,
  onPress,
  tone = 'plain',
  badge = null,
}: Props) {
  const theme = useTheme();
  const accent = tone === 'accent';

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={badge ? `${title}, ${subtitle}, ${badge}` : `${title}, ${subtitle}`}
      style={({ pressed }) => [
        styles.card,
        accent
          ? { backgroundColor: pressed ? theme.backgroundSelected : theme.accent }
          : {
              backgroundColor: pressed ? theme.backgroundSelected : theme.backgroundElement,
              borderColor: theme.border,
              borderWidth: StyleSheet.hairlineWidth,
            },
      ]}>
      <View style={styles.top}>
        <MaterialCommunityIcons
          name={icon}
          size={20}
          color={accent ? theme.accentText : theme.textSecondary}
        />
        {badge ? (
          <View
            style={[
              styles.badge,
              { backgroundColor: accent ? theme.accentText : theme.backgroundSelected },
            ]}>
            <ThemedText
              style={styles.badgeText}
              themeColor={accent ? 'accent' : 'textSecondary'}>
              {badge}
            </ThemedText>
          </View>
        ) : null}
      </View>

      <ThemedText style={styles.title} themeColor={accent ? 'accentText' : 'text'}>
        {title}
      </ThemedText>
      <ThemedText
        style={[styles.subtitle, accent ? styles.onAccent : null]}
        themeColor={accent ? 'accentText' : 'textMuted'}>
        {subtitle}
      </ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    flex: 1,
    gap: Spacing.one,
    padding: Spacing.three,
    borderRadius: Radius.medium,
    // Keeps the four cards of a grid the same height when one title wraps.
    minHeight: 96,
    justifyContent: 'flex-end',
  },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', flex: 1 },
  badge: {
    borderRadius: Radius.large,
    paddingHorizontal: Spacing.two,
    paddingVertical: 1,
  },
  badgeText: { ...Typography.caption, fontSize: 11 },
  title: Typography.label,
  subtitle: Typography.caption,
  onAccent: { opacity: 0.85 },
});
