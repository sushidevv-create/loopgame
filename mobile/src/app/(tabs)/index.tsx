// Home: a feed of your activities, newest first, Strava-style cards.
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ActivityCard } from '../../components/ActivityCard';
import { Body, Button, Display, Muted } from '../../components/ui';
import { getFeed, type FeedItem } from '../../lib/api';
import { useUserId } from '../../lib/auth';
import { C } from '../../lib/theme';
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
      // Your own rides use the full trail kept on this phone; club-mates' use the trimmed preview.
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
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor={C.accent} />}
      >
        <Display style={{ fontSize: 28, letterSpacing: -0.5 }}>Home</Display>
        {rides?.length === 0 ? (
          <View style={st.empty}>
            <Display style={{ fontSize: 20 }}>Record your first ride</Display>
            <Body style={{ color: C.textSoft }}>
              Every hexagon you pass through becomes yours today. Close a loop to take everything inside.
            </Body>
            <Button label="Record" variant="record" onPress={() => router.push('/record')} />
          </View>
        ) : null}
        {rides?.map((r) => (
          <ActivityCard
            key={r.id}
            ride={r}
            rider={{ name: r.user_id === me ? 'You' : r.username, color: r.color }}
            trail={trails[r.id] ?? previewTrail(r.preview)}
            stolen={r.stolen}
            onPress={() => router.push({ pathname: '/activity/[id]', params: { id: r.id } })}
          />
        ))}
        {rides?.length ? (
          <Muted style={{ textAlign: 'center' }}>You and your club-mates, last 30 days. Shared maps leave out the first and last 200 m.</Muted>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const st = StyleSheet.create({
  list: { padding: 16, gap: 14, maxWidth: 640, width: '100%', alignSelf: 'center' },
  empty: { backgroundColor: C.panel, borderRadius: 12, borderWidth: 1, borderColor: C.border, padding: 18, gap: 12 },
});
