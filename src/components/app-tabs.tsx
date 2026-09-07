import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Tabs } from 'expo-router/js-tabs';
import { StyleSheet, View } from 'react-native';

import { Colors, Typography } from '@/constants/theme';
import { useColorTheme } from '@/hooks/use-theme';

/** Reachable by pushing, not by a tab. Flat routing makes them siblings in
 *  this navigator, so each is hidden and hides the bar while open. */
const PUSHED_ROUTES = [
  'calendar',
  'insights',
  // Reached from the money tiles inside Insights, never from the bar. Left out
  // of this list they become tabs of their own, because a file under src/app
  // is a screen in this navigator whether or not anyone meant it to be.
  'spend-summary',
  'spend-category',
  'review',
  'day/[id]',
  'trash',
  'escalations',
  'recover',
] as const;

export default function AppTabs() {
  const colors = Colors[useColorTheme()];

  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.accent,
        tabBarInactiveTintColor: colors.textMuted,
        tabBarLabelStyle: Typography.tabLabel,
        tabBarStyle: {
          backgroundColor: colors.background,
          borderTopColor: colors.border,
          height: 68,
          paddingTop: 6,
          paddingBottom: 8,
        },
      }}>
      <Tabs.Screen
        name="index"
        options={{
          title: 'Home',
          tabBarIcon: ({ color }) => (
            <MaterialCommunityIcons name="home-variant-outline" color={color} size={22} />
          ),
        }}
      />
      <Tabs.Screen
        name="timeline"
        options={{
          title: 'Timeline',
          tabBarIcon: ({ color }) => (
            <MaterialCommunityIcons name="calendar-text-outline" color={color} size={22} />
          ),
        }}
      />

      {/* The raised ＋. Entering the editor hides the bar. */}
      <Tabs.Screen
        name="write"
        options={{
          title: '',
          tabBarStyle: { display: 'none' },
          tabBarIcon: () => (
            <View style={[styles.plus, { backgroundColor: colors.accent }]}>
              <MaterialCommunityIcons name="plus" color={colors.accentText} size={26} />
            </View>
          ),
        }}
      />

      <Tabs.Screen
        name="search"
        options={{
          title: 'Search',
          tabBarIcon: ({ color }) => (
            <MaterialCommunityIcons name="magnify" color={color} size={22} />
          ),
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: 'Settings',
          tabBarIcon: ({ color }) => (
            <MaterialCommunityIcons name="cog-outline" color={color} size={22} />
          ),
        }}
      />

      {PUSHED_ROUTES.map((name) => (
        <Tabs.Screen
          key={name}
          name={name}
          options={{ href: null, tabBarStyle: { display: 'none' } }}
        />
      ))}
    </Tabs>
  );
}

const styles = StyleSheet.create({
  plus: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
});
