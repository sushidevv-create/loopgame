// Clubs: leaderboards and your clubs, switched with a segmented control.
import { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ClubsPanel } from '../../components/ClubsPanel';
import { LeaderboardView } from '../../components/LeaderboardView';
import { Display } from '../../components/ui';
import { C, F } from '../../lib/theme';

type Tab = 'leaderboard' | 'clubs';

export default function ClubsScreen() {
  const [tab, setTab] = useState<Tab>('leaderboard');
  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: C.bg }}>
      <View style={st.head}>
        <Display style={{ fontSize: 28, letterSpacing: -0.5 }}>Clubs</Display>
        <View style={st.tabs} accessibilityRole="tablist">
          {(
            [
              ['leaderboard', 'Leaderboard'],
              ['clubs', 'My clubs'],
            ] as [Tab, string][]
          ).map(([id, label]) => {
            const on = tab === id;
            return (
              <Pressable key={id} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => setTab(id)} style={[st.tab, on && st.tabOn]}>
                <Text style={[st.tabText, on && st.tabTextOn]}>{label}</Text>
              </Pressable>
            );
          })}
        </View>
      </View>
      <View style={{ flex: 1 }}>{tab === 'leaderboard' ? <LeaderboardView /> : <ClubsPanel />}</View>
    </SafeAreaView>
  );
}

const st = StyleSheet.create({
  head: { paddingHorizontal: 16, paddingTop: 16, gap: 12, maxWidth: 640, width: '100%', alignSelf: 'center' },
  tabs: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: C.border },
  tab: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderBottomWidth: 2, borderBottomColor: 'transparent', marginBottom: -1 },
  tabOn: { borderBottomColor: C.accent },
  tabText: { fontFamily: F.bodySemi, fontSize: 15, color: C.muted },
  tabTextOn: { color: C.text },
});
