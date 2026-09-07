import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing, Typography } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

type Props = {
  /** Null when the load succeeded, which is the ordinary case. */
  message: string | null;
};

/**
 * Shown in place of an empty state when the read itself failed. The
 * distinction is the whole point: an empty diary and an unreadable one look
 * identical otherwise, and being told your entries are gone when they are not
 * is the worst thing this app can do.
 */
export function LoadFailure({ message }: Props) {
  const theme = useTheme();
  const router = useRouter();
  if (!message) return null;

  return (
    <View style={[styles.card, { backgroundColor: theme.backgroundElement, borderColor: theme.danger }]}>
      <View style={styles.head}>
        <MaterialCommunityIcons name="database-alert-outline" size={18} color={theme.danger} />
        <ThemedText type="smallBold" style={{ color: theme.danger }}>
          Could not read your entries
        </ThemedText>
      </View>

      <ThemedText type="small" themeColor="textSecondary">
        {message}
      </ThemedText>

      <ThemedText type="small" themeColor="textMuted">
        This is not the same as having none. Nothing has been deleted.
      </ThemedText>

      <Pressable
        onPress={() => router.push('/recover')}
        accessibilityRole="button"
        style={({ pressed }) => [
          styles.action,
          {
            borderColor: theme.border,
            backgroundColor: pressed ? theme.backgroundSelected : 'transparent',
          },
        ]}>
        <MaterialCommunityIcons name="database-search-outline" size={16} color={theme.text} />
        <ThemedText type="smallBold">Check the database</ThemedText>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: Spacing.two,
    padding: Spacing.three,
    borderRadius: Radius.medium,
    borderWidth: 1,
  },
  head: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  action: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: Spacing.two,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: Radius.small,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    marginTop: Spacing.one,
  },
  actionText: Typography.caption,
});
