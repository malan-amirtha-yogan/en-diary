import { DarkTheme, DefaultTheme, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';

import AppTabs from '@/components/app-tabs';
import { getDatabase } from '@/db/database';
import { useColorTheme } from '@/hooks/use-theme';
import { reportLoadFailure } from '@/lib/load';
import { resume } from '@/services/processing/queue';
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
      } catch (error) {
        // try/finally without a catch still rejects, and this is the first
        // thing that runs - so a database that will not open surfaced as an
        // anonymous "Uncaught (in promise)" before any screen existed to
        // explain it. The screens handle their own failures and say so; this
        // only has to stop the rejection escaping and let them mount.
        reportLoadFailure('startup', error);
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
      if (state === 'active') {
        void resume().catch((error: unknown) => reportLoadFailure('foreground', error));
      }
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
