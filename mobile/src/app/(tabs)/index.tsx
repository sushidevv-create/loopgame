// Home: a feed of your activities, newest first, Strava-style cards.
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ActivityCard } from '../../components/ActivityCard';
import { Body, Button, Display, Muted } from '../../components/ui';
import { getFeed, type FeedItem } from '../../lib/api';
import { useUserId } from '../../lib/auth';
import { C, F } from '../../lib/theme';
import { UserPlusIcon } from '../../components/Icons';
import { loadTrails, previewTrail } from '../../lib/trails';
import type { LatLng } from '../../lib/types';
import { useTabBarSpace } from '../../components/TabBar';

export default function HomeScreen() {
  const barSpace = useTabBarSpace();
  const me = useUserId();
  const [rides, setRides] = useState<FeedItem[] | null>(null);
  const [trails, setTrails] = useState<Record<string, LatLng[]>>({});
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    if (!me) return;
    setLoading(true);
    try {
      const r = await getFeed();
      setRides(r);
      // Your own rides use the full trail kept on this phone; others' use the trimmed preview.
      setTrails(await loadTrails(r.filter((x) => x.user_id === me).map((x) => x.id)));
    } catch {
      setRides((r) => r ?? []);
    } finally {
      setLoading(false);
    }
  }, [me]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView
        contentContainerStyle={[st.list, { paddingBottom: barSpace + 16 }]}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor={C.textSoft} />}
      >
        <View style={st.head}>
          <Display style={{ fontSize: 28, letterSpacing: -0.5 }}>Home</Display>
          <Pressable accessibilityRole="button" accessibilityLabel="Find riders" onPress={() => router.push('/search')} style={st.find}>
            <UserPlusIcon color={C.text} />
          </Pressable>
        </View>
        {rides?.length === 0 ? (
          <View style={st.empty}>
            <Display style={{ fontSize: 20 }}>Record your first ride</Display>
            <Body style={{ color: C.textSoft }}>
              Every hexagon you pass through becomes yours today. Close a loop to take everything inside.
            </Body>
            <Button label="Record" variant="record" onPress={() => router.push('/record')} />
          </View>
        ) : null}
        {rides && rides.every((r) => r.user_id === me) ? (
          <Pressable accessibilityRole="button" onPress={() => router.push('/search')} style={st.empty}>
            <Text style={{ fontFamily: F.bodySemi, fontSize: 17, color: C.text }}>Follow your riding friends</Text>
            <Body style={{ color: C.textSoft }}>Their rides show up here, and you race them on the Following board.</Body>
          </Pressable>
        ) : null}
        {rides?.map((r) => (
          <ActivityCard
            key={r.id}
            ride={r}
            rider={{ name: r.user_id === me ? 'You' : r.username, color: r.color }}
            trail={trails[r.id] ?? previewTrail(r.preview)}
            stolen={r.stolen}
            onPress={() => router.push({ pathname: '/activity/[id]', params: { id: r.id } })}
            onPressRider={() => router.push({ pathname: '/rider/[id]', params: { id: r.user_id } })}
          />
        ))}
        {rides?.length ? (
          <Muted style={{ textAlign: 'center' }}>You and riders you follow, last 30 days. Shared maps leave out the first and last 200 m.</Muted>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const st = StyleSheet.create({
  list: { padding: 16, gap: 14, maxWidth: 640, width: '100%', alignSelf: 'center' },
  head: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  find: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: C.panel, borderWidth: 1, borderColor: C.border },
  empty: { backgroundColor: C.panel, borderRadius: 12, borderWidth: 1, borderColor: C.border, padding: 18, gap: 12 },
});
