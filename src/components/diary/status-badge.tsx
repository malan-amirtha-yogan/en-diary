import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { StyleSheet, View } from 'react-native';

import { LoadingDots } from '@/components/diary/loading-dots';
import { ThemedText } from '@/components/themed-text';
import { type ProcessingStatus } from '@/constants/categories';
import { Spacing, Typography } from '@/constants/theme';
import { useProcessingWord } from '@/hooks/use-processing-words';
import { useTheme } from '@/hooks/use-theme';

const ICON: Record<ProcessingStatus, React.ComponentProps<typeof MaterialCommunityIcons>['name']> = {
  idle: 'check',
  queued: 'clock-outline',
  summarizing: 'auto-fix',
  ready: 'creation',
  failed: 'alert-circle-outline',
  waiting_connection: 'cloud-off-outline',
};

/** Work still in flight animates; anything settled shows its icon. */
const IN_FLIGHT: ProcessingStatus[] = ['queued', 'summarizing', 'waiting_connection'];

type Props = { status: ProcessingStatus };

/**
 * Never colour alone: the label from constants/categories.ts is always shown
 * next to the icon, so the status reads without relying on hue.
 */
export function StatusBadge({ status }: Props) {
  const theme = useTheme();
  const word = useProcessingWord(status);
  // `failed` shows nothing at all: the diary is not the place to be told the
  // gateway had a bad day. Settings carries the queue and the log.
  if (status === 'idle' || status === 'failed') return null;

  const color = status === 'summarizing' || status === 'ready' ? theme.accent : theme.textMuted;

  return (
    <View style={styles.badge}>
      {IN_FLIGHT.includes(status) ? (
        <LoadingDots color={color} />
      ) : (
        <MaterialCommunityIcons name={ICON[status]} size={12} color={color} />
      )}
      <ThemedText style={[styles.label, { color }]}>{word}</ThemedText>
    </View>
  );
}

const styles = StyleSheet.create({
  badge: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one },
  label: Typography.caption,
});
