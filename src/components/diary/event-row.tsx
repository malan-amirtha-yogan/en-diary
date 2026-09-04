import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { CATEGORY_META } from '@/constants/categories';
import { Spacing, Typography } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useTheme } from '@/hooks/use-theme';
import { formatAmount, formatEventTime } from '@/lib/date';
import type { EventRecord } from '@/db/repositories/events';

type Props = {
  event: EventRecord;
  onEdit?: () => void;
  /** Given only where the entity page can be reached from, so the editor's
   *  own list stays inert. */
  onEntity?: (entityId: number) => void;
};

/**
 * The category tint is always accompanied by the time label, the amount or
 * the entity name, so the colour is never the only thing carrying meaning.
 */
export function EventRow({ event, onEdit, onEntity }: Props) {
  const theme = useTheme();
  const scheme = useColorScheme();
  const meta = CATEGORY_META[event.category];
  const tint = meta[scheme === 'dark' ? 'dark' : 'light'];

  const time = formatEventTime(event);
  const amount = formatAmount(event.amount);
  const entityId = event.entityId;
  const linkable = onEntity !== undefined && entityId !== null && event.entityName !== null;
  // The name is pulled out of the detail line only when it is a link, so a
  // row without an entity page reads exactly as it did before.
  const detail = [amount, linkable ? null : event.entityName].filter(Boolean).join(' · ');

  return (
    <View style={styles.row}>
      <View style={[styles.icon, { backgroundColor: `${tint}22` }]}>
        <MaterialCommunityIcons name={meta.icon as never} size={16} color={tint} />
      </View>

      <View style={styles.text}>
        {time ? (
          <ThemedText style={[styles.time, { color: tint }]}>{time}</ThemedText>
        ) : null}
        <ThemedText style={styles.action}>{event.action}</ThemedText>
        {detail ? (
          <ThemedText style={styles.detail} themeColor="textMuted">
            {detail}
          </ThemedText>
        ) : null}
        {linkable && entityId !== null ? (
          <Pressable
            onPress={() => onEntity?.(entityId)}
            hitSlop={6}
            accessibilityLabel={`About ${event.entityName}`}>
            <ThemedText style={[styles.detail, { color: theme.accent }]}>
              {event.entityName}
            </ThemedText>
          </Pressable>
        ) : null}
      </View>

      {onEdit ? (
        <Pressable onPress={onEdit} hitSlop={10} accessibilityLabel={`Edit ${event.action}`}>
          <MaterialCommunityIcons
            name={event.isUserVerified ? 'pencil' : 'pencil-outline'}
            size={16}
            color={event.isUserVerified ? theme.accent : theme.textMuted}
          />
        </Pressable>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'flex-start', gap: Spacing.three, paddingVertical: Spacing.two },
  icon: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1, gap: 1 },
  time: Typography.caption,
  action: Typography.label,
  detail: Typography.caption,
});
