import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { LoadingDots } from '@/components/diary/loading-dots';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing, Typography } from '@/constants/theme';
import { createEntry, getEntryById, updateEntryText } from '@/db/repositories/entries';
import { enqueue } from '@/services/processing/queue';
import { useProcessingTick } from '@/hooks/use-processing';
import { useProcessingWord } from '@/hooks/use-processing-words';
import { reportLoadFailure } from '@/lib/load';
import { useTheme } from '@/hooks/use-theme';
import { countWords, formatShortDate, toLocalDate } from '@/lib/date';
import type { ProcessingStatus } from '@/constants/categories';

const AUTOSAVE_DELAY_MS = 2000;

type SaveState = 'clean' | 'pending' | 'saving' | 'saved';

const SAVE_LABEL: Record<SaveState, string> = {
  clean: '',
  pending: 'unsaved',
  saving: 'saving',
  saved: 'saved',
};

export default function WriteScreen() {
  const theme = useTheme();
  const router = useRouter();
  const params = useLocalSearchParams<{ id?: string; date?: string }>();

  const [text, setText] = useState('');
  // A date param comes from long-pressing a day in the calendar.
  const [entryDate, setEntryDate] = useState(params.date ?? toLocalDate());
  const [saveState, setSaveState] = useState<SaveState>('clean');
  const [processing, setProcessing] = useState<ProcessingStatus>('idle');
  const [ready, setReady] = useState(false);

  // Refs, not state: the autosave timer and the unmount flush read these
  // after the component has stopped re-rendering.
  const entryId = useRef<number | null>(null);
  const latestText = useRef('');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  // What the queue is doing to this entry, so the button can say it out loud
  // rather than sitting there as if nothing had been asked of it.
  const tick = useProcessingTick();
  const word = useProcessingWord(processing);
  const busy = processing === 'queued' || processing === 'summarizing';

  useEffect(() => {
    let active = true;

    (async () => {
      if (entryId.current === null) return;
      const entry = await getEntryById(entryId.current);
      if (active && entry) setProcessing(entry.processingStatus);
    })().catch((error: unknown) => reportLoadFailure('write', error));

    return () => {
      active = false;
    };
  }, [tick]);

  useEffect(() => {
    let active = true;

    (async () => {
      const id = params.id ? Number(params.id) : null;
      if (id !== null) {
        const existing = await getEntryById(id);
        if (!active) return;
        if (existing) {
          entryId.current = existing.id;
          latestText.current = existing.rawText;
          setText(existing.rawText);
          setEntryDate(existing.entryDate);
        }
      }
      if (active) setReady(true);
    })().catch((error: unknown) => reportLoadFailure('write', error));

    return () => {
      active = false;
    };
  }, [params.id]);

  const save = useCallback(async () => {
    const value = latestText.current;
    if (value.trim().length === 0) {
      setSaveState('clean');
      return;
    }

    setSaveState('saving');
    if (entryId.current === null) {
      const created = await createEntry({ entryDate, rawText: value });
      entryId.current = created.id;
    } else {
      await updateEntryText(entryId.current, value);
    }
    setSaveState(latestText.current === value ? 'saved' : 'pending');
  }, [entryDate]);

  const onChangeText = useCallback(
    (value: string) => {
      setText(value);
      latestText.current = value;
      setSaveState('pending');

      if (timer.current) clearTimeout(timer.current);
      timer.current = setTimeout(() => {
        void save();
      }, AUTOSAVE_DELAY_MS);
    },
    [save],
  );

  // Held in a ref so the flush below runs on unmount only, rather than every
  // time `save` gets a new identity.
  const saveRef = useRef(save);
  useEffect(() => {
    saveRef.current = save;
  }, [save]);

  // Leaving must not cost the user a paragraph, so flush rather than cancel.
  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
      void saveRef.current();
    },
    [],
  );

  const words = countWords(text);

  /**
   * Saves, queues, and leaves. Nothing here awaits the network - the user is
   * back on Home before the first byte goes out.
   */
  const onSummarize = async () => {
    if (timer.current) clearTimeout(timer.current);
    await save();
    if (entryId.current !== null) {
      await enqueue(entryId.current);
    }
    router.back();
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]}>
      <KeyboardAvoidingView
        style={styles.container}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View style={styles.header}>
          <ThemedText type="small" themeColor="textSecondary">
            {formatShortDate(entryDate)}
          </ThemedText>
          <Pressable onPress={() => router.back()} hitSlop={12} accessibilityLabel="Done">
            <MaterialCommunityIcons name="check" size={22} color={theme.accent} />
          </Pressable>
        </View>

        <TextInput
          style={[styles.input, { color: theme.text }]}
          value={text}
          onChangeText={onChangeText}
          editable={ready}
          multiline
          autoFocus={!params.id}
          textAlignVertical="top"
          placeholder="What happened today?"
          placeholderTextColor={theme.textMuted}
        />

        <View style={[styles.footer, { borderTopColor: theme.border }]}>
          <ThemedText type="small" themeColor="textMuted">
            {words} {words === 1 ? 'word' : 'words'}
            {SAVE_LABEL[saveState] ? ` · ${SAVE_LABEL[saveState]}` : ''}
          </ThemedText>

          <Pressable
            onPress={onSummarize}
            disabled={words === 0 || busy}
            style={({ pressed }) => [
              styles.summarize,
              {
                backgroundColor:
                  words === 0 || busy
                    ? theme.backgroundElement
                    : pressed
                      ? theme.backgroundSelected
                      : theme.accent,
              },
            ]}>
            {busy ? <LoadingDots color={theme.textMuted} /> : null}
            <ThemedText
              type="smallBold"
              themeColor={words === 0 || busy ? 'textMuted' : 'accentText'}>
              {busy ? word : 'Summarize'}
            </ThemedText>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.three,
  },
  input: {
    flex: 1,
    paddingHorizontal: Spacing.four,
    ...Typography.bodyEditor,
  },
  footer: {
    gap: Spacing.three,
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.two,
    paddingBottom: Spacing.three,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  summarize: {
    flexDirection: 'row',
    gap: Spacing.two,
    paddingVertical: Spacing.three,
    paddingHorizontal: Spacing.four,
    borderRadius: Radius.small,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
