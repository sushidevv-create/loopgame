// Leaderboard: riders you follow, riders near you, or everyone; today or this month.
import { StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { LeaderboardView } from '../../components/LeaderboardView';
import { Display } from '../../components/ui';
import { C } from '../../lib/theme';

export default function LeaderboardScreen() {
  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: C.bg }}>
      <View style={st.head}>
        <Display style={{ fontSize: 28, letterSpacing: -0.5 }}>Leaderboard</Display>
      </View>
      <LeaderboardView />
    </SafeAreaView>
  );
}

const st = StyleSheet.create({
  head: { paddingHorizontal: 16, paddingTop: 16, maxWidth: 640, width: '100%', alignSelf: 'center' },
});
