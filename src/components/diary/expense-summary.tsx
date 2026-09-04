import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing, Typography } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { EventRecord } from '@/db/repositories/events';
import { formatAmount } from '@/lib/date';
import { expenseByCategory, expenseTotals } from '@/lib/expense';
import { CategoryBars } from '@/components/insights/category-bars';

type Props = {
  events: EventRecord[];
  compact?: boolean;
};

export function ExpenseSummary({ events, compact = false }: Props) {
  const theme = useTheme();
  const { total, count } = expenseTotals(events);
  if (count === 0) return null;

  const byCategory = expenseByCategory(events);
  const showBreakdown = !compact && byCategory.length > 1;

  return (
    <View style={[styles.card, { backgroundColor: theme.backgroundElement, borderColor: theme.border }]}>
      <View style={styles.header}>
        <ThemedText style={styles.label} themeColor="textMuted">
          Total spent
        </ThemedText>
        <ThemedText style={styles.total}>{formatAmount(total)}</ThemedText>
        <ThemedText type="small" themeColor="textMuted">
          {count} {count === 1 ? 'expense' : 'expenses'} · added from what you wrote
        </ThemedText>
      </View>

      {showBreakdown ? (
        <View style={styles.breakdown}>
          <ThemedText style={styles.breakdownLabel} themeColor="textMuted">
            By category
          </ThemedText>
          <CategoryBars
            rows={byCategory.map((row) => ({ category: row.category, value: row.total }))}
            format={(value) => formatAmount(value) ?? ''}
          />
        </View>
      ) : null}

      {!showBreakdown && byCategory.length === 1 ? (
        <ThemedText type="small" themeColor="textMuted">
          In {byCategory[0].category} · ready for separate insights later
        </ThemedText>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: Spacing.two,
    padding: Spacing.three,
    borderRadius: Radius.medium,
    borderWidth: StyleSheet.hairlineWidth,
  },
  header: { gap: 2 },
  label: { ...Typography.caption, textTransform: 'uppercase', letterSpacing: 0.8 },
  total: Typography.title,
  breakdown: { gap: Spacing.two, marginTop: Spacing.one },
  breakdownLabel: Typography.caption,
});
