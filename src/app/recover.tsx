import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { ThemedText } from '@/components/themed-text';
import { Radius, Spacing, Typography } from '@/constants/theme';
import { useTheme } from '@/hooks/use-theme';
import {
  inspectDatabase,
  shareDatabaseFile,
  shareRawEntries,
  type DatabaseReport,
} from '@/services/recovery';

/**
 * What is actually in the database, read without migrating it.
 *
 * Every other screen goes through `getDatabase()`, so a failed migration
 * empties all of them at once and the app looks like it has lost everything.
 * This screen exists to tell that apart from having actually lost it, and to
 * get the rows out either way.
 */
export default function RecoverScreen() {
  const theme = useTheme();
  const router = useRouter();

  const [report, setReport] = useState<DatabaseReport | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    (async () => {
      const found = await inspectDatabase();
      if (active) setReport(found);
    })();
    return () => {
      active = false;
    };
  }, []);

  const entryCount = report?.counts.entries ?? 0;

  const run = (task: () => Promise<string>) => {
    setBusy(true);
    void (async () => {
      try {
        Alert.alert('Done', await task());
      } catch (error) {
        Alert.alert('Failed', error instanceof Error ? error.message : String(error));
      } finally {
        setBusy(false);
      }
    })();
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.background }]}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={12} accessibilityLabel="Back">
          <MaterialCommunityIcons name="arrow-left" size={22} color={theme.text} />
        </Pressable>
        <View style={styles.headerText}>
          <ThemedText style={styles.heading}>Database</ThemedText>
          <ThemedText style={styles.subheading} themeColor="textMuted">
            Read directly, without migrating. Nothing here changes anything.
          </ThemedText>
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.content}>
        {report === null ? (
          <ThemedText type="small" themeColor="textMuted">
            Reading…
          </ThemedText>
        ) : (
          <>
            <View style={[styles.verdict, { backgroundColor: theme.backgroundElement }]}>
              <ThemedText style={styles.verdictValue}>{entryCount}</ThemedText>
              <ThemedText type="small" themeColor="textSecondary">
                {entryCount > 0
                  ? 'entries are in the database. Nothing has been lost - the app could not read them.'
                  : 'entries in the database.'}
              </ThemedText>
            </View>

            <Row label="Opened" value={report.opened ? 'yes' : 'no'} />
            <Row label="Schema version" value={String(report.userVersion ?? 'unreadable')} />
            <Row label="Tables" value={report.tables.join(', ') || 'none'} />
            {Object.entries(report.counts).map(([table, count]) => (
              <Row key={table} label={table} value={String(count)} />
            ))}
            {report.error ? <Row label="Error" value={report.error} /> : null}

            {report.sample.length > 0 ? (
              <>
                <ThemedText style={styles.sectionLabel} themeColor="textMuted">
                  Newest rows
                </ThemedText>
                {report.sample.map((row) => (
                  <View
                    key={row.id}
                    style={[styles.card, { backgroundColor: theme.backgroundElement }]}>
                    <ThemedText style={styles.cardMeta} themeColor="textMuted">
                      #{row.id} · {row.entry_date}
                    </ThemedText>
                    <ThemedText type="small" numberOfLines={3}>
                      {row.raw_text}
                    </ThemedText>
                  </View>
                ))}
              </>
            ) : null}

            <ThemedText style={styles.sectionLabel} themeColor="textMuted">
              Get it out
            </ThemedText>
            <Action
              label="Share the database file"
              hint="The whole .db, openable in any SQLite viewer. The surest copy."
              disabled={busy}
              onPress={() =>
                run(async () => {
                  const { shared, bytes, unflushedBytes } = await shareDatabaseFile();
                  const where = shared
                    ? `Shared ${bytes} bytes.`
                    : `Written to the app cache (${bytes} bytes).`;
                  // Said out loud rather than assumed. A copy taken while the
                  // write-ahead log still holds data is behind by that much,
                  // and a backup you believe is complete is worse than one you
                  // know is not.
                  return unflushedBytes > 0
                    ? `${where}\n\n${unflushedBytes} bytes could not be folded in from the write-ahead log, so this copy may be missing the newest entries. Close the app and try again.`
                    : where;
                })
              }
            />
            <Action
              label="Share entries as JSON"
              hint="Read straight from the table, ignoring status and schema version."
              disabled={busy}
              onPress={() =>
                run(async () => {
                  const { shared, count } = await shareRawEntries();
                  return shared ? `Shared ${count} entries.` : `${count} entries written to the app cache.`;
                })
              }
            />

            {report.files.length > 0 ? (
              <>
                <ThemedText style={styles.sectionLabel} themeColor="textMuted">
                  Files in app storage
                </ThemedText>
                {report.files.map((file) => (
                  <ThemedText key={file} type="small" themeColor="textMuted" style={styles.file}>
                    {file}
                  </ThemedText>
                ))}
              </>
            ) : null}
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  const theme = useTheme();
  return (
    <View style={[styles.row, { backgroundColor: theme.backgroundElement }]}>
      <ThemedText type="small" themeColor="textMuted">
        {label}
      </ThemedText>
      <ThemedText type="small" style={styles.rowValue}>
        {value}
      </ThemedText>
    </View>
  );
}

function Action({
  label,
  hint,
  onPress,
  disabled,
}: {
  label: string;
  hint: string;
  onPress: () => void;
  disabled: boolean;
}) {
  const theme = useTheme();
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.card,
        {
          backgroundColor: pressed ? theme.backgroundSelected : theme.backgroundElement,
          opacity: disabled ? 0.6 : 1,
        },
      ]}>
      <ThemedText type="smallBold">{label}</ThemedText>
      <ThemedText type="small" themeColor="textMuted">
        {hint}
      </ThemedText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  header: {
    flexDirection: 'row',
    gap: Spacing.three,
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.three,
  },
  headerText: { flex: 1, gap: 2 },
  heading: Typography.title,
  subheading: Typography.caption,
  content: { paddingHorizontal: Spacing.four, paddingBottom: Spacing.six, gap: Spacing.two },
  verdict: { gap: Spacing.one, padding: Spacing.three, borderRadius: Radius.medium },
  verdictValue: Typography.display,
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: Spacing.three,
    paddingVertical: Spacing.two,
    paddingHorizontal: Spacing.three,
    borderRadius: Radius.small,
  },
  rowValue: { flex: 1, textAlign: 'right' },
  sectionLabel: {
    ...Typography.caption,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
    paddingHorizontal: Spacing.two,
    paddingTop: Spacing.three,
  },
  card: {
    gap: 2,
    paddingVertical: Spacing.three,
    paddingHorizontal: Spacing.three,
    borderRadius: Radius.medium,
  },
  cardMeta: Typography.caption,
  file: { paddingHorizontal: Spacing.two },
});
