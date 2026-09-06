import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing, Typography } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import type { EventRecord } from '@/db/repositories/events';
import { formatAmount } from '@/lib/date';
import { expenseByCategory, moneyTotals, netTotal } from '@/lib/expense';
import { CategoryBars } from '@/components/insights/category-bars';

type Props = {
  events: EventRecord[];
  compact?: boolean;
};

/**
 * Money in and money out are shown as two figures, never one. Adding them
 * together made a credited salary read as a day of heavy spending.
 */
export function ExpenseSummary({ events, compact = false }: Props) {
  const theme = useTheme();
  const totals = moneyTotals(events);
  const anything = totals.spentCount + totals.receivedCount + totals.unclearCount;
  if (anything === 0) return null;

  const byCategory = expenseByCategory(events);
  const showBreakdown = !compact && byCategory.length > 1;
  const net = netTotal(totals);

  return (
    <View
      style={[styles.card, { backgroundColor: theme.backgroundElement, borderColor: theme.border }]}>
      <View style={styles.figures}>
        {totals.spentCount > 0 ? (
          <View style={styles.figure}>
            <View style={styles.figureLabel}>
              <MaterialCommunityIcons name="arrow-top-right" size={14} color={theme.danger} />
              <ThemedText style={styles.label} themeColor="textMuted">
                Spent
              </ThemedText>
            </View>
            <ThemedText style={styles.total}>{formatAmount(totals.spent)}</ThemedText>
            <ThemedText type="small" themeColor="textMuted">
              {totals.spentCount} {totals.spentCount === 1 ? 'expense' : 'expenses'}
            </ThemedText>
          </View>
        ) : null}

        {totals.receivedCount > 0 ? (
          <View style={styles.figure}>
            <View style={styles.figureLabel}>
              <MaterialCommunityIcons name="arrow-bottom-left" size={14} color={theme.accent} />
              <ThemedText style={styles.label} themeColor="textMuted">
                Received
              </ThemedText>
            </View>
            <ThemedText style={styles.total}>{formatAmount(totals.received)}</ThemedText>
            <ThemedText type="small" themeColor="textMuted">
              {totals.receivedCount} {totals.receivedCount === 1 ? 'credit' : 'credits'}
            </ThemedText>
          </View>
        ) : null}
      </View>

      {net !== null ? (
        <ThemedText type="small" themeColor="textSecondary">
          {net >= 0 ? `${formatAmount(net)} left over` : `${formatAmount(-net)} more out than in`}
        </ThemedText>
      ) : null}

      {/* Never folded into either total: the entry did not say which way it
          went, and picking one would be inventing it. */}
      {totals.unclearCount > 0 ? (
        <ThemedText type="small" themeColor="textMuted">
          {formatAmount(totals.unclear)} in {totals.unclearCount}{' '}
          {totals.unclearCount === 1 ? 'amount' : 'amounts'} that did not say in or out. Tap the
          event to set it.
        </ThemedText>
      ) : null}

      {showBreakdown ? (
        <View style={styles.breakdown}>
          <ThemedText style={styles.breakdownLabel} themeColor="textMuted">
            Spending by category
          </ThemedText>
          <CategoryBars
            rows={byCategory.map((row) => ({ category: row.category, value: row.total }))}
            format={(value) => formatAmount(value) ?? ''}
          />
        </View>
      ) : null}

      {!showBreakdown && byCategory.length === 1 ? (
        <ThemedText type="small" themeColor="textMuted">
          Spending in {byCategory[0].category}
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
  figures: { flexDirection: 'row', gap: Spacing.four },
  figure: { gap: 2 },
  figureLabel: { flexDirection: 'row', alignItems: 'center', gap: Spacing.one },
  label: { ...Typography.caption, textTransform: 'uppercase', letterSpacing: 0.8 },
  total: Typography.title,
  breakdown: { gap: Spacing.two, marginTop: Spacing.one },
  breakdownLabel: Typography.caption,
});
