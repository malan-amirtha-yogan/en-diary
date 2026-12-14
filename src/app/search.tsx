import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView, useSafeAreaInsets } from 'react-native-safe-area-context';

import { AskStarters } from '@/components/search/ask-starters';
import { LoadingDots } from '@/components/diary/loading-dots';
import { SourceChips } from '@/components/search/source-chips';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing, Typography } from '@/constants/theme';
import { listRecentEntities } from '@/db/repositories/entities';
import { listTagNames } from '@/db/repositories/tags';
import { useTheme } from '@/hooks/use-theme';
import { ask, askWithEntity, type AskResult } from '@/services/search/router';
import {
  availableKinds,
  buildSuggestions,
  suggestionsForKind,
  type SuggestionInput,
  type SuggestionKind,
} from '@/services/search/suggestions';
import type { EntityCandidate } from '@/services/search/parser';
import { reportLoadFailure } from '@/lib/load';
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
  /**
   * The question these candidates came from, carried on the message itself.
   * It used to be read from one `asked` state at tap time, so asking a second
   * question and then answering the first one's clarification re-ran the
   * SECOND question against the first one's entity - a wrong answer arrived at
   * confidently, which is the one kind this app must not produce.
   */
  askedText: string | null;
};

let nextId = 1;

export default function AskScreen() {
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const scroller = useRef<ScrollView>(null);
  const field = useRef<TextInput>(null);

  const [question, setQuestion] = useState('');
  const [messages, setMessages] = useState<Message[]>([]);
  const [thinking, setThinking] = useState(false);
  const [vocabulary, setVocabulary] = useState<SuggestionInput>({ entities: [], tags: [] });
  const [kind, setKind] = useState<SuggestionKind | null>(null);

  // Read on focus, not on mount: entities and tags appear as entries are
  // summarized, so a diary that had nothing to suggest an hour ago may have
  // plenty now.
  useFocusEffect(
    useCallback(() => {
      let active = true;
      (async () => {
        const [entities, tags] = await Promise.all([listRecentEntities(), listTagNames()]);
        if (!active) return;
        setVocabulary({ entities, tags });
      })().catch((error: unknown) => reportLoadFailure('ask', error));
      return () => {
        active = false;
      };
    }, []),
  );

  const kinds = useMemo(() => availableKinds(vocabulary), [vocabulary]);
  const suggestions = useMemo(
    () => (kind ? suggestionsForKind(kind, vocabulary) : buildSuggestions(vocabulary)),
    [kind, vocabulary],
  );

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
        askedText: null,
      };
    }
    if (result.kind === 'ambiguous') {
      return {
        role: 'diary',
        text: `Which ${result.surface} do you mean?`,
        note: null,
        sources: [],
        candidates: result.candidates,
        // The router hands back the question it could not resolve. Kept here
        // so the tap answers that one whatever has been asked since.
        askedText: result.question,
      };
    }
    return {
      role: 'diary',
      text: result.reason,
      note: 'The question was logged, so this kind can be answered later.',
      sources: [],
      candidates: null,
      askedText: null,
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
        askedText: null,
      });
    } finally {
      setThinking(false);
    }
  };

  const submit = (raw: string) => {
    const text = raw.trim();
    if (text.length === 0 || thinking) return;
    setQuestion('');
    push({ role: 'you', text, note: null, sources: [], candidates: null, askedText: null });
    void run(ask(text));
  };

  const onAsk = () => submit(question);

  const sendable = question.trim().length > 0 && !thinking;

  const onChoose = (asked: string, candidate: EntityCandidate) => {
    if (thinking) return;
    push({
      role: 'you',
      text: candidate.name,
      note: null,
      sources: [],
      candidates: null,
      askedText: null,
    });
    void run(askWithEntity(asked, candidate));
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]} edges={['top']}>
      {/* `padding` on Android too. Expo SDK 54+ runs edge-to-edge, where the
          window no longer resizes for the keyboard, so leaving the behaviour
          undefined left the composer sitting underneath it. */}
      <KeyboardAvoidingView style={styles.container} behavior="padding">
        <View style={styles.headerText}>
          <ThemedText style={styles.heading}>Ask your diary</ThemedText>
          <ThemedText style={styles.subheading} themeColor="textMuted">
            Answered from your own entries, with a link back to each one.
          </ThemedText>
        </View>

        <ScrollView
          ref={scroller}
          contentContainerStyle={styles.thread}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
          onContentSizeChange={() => {
            if (messages.length > 0) scroller.current?.scrollToEnd({ animated: true });
          }}>
          {messages.length === 0 && !thinking ? (
            <AskStarters
              kinds={kinds}
              selected={kind}
              suggestions={suggestions}
              onSelectKind={setKind}
              onAsk={submit}
            />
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

                {message.candidates && message.askedText !== null ? (
                  <View style={styles.choices}>
                    {message.candidates.map((candidate) => (
                      <Pressable
                        key={candidate.id}
                        onPress={() => onChoose(message.askedText as string, candidate)}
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

        {/* Sits directly above the tab bar, the way a chat box should. The
            bottom inset is added by hand: the safe area is claimed at the top
            only, so that the thread can scroll under the status bar. */}
        <View
          style={[
            styles.composer,
            { borderTopColor: theme.border, paddingBottom: Spacing.two + insets.bottom },
          ]}>
          <Pressable
            onPress={() => field.current?.focus()}
            accessibilityRole="search"
            accessibilityLabel="Ask about your days"
            style={[styles.field, { backgroundColor: theme.backgroundElement }]}>
            <MaterialCommunityIcons name="magnify" size={20} color={theme.textMuted} />
            <TextInput
              ref={field}
              style={[styles.input, { color: theme.text }]}
              value={question}
              onChangeText={setQuestion}
              onSubmitEditing={onAsk}
              placeholder="e.g. What did I spend on food?"
              placeholderTextColor={theme.textMuted}
              returnKeyType="send"
              multiline
              // Without this a multiline field on Android treats Enter as a
              // newline and never fires onSubmitEditing, so the send key on
              // the keyboard silently did nothing.
              submitBehavior="submit"
            />
            <Pressable
              onPress={onAsk}
              disabled={sendable === false}
              hitSlop={10}
              accessibilityRole="button"
              accessibilityState={{ disabled: !sendable }}
              accessibilityLabel="Ask"
              style={styles.send}>
              <MaterialCommunityIcons
                name="arrow-up-circle"
                size={30}
                color={sendable ? theme.accent : theme.textMuted}
              />
            </Pressable>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  headerText: {
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.two,
    paddingBottom: Spacing.three,
    gap: 2,
  },
  heading: Typography.title,
  subheading: Typography.caption,
  thread: {
    paddingHorizontal: Spacing.four,
    paddingBottom: Spacing.four,
    gap: Spacing.three,
    flexGrow: 1,
  },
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
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  field: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: Spacing.two,
    padding: Spacing.two,
    paddingLeft: Spacing.three,
    borderRadius: Radius.large,
    // Keeps a one-line field a comfortable 48dp before it grows.
    minHeight: 48,
  },
  input: {
    ...Typography.body,
    flex: 1,
    maxHeight: 120,
    paddingVertical: Spacing.two,
    // Android gives a TextInput its own padding and a minimum height that
    // fight the row's alignment, so both are stated here.
    paddingHorizontal: 0,
    textAlignVertical: 'center',
  },
  send: { alignSelf: 'flex-end', paddingBottom: 2 },
});
