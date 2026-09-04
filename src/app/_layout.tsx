import { DarkTheme, DefaultTheme, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

import AppTabs from '@/components/app-tabs';
import { getDatabase } from '@/db/database';
import { useColorTheme } from '@/hooks/use-theme';
import { resume } from '@/services/processing/queue';
import { resumeReminder } from '@/services/reminders';
import { loadThemeMode } from '@/store/theme';

SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  const colorScheme = useColorTheme();
  const [ready, setReady] = useState(false);

  // Migrations run before the first screen mounts, so no screen ever has to
  // handle "the schema might not exist yet".
  useEffect(() => {
    (async () => {
      try {
        await getDatabase();
        await loadThemeMode();
        await resume();
        // A daily trigger survives a restart but not a reinstall, and the
        // phone is the only place this schedule lives.
        await resumeReminder();
      } finally {
        setReady(true);
        await SplashScreen.hideAsync();
      }
    })();
  }, []);

  // There are no background tasks, so anything left mid-flight when the app
  // was killed is picked back up here.
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) => {
      if (state === 'active') void resume();
    });
    return () => subscription.remove();
  }, []);

  if (!ready) return null;

  return (
    <ThemeProvider value={colorScheme === 'dark' ? DarkTheme : DefaultTheme}>
      <AppTabs />
    </ThemeProvider>
  );
}
