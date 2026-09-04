import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { LoadingDots } from '@/components/diary/loading-dots';
import { SourceChips } from '@/components/search/source-chips';
import { ThemedText } from '@/components/themed-text';
import { EmptyState } from '@/components/ui/empty-state';
import { Radius, Spacing, Typography } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import { ask, askWithEntity, type AskResult } from '@/services/search/router';
import type { EntityCandidate } from '@/services/search/parser';
import type { AnswerSource } from '@/types/answer';

/** Which tier answered is worth saying: they are not equally certain. */
const TIER_LABEL: Record<number, string> = {
  1: 'Counted from your entries',
  2: 'Found in your own words',
  3: 'Read from the entries below',
  4: 'Counted from your entries',
};

type Message = {
  id: number;
  role: 'you' | 'diary';
  text: string;
  note: string | null;
  sources: AnswerSource[];
  /** Set when the diary needs one tap to know which name was meant. */
  candidates: EntityCandidate[] | null;
};

let nextId = 1;

export default function AskScreen() {
  const theme = useTheme();
  const scroller = useRef<ScrollView>(null);

  const [question, setQuestion] = useState('');
  const [asked, setAsked] = useState('');
  const [messages, setMessages] = useState<Message[]>([]);
  const [thinking, setThinking] = useState(false);

  const push = (message: Omit<Message, 'id'>) => {
    setMessages((current) => [...current, { ...message, id: nextId++ }]);
  };

  const toMessage = (result: AskResult): Omit<Message, 'id'> => {
    if (result.kind === 'answer') {
      return {
        role: 'diary',
        text: result.answer.text,
        note: TIER_LABEL[result.answer.tier] ?? null,
        sources: result.answer.sources,
        candidates: null,
      };
    }
    if (result.kind === 'ambiguous') {
      return {
        role: 'diary',
        text: `Which ${result.surface} do you mean?`,
        note: null,
        sources: [],
        candidates: result.candidates,
      };
    }
    return {
      role: 'diary',
      text: result.reason,
      note: 'The question was logged, so this kind can be answered later.',
      sources: [],
      candidates: null,
    };
  };

  const run = async (task: Promise<AskResult>) => {
    setThinking(true);
    try {
      push(toMessage(await task));
    } catch {
      push({
        role: 'diary',
        text: 'Something went wrong reading your entries.',
        note: null,
        sources: [],
        candidates: null,
      });
    } finally {
      setThinking(false);
    }
  };

  const onAsk = () => {
    const text = question.trim();
    if (text.length === 0 || thinking) return;
    setQuestion('');
    setAsked(text);
    push({ role: 'you', text, note: null, sources: [], candidates: null });
    void run(ask(text));
  };

  const onChoose = (candidate: EntityCandidate) => {
    push({ role: 'you', text: candidate.name, note: null, sources: [], candidates: null });
    void run(askWithEntity(asked, candidate));
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]} edges={['top']}>
      {/* 'padding' on Android too: edge-to-edge stopped the window resizing for the keyboard, which is what used to move the composer clear of it. */}
      <KeyboardAvoidingView style={styles.container} behavior="padding">
        <ThemedText style={styles.heading}>Ask your diary</ThemedText>

        <ScrollView
          ref={scroller}
          contentContainerStyle={styles.thread}
          keyboardShouldPersistTaps="handled"
          onContentSizeChange={() => scroller.current?.scrollToEnd({ animated: true })}>
          {messages.length === 0 && !thinking ? (
            <View style={styles.empty}>
              <EmptyState
                icon="chat-outline"
                title="Ask about your own days"
                body="People, places, spending, dates. Every answer links back to the entry it came from."
              />
            </View>
          ) : null}

          {messages.map((message) => (
            <View
              key={message.id}
              style={[
                styles.bubbleRow,
                message.role === 'you' ? styles.fromYou : styles.fromDiary,
              ]}>
              <View
                style={[
                  styles.bubble,
                  message.role === 'you'
                    ? { backgroundColor: theme.accent, borderBottomRightRadius: Radius.small }
                    : {
                        backgroundColor: theme.backgroundElement,
                        borderBottomLeftRadius: Radius.small,
                      },
                ]}>
                <ThemedText
                  style={styles.bubbleText}
                  themeColor={message.role === 'you' ? 'accentText' : 'text'}>
                  {message.text}
                </ThemedText>

                {message.candidates ? (
                  <View style={styles.choices}>
                    {message.candidates.map((candidate) => (
                      <Pressable
                        key={candidate.id}
                        onPress={() => onChoose(candidate)}
                        style={({ pressed }) => [
                          styles.choice,
                          {
                            borderColor: theme.border,
                            backgroundColor: pressed
                              ? theme.backgroundSelected
                              : theme.background,
                          },
                        ]}>
                        <ThemedText type="smallBold">{candidate.name}</ThemedText>
                      </Pressable>
                    ))}
                  </View>
                ) : null}

                <SourceChips sources={message.sources} />

                {message.note ? (
                  <ThemedText type="small" themeColor="textMuted">
                    {message.note}
                  </ThemedText>
                ) : null}
              </View>
            </View>
          ))}

          {thinking ? (
            <View style={[styles.bubbleRow, styles.fromDiary]}>
              <View style={[styles.bubble, { backgroundColor: theme.backgroundElement }]}>
                <LoadingDots color={theme.textMuted} />
              </View>
            </View>
          ) : null}
        </ScrollView>

        {/* Sits directly above the tab bar, the way a chat box should. */}
        <View style={[styles.composer, { borderTopColor: theme.border }]}>
          <View style={[styles.field, { backgroundColor: theme.backgroundElement }]}>
            <TextInput
              style={[styles.input, { color: theme.text }]}
              value={question}
              onChangeText={setQuestion}
              onSubmitEditing={onAsk}
              placeholder="Ask about your days"
              placeholderTextColor={theme.textMuted}
              returnKeyType="send"
              multiline
            />
            <Pressable
              onPress={onAsk}
              disabled={question.trim().length === 0 || thinking}
              hitSlop={8}
              accessibilityLabel="Ask">
              <MaterialCommunityIcons
                name="arrow-up-circle"
                size={30}
                color={question.trim().length === 0 || thinking ? theme.textMuted : theme.accent}
              />
            </Pressable>
          </View>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  heading: {
    ...Typography.title,
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.two,
    paddingBottom: Spacing.two,
  },
  thread: {
    paddingHorizontal: Spacing.four,
    paddingBottom: Spacing.four,
    gap: Spacing.three,
    flexGrow: 1,
  },
  empty: { flex: 1, justifyContent: 'center' },
  bubbleRow: { flexDirection: 'row' },
  fromYou: { justifyContent: 'flex-end', paddingLeft: Spacing.six },
  fromDiary: { justifyContent: 'flex-start', paddingRight: Spacing.five },
  bubble: {
    gap: Spacing.two,
    paddingVertical: Spacing.three,
    paddingHorizontal: Spacing.three,
    borderRadius: Radius.large,
    flexShrink: 1,
  },
  bubbleText: Typography.body,
  choices: { flexDirection: 'row', flexWrap: 'wrap', gap: Spacing.two },
  choice: {
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.three,
    borderRadius: Radius.large,
    borderWidth: StyleSheet.hairlineWidth,
  },
  composer: {
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.two,
    paddingBottom: Spacing.two,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  field: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: Spacing.two,
    padding: Spacing.two,
    paddingLeft: Spacing.three,
    borderRadius: Radius.large,
  },
  input: { ...Typography.body, flex: 1, maxHeight: 120, paddingVertical: Spacing.two },
});
