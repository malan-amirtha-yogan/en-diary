import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { CATEGORY_META, categoryColor, type Category } from '@/constants/categories';
import { Radius, Spacing, Typography } from '@/constants/theme';
import { useColorTheme, useTheme } from '@/hooks/use-theme';

type Props = {
  /** Only the categories actually drawn on the grid above. */
  categories: readonly Category[];
};

/**
 * What the dots mean. A coloured dot on its own is decoration - the rule the
 * whole palette is built on is that colour never carries meaning alone - so
 * the calendar cannot tint its dots without naming the colours somewhere in
 * the same view. Each row carries the category's own icon as well, which is
 * what makes it readable to someone who cannot separate the hues.
 */
export function CategoryLegend({ categories }: Props) {
  const theme = useTheme();
  const scheme = useColorTheme();
  if (categories.length === 0) return null;

  return (
    <View style={styles.container}>
      {categories.map((category) => (
        <View
          key={category}
          style={[styles.item, { backgroundColor: theme.backgroundElement }]}>
          <MaterialCommunityIcons
            name={CATEGORY_META[category].icon as never}
            size={12}
            color={categoryColor(category, scheme)}
          />
          <ThemedText style={styles.label} themeColor="textSecondary">
            {CATEGORY_META[category].label}
          </ThemedText>
        </View>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.one },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
    borderRadius: Radius.large,
    paddingHorizontal: Spacing.two,
    paddingVertical: 3,
  },
  label: { ...Typography.caption, fontSize: 11 },
});
