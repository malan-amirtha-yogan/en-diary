import { useState } from 'react';
import { Modal, Pressable, ScrollView, StyleSheet, TextInput, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import {
  CATEGORIES,
  CATEGORY_META,
  PERIODS,
  PERIOD_LABEL,
  type Category,
  type Period,
} from '@/constants/categories';
import { Radius, Spacing, Typography } from '@/constants/theme';
import { useColorScheme } from '@/hooks/use-color-scheme';
import { useTheme } from '@/hooks/use-theme';
import type { EventPatch, EventRecord } from '@/db/repositories/events';

type Props = {
  event: EventRecord | null;
  onCancel: () => void;
  onSave: (patch: EventPatch) => void;
};

const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/;

/**
 * Time is edited as three explicit choices rather than one field, because the
 * difference between "evening" and "18:00" is the whole point: the app must
 * never turn a period into a clock the user did not write.
 */
export function EventEditor({ event, onCancel, onSave }: Props) {
  const theme = useTheme();
  const scheme = useColorScheme();

  const [action, setAction] = useState(event?.action ?? '');
  const [category, setCategory] = useState<Category>(event?.category ?? 'other');
  const [amount, setAmount] = useState(event?.amount === null ? '' : String(event?.amount ?? ''));
  const [entityName, setEntityName] = useState(event?.entityName ?? '');
  const [granularity, setGranularity] = useState(event?.timeGranularity ?? 'none');
  const [period, setPeriod] = useState<Period | null>(event?.period ?? null);
  const [timeValue, setTimeValue] = useState(event?.timeValue ?? '');

  if (!event) return null;

  const clockValid = granularity !== 'exact' || CLOCK.test(timeValue);
  const canSave = action.trim().length > 0 && clockValid;

  const save = () => {
    const parsedAmount = amount.trim() === '' ? null : Number(amount.replace(/[^\d.]/g, ''));
    onSave({
      action: action.trim(),
      category,
      amount: parsedAmount !== null && Number.isFinite(parsedAmount) ? parsedAmount : null,
      timeGranularity: granularity,
      timeValue: granularity === 'exact' ? timeValue : null,
      period: granularity === 'period' ? period : null,
      entityName: entityName.trim() === '' ? null : entityName.trim(),
    });
  };

  return (
    <Modal transparent animationType="slide" onRequestClose={onCancel}>
      <View style={styles.backdrop}>
        <View style={[styles.sheet, { backgroundColor: theme.background }]}>
          <View style={styles.sheetHeader}>
            <Pressable onPress={onCancel} hitSlop={10}>
              <ThemedText type="small" themeColor="textMuted">
                Cancel
              </ThemedText>
            </Pressable>
            <ThemedText type="smallBold">Edit event</ThemedText>
            <Pressable onPress={save} disabled={!canSave} hitSlop={10}>
              <ThemedText type="smallBold" style={{ color: canSave ? theme.accent : theme.textMuted }}>
                Save
              </ThemedText>
            </Pressable>
          </View>

          <ScrollView contentContainerStyle={styles.body}>
            <ThemedText style={styles.label} themeColor="textMuted">
              What happened
            </ThemedText>
            <TextInput
              style={[styles.input, { color: theme.text, backgroundColor: theme.backgroundElement }]}
              value={action}
              onChangeText={setAction}
              placeholder="Bike serviced"
              placeholderTextColor={theme.textMuted}
            />

            <ThemedText style={styles.label} themeColor="textMuted">
              Category
            </ThemedText>
            <View style={styles.chips}>
              {CATEGORIES.map((value) => {
                const meta = CATEGORY_META[value];
                const tint = meta[scheme === 'dark' ? 'dark' : 'light'];
                const selected = value === category;
                return (
                  <Pressable
                    key={value}
                    onPress={() => setCategory(value)}
                    style={[
                      styles.chip,
                      {
                        borderColor: selected ? tint : theme.border,
                        backgroundColor: selected ? `${tint}22` : 'transparent',
                      },
                    ]}>
                    <ThemedText style={styles.chipLabel} themeColor={selected ? 'text' : 'textMuted'}>
                      {meta.label}
                    </ThemedText>
                  </Pressable>
                );
              })}
            </View>

            <ThemedText style={styles.label} themeColor="textMuted">
              Who or what
            </ThemedText>
            <TextInput
              style={[styles.input, { color: theme.text, backgroundColor: theme.backgroundElement }]}
              value={entityName}
              onChangeText={setEntityName}
              placeholder="Leave empty if not mentioned"
              placeholderTextColor={theme.textMuted}
            />

            <ThemedText style={styles.label} themeColor="textMuted">
              Amount in rupees
            </ThemedText>
            <TextInput
              style={[styles.input, { color: theme.text, backgroundColor: theme.backgroundElement }]}
              value={amount}
              onChangeText={setAmount}
              placeholder="Leave empty if no amount was written"
              placeholderTextColor={theme.textMuted}
              inputMode="numeric"
            />

            <ThemedText style={styles.label} themeColor="textMuted">
              Time
            </ThemedText>
            <View style={styles.chips}>
              {(['none', 'period', 'exact'] as const).map((value) => (
                <Pressable
                  key={value}
                  onPress={() => setGranularity(value)}
                  style={[
                    styles.chip,
                    {
                      borderColor: granularity === value ? theme.accent : theme.border,
                      backgroundColor: granularity === value ? theme.backgroundSelected : 'transparent',
                    },
                  ]}>
                  <ThemedText
                    style={styles.chipLabel}
                    themeColor={granularity === value ? 'text' : 'textMuted'}>
                    {value === 'none' ? 'Not stated' : value === 'period' ? 'Part of day' : 'Exact time'}
                  </ThemedText>
                </Pressable>
              ))}
            </View>

            {granularity === 'period' ? (
              <View style={styles.chips}>
                {PERIODS.map((value) => (
                  <Pressable
                    key={value}
                    onPress={() => setPeriod(value)}
                    style={[
                      styles.chip,
                      {
                        borderColor: period === value ? theme.accent : theme.border,
                        backgroundColor: period === value ? theme.backgroundSelected : 'transparent',
                      },
                    ]}>
                    <ThemedText
                      style={styles.chipLabel}
                      themeColor={period === value ? 'text' : 'textMuted'}>
                      {PERIOD_LABEL[value]}
                    </ThemedText>
                  </Pressable>
                ))}
              </View>
            ) : null}

            {granularity === 'exact' ? (
              <>
                <TextInput
                  style={[styles.input, { color: theme.text, backgroundColor: theme.backgroundElement }]}
                  value={timeValue}
                  onChangeText={setTimeValue}
                  placeholder="18:40"
                  placeholderTextColor={theme.textMuted}
                />
                {!clockValid ? (
                  <ThemedText style={styles.error} themeColor="textMuted">
                    Use 24 hour time, like 18:40.
                  </ThemedText>
                ) : null}
              </>
            ) : null}

            <ThemedText style={styles.footnote} themeColor="textMuted">
              Saving marks this event as checked by you, so processing this entry
              again will not overwrite it.
            </ThemedText>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: 'flex-end', backgroundColor: '#00000088' },
  sheet: { maxHeight: '88%', borderTopLeftRadius: Radius.large, borderTopRightRadius: Radius.large },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: Spacing.four,
  },
  body: { paddingHorizontal: Spacing.four, paddingBottom: Spacing.six, gap: Spacing.two },
  label: { ...Typography.caption, marginTop: Spacing.two },
  input: { ...Typography.body, borderRadius: Radius.small, paddingHorizontal: Spacing.three, paddingVertical: Spacing.two },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  chip: {
    paddingVertical: Spacing.one,
    paddingHorizontal: Spacing.three,
    borderRadius: Radius.large,
    borderWidth: StyleSheet.hairlineWidth,
  },
  chipLabel: Typography.caption,
  error: Typography.caption,
  footnote: { ...Typography.caption, marginTop: Spacing.three },
});
