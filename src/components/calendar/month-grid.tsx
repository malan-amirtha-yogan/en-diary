import {
  eachDayOfInterval,
  endOfMonth,
  endOfWeek,
  isSameDay,
  isSameMonth,
  startOfMonth,
  startOfWeek,
} from 'date-fns';
import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Spacing, Typography } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { toLocalDate, type LocalDate } from '@/lib/date';

const WEEK_STARTS_ON = 1;
const WEEKDAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

type Props = {
  /** Any date inside the month to draw. */
  anchor: Date;
  /** Dates that have at least one entry. */
  markedDates: ReadonlySet<LocalDate>;
  onSelectDay: (date: LocalDate) => void;
  onLongPressDay: (date: LocalDate) => void;
};

/**
 * The dot means "this day has an entry" and carries no category meaning in
 * Phase 2, so it is drawn in the muted text colour rather than a category
 * colour. The date number sits under it, so the dot is never alone.
 */
export function MonthGrid({ anchor, markedDates, onSelectDay, onLongPressDay }: Props) {
  const theme = useTheme();
  const today = new Date();

  const days = eachDayOfInterval({
    start: startOfWeek(startOfMonth(anchor), { weekStartsOn: WEEK_STARTS_ON }),
    end: endOfWeek(endOfMonth(anchor), { weekStartsOn: WEEK_STARTS_ON }),
  });

  return (
    <View style={styles.container}>
      <View style={styles.weekdays}>
        {WEEKDAYS.map((day, index) => (
          <ThemedText key={`${day}-${index}`} style={styles.weekday} themeColor="textMuted">
            {day}
          </ThemedText>
        ))}
      </View>

      <View style={styles.grid}>
        {days.map((day) => {
          const date = toLocalDate(day);
          const inMonth = isSameMonth(day, anchor);
          const isToday = isSameDay(day, today);

          return (
            <Pressable
              key={date}
              onPress={() => onSelectDay(date)}
              onLongPress={() => onLongPressDay(date)}
              style={styles.cell}>
              <View
                style={[
                  styles.dayCircle,
                  isToday && { backgroundColor: theme.accent },
                ]}>
                <ThemedText
                  style={styles.dayNumber}
                  themeColor={isToday ? 'accentText' : inMonth ? 'text' : 'textMuted'}>
                  {day.getDate()}
                </ThemedText>
              </View>
              <View
                style={[
                  styles.dot,
                  markedDates.has(date) && { backgroundColor: theme.textMuted },
                ]}
              />
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: Spacing.two },
  weekdays: { flexDirection: 'row' },
  weekday: { ...Typography.caption, flex: 1, textAlign: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap' },
  cell: { width: `${100 / 7}%`, alignItems: 'center', paddingVertical: Spacing.one, gap: 2 },
  dayCircle: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  dayNumber: Typography.caption,
  dot: { width: 5, height: 5, borderRadius: 2.5, backgroundColor: 'transparent' },
});
