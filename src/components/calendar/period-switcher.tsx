import { Pressable, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing, Typography } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';

export const PERIODS = ['week', 'month', 'year'] as const;
export type Period = (typeof PERIODS)[number];

const LABEL: Record<Period, string> = { week: 'Week', month: 'Month', year: 'Year' };

type Props = {
  value: Period;
  onChange: (period: Period) => void;
};

export function PeriodSwitcher({ value, onChange }: Props) {
  const theme = useTheme();

  return (
    <View style={[styles.track, { backgroundColor: theme.backgroundElement }]}>
      {PERIODS.map((period) => {
        const selected = period === value;
        return (
          <Pressable
            key={period}
            onPress={() => onChange(period)}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            style={[
              styles.segment,
              selected && { backgroundColor: theme.backgroundSelected },
            ]}>
            <ThemedText
              style={styles.label}
              themeColor={selected ? 'text' : 'textMuted'}>
              {LABEL[period]}
            </ThemedText>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  track: { flexDirection: 'row', borderRadius: Radius.small, padding: 2 },
  segment: {
    paddingVertical: Spacing.one,
    paddingHorizontal: Spacing.three,
    borderRadius: Radius.small - 2,
  },
  label: Typography.caption,
});
