import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { addMonths, format, subDays } from 'date-fns';
import { useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';

import { MonthGrid } from '@/components/calendar/month-grid';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing, Typography } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import {
  formatShortDate,
  fromLocalDate,
  isFutureDate,
  toLocalDate,
  type LocalDate,
} from '@/lib/date';

type Props = {
  visible: boolean;
  /** The date the entry currently carries. */
  value: LocalDate;
  /** Days that already have an entry, so a busy day is visible while choosing. */
  markedDates?: ReadonlySet<LocalDate>;
  onCancel: () => void;
  onChoose: (date: LocalDate) => void;
};

const EMPTY: ReadonlySet<LocalDate> = new Set();

/**
 * Choosing which day an entry belongs to.
 *
 * The date used to be a label. Writing up yesterday evening meant either
 * accepting today's date or backing out to the calendar and long-pressing the
 * right day - so the entry that took the most effort to write was the one
 * most likely to be filed on the wrong day.
 *
 * Reuses the calendar's own grid rather than drawing a second one, so a month
 * looks the same wherever it appears and the dots still show which days
 * already have writing on them.
 */
export function DatePickerSheet({
  visible,
  value,
  markedDates = EMPTY,
  onCancel,
  onChoose,
}: Props) {
  const theme = useTheme();
  const [anchor, setAnchor] = useState(() => fromLocalDate(value));

  const today = toLocalDate();
  const yesterday = toLocalDate(subDays(fromLocalDate(today), 1));

  // Today is the last day there is. Paging past this month would show a grid
  // with nothing selectable in it, so the arrow stops here.
  const atLastMonth = format(anchor, 'yyyy-MM') >= today.slice(0, 7);

  /** The grid disables future days, so this only guards the programmatic path. */
  const choose = (date: LocalDate) => {
    if (isFutureDate(date, today)) return;
    onChoose(date);
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onCancel}
      // Opening should land on the entry's own month rather than wherever the
      // last visit was left. An event, not an effect: this is the moment the
      // sheet appears, which is exactly when the month should be decided.
      onShow={() => setAnchor(fromLocalDate(value))}
      statusBarTranslucent>
      {/* Tapping the dimmed area is the same as cancelling, which is what a
          sheet is expected to do. */}
      <Pressable style={styles.backdrop} onPress={onCancel} accessibilityLabel="Close">
        <Pressable
          // Swallows taps so pressing inside the sheet does not dismiss it.
          onPress={() => {}}
          style={[styles.sheet, { backgroundColor: theme.background, borderColor: theme.border }]}>
          <View style={styles.head}>
            <ThemedText style={styles.heading}>Date of this entry</ThemedText>
            <Pressable onPress={onCancel} hitSlop={12} accessibilityLabel="Cancel">
              <MaterialCommunityIcons name="close" size={20} color={theme.textMuted} />
            </Pressable>
          </View>

          <View style={styles.quick}>
            {[
              { label: 'Today', date: today },
              { label: 'Yesterday', date: yesterday },
            ].map((option) => {
              const active = value === option.date;
              return (
                <Pressable
                  key={option.label}
                  onPress={() => choose(option.date)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: active }}
                  style={({ pressed }) => [
                    styles.chip,
                    {
                      borderColor: active ? theme.accent : theme.border,
                      backgroundColor:
                        active || pressed ? theme.backgroundSelected : theme.backgroundElement,
                    },
                  ]}>
                  <ThemedText type="smallBold" themeColor={active ? 'text' : 'textSecondary'}>
                    {option.label}
                  </ThemedText>
                </Pressable>
              );
            })}
          </View>

          <View style={styles.monthRow}>
            <Pressable
              onPress={() => setAnchor(addMonths(anchor, -1))}
              hitSlop={10}
              accessibilityLabel="Previous month">
              <MaterialCommunityIcons name="chevron-left" size={24} color={theme.textSecondary} />
            </Pressable>
            <ThemedText type="smallBold">{format(anchor, 'MMMM yyyy')}</ThemedText>
            <Pressable
              onPress={() => setAnchor(addMonths(anchor, 1))}
              disabled={atLastMonth}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityState={{ disabled: atLastMonth }}
              accessibilityLabel="Next month">
              <MaterialCommunityIcons
                name="chevron-right"
                size={24}
                color={atLastMonth ? theme.border : theme.textSecondary}
              />
            </Pressable>
          </View>

          <MonthGrid
            anchor={anchor}
            markedDates={markedDates}
            selectedDate={value}
            maxDate={today}
            onSelectDay={choose}
          />

          <ThemedText type="small" themeColor="textMuted" style={styles.note}>
            Currently {formatShortDate(value)}. A dot marks a day you have already written on.
            Days after today cannot be chosen.
          </ThemedText>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0,0,0,0.45)',
  },
  sheet: {
    gap: Spacing.three,
    padding: Spacing.four,
    borderTopLeftRadius: Radius.large,
    borderTopRightRadius: Radius.large,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  heading: Typography.title,
  quick: { flexDirection: 'row', gap: Spacing.two },
  chip: {
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: Radius.large,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
  monthRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  note: { paddingTop: Spacing.one },
});
