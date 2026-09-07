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
import { categoryColor, type Category } from '@/constants/categories';
import { Spacing, Typography } from '@/constants/theme';
import { useColorTheme, useTheme } from '@/hooks/use-theme';
import { toLocalDate, type LocalDate } from '@/lib/date';

const WEEK_STARTS_ON = 1;
const WEEKDAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

type Props = {
  /** Any date inside the month to draw. */
  anchor: Date;
  /** Dates that have at least one entry. */
  markedDates: ReadonlySet<LocalDate>;
  /**
   * The category that ran through each day, where its entries have been
   * summarized. A day that is written but not yet summarized is absent, and
   * keeps the neutral dot rather than being given a category it has not
   * earned.
   */
  categoryByDate?: ReadonlyMap<LocalDate, Category>;
  /**
   * The day the grid is being used to choose, filled in accent. Distinct from
   * today, which is only ringed: when picking a date those are two different
   * facts and the grid has to show both at once.
   */
  selectedDate?: LocalDate | null;
  onSelectDay: (date: LocalDate) => void;
  onLongPressDay?: (date: LocalDate) => void;
};

/**
 * The dot means "this day has an entry", and takes the colour of the day's
 * dominant category once there is one. Colour never carries that alone: the
 * legend under the grid names every colour on screen, and opening the day
 * shows the categories as labelled pills.
 */
export function MonthGrid({
  anchor,
  markedDates,
  categoryByDate,
  selectedDate = null,
  onSelectDay,
  onLongPressDay,
}: Props) {
  const theme = useTheme();
  const scheme = useColorTheme();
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
          // When a selection is in play it owns the fill and today keeps a
          // ring, so the two never collapse into one mark.
          const isSelected = selectedDate !== null && date === selectedDate;
          const filled = selectedDate !== null ? isSelected : isToday;

          return (
            <Pressable
              key={date}
              onPress={() => onSelectDay(date)}
              onLongPress={onLongPressDay ? () => onLongPressDay(date) : undefined}
              accessibilityRole="button"
              accessibilityState={{ selected: isSelected }}
              style={styles.cell}>
              <View
                style={[
                  styles.dayCircle,
                  filled && { backgroundColor: theme.accent },
                  selectedDate !== null && isToday && !isSelected
                    ? { borderWidth: 1, borderColor: theme.accent }
                    : null,
                ]}>
                <ThemedText
                  style={styles.dayNumber}
                  themeColor={filled ? 'accentText' : inMonth ? 'text' : 'textMuted'}>
                  {day.getDate()}
                </ThemedText>
              </View>
              <View
                style={[
                  styles.dot,
                  markedDates.has(date) && {
                    backgroundColor: categoryByDate?.has(date)
                      ? categoryColor(categoryByDate.get(date) as Category, scheme)
                      : theme.textMuted,
                  },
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
