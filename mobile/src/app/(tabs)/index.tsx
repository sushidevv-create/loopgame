// Home: round countdown, your week as a dot chart, then your walks and those of people you follow.
import { Avatar } from '../../components/Avatar';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ActivityCard } from '../../components/ActivityCard';
import { Body, Button, Display, Muted } from '../../components/ui';
import { getFeed, type FeedItem } from '../../lib/api';
import { useAuth, useUserId } from '../../lib/auth';
import { C, F } from '../../lib/theme';
import { UserPlusIcon } from '../../components/Icons';
import { WeekChart } from '../../components/WeekChart';
import { useRoundCountdown } from '../../hooks/useCountdown';
import { loadTrails, previewTrail } from '../../lib/trails';
import type { LatLng } from '../../lib/types';
import { useTabBarSpace } from '../../components/TabBar';

export default function HomeScreen() {
  const barSpace = useTabBarSpace();
  const me = useUserId();
  const { profile } = useAuth();
  const countdown = useRoundCountdown();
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
          <View style={{ flex: 1 }}>
            <Display style={{ fontSize: 30, letterSpacing: -0.6 }}>Home</Display>
            <Muted style={{ fontSize: 14 }}>Round ends in {countdown}</Muted>
          </View>
          <Pressable accessibilityRole="button" accessibilityLabel="Find people" onPress={() => router.push('/search')} style={st.find}>
            <UserPlusIcon color={C.text} />
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Your profile" onPress={() => router.navigate('/profile')} style={st.me}>
            <Avatar id={profile?.id} name={profile?.username ?? '?'} color={profile?.color ?? C.accent} size={44} />
          </Pressable>
        </View>
        <WeekChart rides={(rides ?? []).filter((r) => r.user_id === me)} />
        {rides?.length ? <Text style={st.section}>Latest walks</Text> : null}
        {rides?.length === 0 ? (
          <View style={st.empty}>
            <Display style={{ fontSize: 20 }}>Record your first walk</Display>
            <Body style={{ color: C.textSoft }}>
              Every hexagon you pass through becomes yours today. Close a loop to take everything inside.
            </Body>
            <Button label="Record" variant="record" onPress={() => router.push('/record')} />
          </View>
        ) : null}
        {rides && rides.every((r) => r.user_id === me) ? (
          <Pressable accessibilityRole="button" onPress={() => router.push('/search')} style={st.empty}>
            <Text style={{ ...F.bodySemi, fontSize: 17, color: C.text }}>Follow your friends</Text>
            <Body style={{ color: C.textSoft }}>Their walks show up here, and you race them on the Following board.</Body>
          </Pressable>
        ) : null}
        {rides?.map((r) => (
          <ActivityCard
            key={r.id}
            ride={r}
            rider={{ id: r.user_id, name: r.user_id === me ? 'You' : r.username, color: r.color }}
            trail={trails[r.id] ?? previewTrail(r.preview)}
            stolen={r.stolen}
            onPress={() => router.push({ pathname: '/activity/[id]', params: { id: r.id } })}
            onPressRider={() => router.push({ pathname: '/rider/[id]', params: { id: r.user_id } })}
          />
        ))}
        {rides?.length ? (
          <Muted style={{ textAlign: 'center' }}>You and people you follow, last 30 days. Shared maps leave out the first and last 200 m.</Muted>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

const st = StyleSheet.create({
  list: { padding: 16, gap: 14, maxWidth: 640, width: '100%', alignSelf: 'center' },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingTop: 8 },
  find: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: C.panel, borderWidth: 1, borderColor: C.border },
  me: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  meText: { ...F.display, fontSize: 18, color: C.accentInk },
  section: { ...F.bodyBold, fontSize: 20, color: C.text, letterSpacing: -0.3, marginTop: 8 },
  empty: { backgroundColor: C.panel, borderRadius: 24, borderWidth: 1, borderColor: C.border, padding: 18, gap: 12 },
});
