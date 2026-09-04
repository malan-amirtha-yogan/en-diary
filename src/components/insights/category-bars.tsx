import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { CATEGORY_META, type Category } from '@/constants/categories';
import { Radius, Spacing, Typography } from '@/constants/theme';
import { useColorTheme, useTheme } from '@/hooks/use-theme';

type Row = { category: Category; value: number };

type Props = {
  rows: Row[];
  /** Rendered after the number, e.g. "₹" before or "times" after. */
  format: (value: number) => string;
};

/**
 * Colour never carries meaning alone: every bar has its icon and its label
 * beside it, so the chart reads with the colour removed entirely.
 */
export function CategoryBars({ rows, format }: Props) {
  const theme = useTheme();
  const scheme = useColorTheme();

  if (rows.length === 0) return null;
  const largest = Math.max(...rows.map((row) => row.value));

  return (
    <View style={styles.list}>
      {rows.map((row) => {
        const meta = CATEGORY_META[row.category];
        const color = scheme === 'dark' ? meta.dark : meta.light;
        const width = largest > 0 ? Math.max(4, (row.value / largest) * 100) : 4;

        return (
          <View key={row.category} style={styles.row}>
            <View style={styles.labelRow}>
              <MaterialCommunityIcons
                name={meta.icon as React.ComponentProps<typeof MaterialCommunityIcons>['name']}
                size={16}
                color={color}
              />
              <ThemedText type="small" style={styles.label}>
                {meta.label}
              </ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                {format(row.value)}
              </ThemedText>
            </View>
            <View style={[styles.track, { backgroundColor: theme.backgroundElement }]}>
              <View style={[styles.fill, { width: `${width}%`, backgroundColor: color }]} />
            </View>
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  list: { gap: Spacing.three },
  row: { gap: Spacing.one },
  labelRow: { flexDirection: 'row', alignItems: 'center', gap: Spacing.two },
  label: { ...Typography.caption, flex: 1 },
  track: { height: 8, borderRadius: Radius.small, overflow: 'hidden' },
  fill: { height: 8, borderRadius: Radius.small },
});
