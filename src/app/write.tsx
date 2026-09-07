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

import { DatePickerSheet } from '@/components/diary/date-picker-sheet';
import { LoadingDots } from '@/components/diary/loading-dots';
import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing, Typography } from '@/constants/theme';
import {
  createEntry,
  getEntryById,
  listEntryDates,
  updateEntryDate,
  updateEntryText,
} from '@/db/repositories/entries';
import { enqueue } from '@/services/processing/queue';
import { useProcessingTick } from '@/hooks/use-processing';
import { useProcessingWord } from '@/hooks/use-processing-words';
import { reportLoadFailure } from '@/lib/load';
import { useTheme } from '@/hooks/use-theme';
import {
  clampToToday,
  countWords,
  formatShortDate,
  isFutureDate,
  toLocalDate,
} from '@/lib/date';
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
  // A date param comes from long-pressing a day in the calendar. Clamped
  // because it arrives as a string in a URL: the calendar refuses future days
  // already, and this is the screen that owns the entry's date, so it does not
  // take that on trust from whoever navigated here.
  const [entryDate, setEntryDate] = useState(() => clampToToday(params.date ?? toLocalDate()));
  const [saveState, setSaveState] = useState<SaveState>('clean');
  const [processing, setProcessing] = useState<ProcessingStatus>('idle');
  const [ready, setReady] = useState(false);
  const [pickingDate, setPickingDate] = useState(false);
  const [writtenDates, setWrittenDates] = useState<ReadonlySet<string>>(new Set());

  // Refs, not state: the autosave timer and the unmount flush read these
  // after the component has stopped re-rendering.
  const entryId = useRef<number | null>(null);
  const latestText = useRef('');
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /**
   * The date `save` will use, mirroring `latestText`. It has to be a ref: the
   * autosave timer closes over whichever `save` existed when the keystroke
   * landed, so a date changed while that timer was pending would have created
   * the entry on the old day.
   */
  const latestDate = useRef(entryDate);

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
          latestDate.current = existing.entryDate;
          setText(existing.rawText);
          setEntryDate(existing.entryDate);
        }
      }
      // Which days already carry writing, so the picker can dot them and the
      // user can see they are about to add a second entry to a busy day.
      const dates = await listEntryDates();
      if (active) {
        setWrittenDates(new Set(dates));
        setReady(true);
      }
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
      const created = await createEntry({ entryDate: latestDate.current, rawText: value });
      entryId.current = created.id;
    } else {
      await updateEntryText(entryId.current, value);
    }
    setSaveState(latestText.current === value ? 'saved' : 'pending');
  }, []);

  /**
   * Persisted the moment it is chosen when the entry already exists, rather
   * than waiting for the next keystroke: changing the date and leaving is a
   * complete action on its own, and an autosave that never comes would drop
   * it silently.
   */
  const onChooseDate = (next: string) => {
    setPickingDate(false);
    // The sheet will not offer a future day, so this is the last line rather
    // than the first: it keeps the rule true no matter who calls it.
    if (isFutureDate(next) || next === latestDate.current) return;

    latestDate.current = next;
    setEntryDate(next);

    if (entryId.current === null) return;
    setSaveState('saving');
    void updateEntryDate(entryId.current, next)
      .then(() => setSaveState('saved'))
      .catch((error: unknown) => {
        setSaveState('pending');
        reportLoadFailure('write', error);
      });
  };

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
          {/* The date is the one field on this screen that is not the text,
              and it used to be a label. Writing up last night meant taking
              today's date or backing out to the calendar. */}
          <Pressable
            onPress={() => setPickingDate(true)}
            accessibilityRole="button"
            accessibilityLabel={`Change the date, currently ${formatShortDate(entryDate)}`}
            style={({ pressed }) => [
              styles.dateButton,
              {
                borderColor: theme.border,
                backgroundColor: pressed ? theme.backgroundSelected : theme.backgroundElement,
              },
            ]}>
            <MaterialCommunityIcons
              name="calendar-blank-outline"
              size={15}
              color={theme.textSecondary}
            />
            <ThemedText type="small" themeColor="textSecondary">
              {formatShortDate(entryDate)}
            </ThemedText>
            <MaterialCommunityIcons name="chevron-down" size={15} color={theme.textMuted} />
          </Pressable>

          <Pressable onPress={() => router.back()} hitSlop={12} accessibilityLabel="Done">
            <MaterialCommunityIcons name="check" size={22} color={theme.accent} />
          </Pressable>
        </View>

        <DatePickerSheet
          visible={pickingDate}
          value={entryDate}
          markedDates={writtenDates}
          onCancel={() => setPickingDate(false)}
          onChoose={onChooseDate}
        />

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
  dateButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: Spacing.two,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: Radius.large,
    paddingHorizontal: Spacing.three,
    // 34dp tall: reachable without crowding the editor's header.
    paddingVertical: Spacing.two,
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
