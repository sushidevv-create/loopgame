import { Tabs } from 'expo-router';
import { MapIcon, TrophyIcon, UserIcon } from '../../components/Icons';
import { C, F } from '../../lib/theme';

export default function TabsLayout() {
  return (
    <Tabs
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: C.accent,
        tabBarInactiveTintColor: C.muted,
        tabBarStyle: { backgroundColor: C.bg, borderTopColor: C.divider, height: 80, paddingTop: 8 },
        tabBarLabelStyle: { fontFamily: F.bodySemi, fontSize: 12 },
        sceneStyle: { backgroundColor: C.bg },
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Map', tabBarIcon: ({ color }) => <MapIcon color={color} /> }} />
      <Tabs.Screen
        name="leaderboard"
        options={{ title: 'Leaders', tabBarIcon: ({ color }) => <TrophyIcon color={color} /> }}
      />
      <Tabs.Screen name="profile" options={{ title: 'Profile', tabBarIcon: ({ color }) => <UserIcon color={color} /> }} />
    </Tabs>
  );
}
