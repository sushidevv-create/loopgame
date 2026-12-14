import { router, Tabs } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';
import { HomeIcon, MapIcon, UserIcon, UsersIcon } from '../../components/Icons';
import { C, F } from '../../lib/theme';

/** The Record tab: a big lime button in the middle of the bar that opens the record screen. */
function RecordButton() {
  return (
    <View style={st.recordWrap}>
      <Pressable accessibilityRole="button" accessibilityLabel="Record" onPress={() => router.push('/record')} style={st.record}>
        <View style={st.recordDot} />
      </Pressable>
    </View>
  );
}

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
      <Tabs.Screen name="index" options={{ title: 'Home', tabBarIcon: ({ color }) => <HomeIcon color={color} /> }} />
      <Tabs.Screen name="map" options={{ title: 'Map', tabBarIcon: ({ color }) => <MapIcon color={color} /> }} />
      <Tabs.Screen name="start" options={{ title: 'Record', tabBarButton: () => <RecordButton /> }} />
      <Tabs.Screen name="clubs" options={{ title: 'Clubs', tabBarIcon: ({ color }) => <UsersIcon color={color} /> }} />
      <Tabs.Screen name="profile" options={{ title: 'You', tabBarIcon: ({ color }) => <UserIcon color={color} /> }} />
    </Tabs>
  );
}

const st = StyleSheet.create({
  recordWrap: { flex: 1, alignItems: 'center', justifyContent: 'flex-start' },
  record: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: C.accent,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: -4,
  },
  recordDot: { width: 20, height: 20, borderRadius: 10, backgroundColor: C.accentInk },
});
