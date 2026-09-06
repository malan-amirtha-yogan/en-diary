import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';

import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing, Typography } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import {
  KIND_META,
  type Suggestion,
  type SuggestionKind,
} from '@/services/search/suggestions';

type Props = {
  kinds: SuggestionKind[];
  /** null means "a mix", which is what the screen opens on. */
  selected: SuggestionKind | null;
  suggestions: Suggestion[];
  onSelectKind: (kind: SuggestionKind | null) => void;
  onAsk: (question: string) => void;
};

/**
 * What the Ask screen shows before a question is asked. Every question here
 * came from a name the user has written, so tapping one always lands on a
 * real answer rather than teaching them that asking does not work.
 */
export function AskStarters({ kinds, selected, suggestions, onSelectKind, onAsk }: Props) {
  const theme = useTheme();

  return (
    <View style={styles.container}>
      {kinds.length > 0 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.chips}>
          {kinds.map((kind) => {
            const active = selected === kind;
            return (
              <Pressable
                key={kind}
                onPress={() => onSelectKind(active ? null : kind)}
                accessibilityRole="button"
                accessibilityState={{ selected: active }}
                style={({ pressed }) => [
                  styles.chip,
                  {
                    borderColor: active ? theme.accent : theme.border,
                    backgroundColor: active
                      ? theme.backgroundSelected
                      : pressed
                        ? theme.backgroundSelected
                        : theme.backgroundElement,
                  },
                ]}>
                <MaterialCommunityIcons
                  name={KIND_META[kind].icon as never}
                  size={15}
                  color={active ? theme.accent : theme.textMuted}
                />
                <ThemedText type="smallBold" themeColor={active ? 'text' : 'textSecondary'}>
                  {KIND_META[kind].label}
                </ThemedText>
              </Pressable>
            );
          })}
        </ScrollView>
      ) : null}

      <ThemedText style={styles.sectionLabel} themeColor="textMuted">
        Try asking
      </ThemedText>

      <View style={styles.list}>
        {suggestions.map((suggestion) => (
          <Pressable
            key={suggestion.question}
            onPress={() => onAsk(suggestion.question)}
            accessibilityRole="button"
            style={({ pressed }) => [
              styles.row,
              {
                backgroundColor: pressed ? theme.backgroundSelected : theme.backgroundElement,
              },
            ]}>
            <MaterialCommunityIcons
              name={KIND_META[suggestion.kind].icon as never}
              size={18}
              color={theme.textMuted}
            />
            <ThemedText type="small" style={styles.rowText}>
              {suggestion.question}
            </ThemedText>
            <MaterialCommunityIcons name="chevron-right" size={18} color={theme.textMuted} />
          </Pressable>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: Spacing.two },
  chips: { gap: Spacing.two, paddingVertical: Spacing.one },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.one,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: Radius.large,
    paddingHorizontal: Spacing.three,
    // 36dp tall: a chip is still a touch target.
    paddingVertical: Spacing.two,
  },
  sectionLabel: {
    ...Typography.caption,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    paddingHorizontal: Spacing.two,
    paddingTop: Spacing.two,
  },
  list: { gap: Spacing.two },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.three,
    borderRadius: Radius.medium,
    paddingHorizontal: Spacing.three,
    // 48dp tall, so the whole row is comfortably tappable.
    paddingVertical: Spacing.three,
  },
  rowText: { flex: 1 },
});
