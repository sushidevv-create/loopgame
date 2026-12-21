// Home: today's standing first (hexes held, your place among the people you follow, time left),
// then your walks and those of people you follow. Your week chart lives in You → Stats.
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ActivityCard } from '../../components/ActivityCard';
import { Avatar } from '../../components/Avatar';
import { ChevronIcon, ClockIcon, UserPlusIcon } from '../../components/Icons';
import { useTabBarSpace } from '../../components/TabBar';
import { Body, Button, Muted } from '../../components/ui';
import { getFeed, getFollowingToday, getMyToday, type FeedItem } from '../../lib/api';
import { useAuth, useUserId } from '../../lib/auth';
import { msToRoundEnd } from '../../lib/geo';
import { useSport } from '../../lib/sport';
import { followingStanding, shortLeft, type Standing } from '../../lib/standing';
import { C, F, routeColor, TYPE } from '../../lib/theme';
import { loadTrails, previewTrail } from '../../lib/trails';
import type { LatLng } from '../../lib/types';

export default function HomeScreen() {
  const barSpace = useTabBarSpace();
  const me = useUserId();
  const { profile } = useAuth();
  const { sport } = useSport();
  const [rides, setRides] = useState<FeedItem[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [trails, setTrails] = useState<Record<string, LatLng[]>>({});
  const [held, setHeld] = useState<number | null>(null);
  const [standing, setStanding] = useState<Standing | null>(null);
  const [loading, setLoading] = useState(false);
  const left = useMinutesLeft();

  const load = useCallback(async () => {
    if (!me) return;
    setLoading(true);
    // Today's total and the Following board load beside the feed; either can fail on its own.
    getMyToday(sport)
      .then((t) => setHeld(t.hexes))
      .catch(() => {});
    getFollowingToday(sport)
      .then((rows) => setStanding(followingStanding(rows, me)))
      .catch(() => setStanding(null));
    try {
      const r = await getFeed();
      setRides(r);
      setFailed(false);
      // Your own walks use the full trail kept on this phone; others' use the trimmed preview.
      setTrails(await loadTrails(r.filter((x) => x.user_id === me).map((x) => x.id)));
    } catch {
      setFailed(true);
    } finally {
      setLoading(false);
    }
  }, [me, sport]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const color = profile?.color ?? C.accent;
  const onlyMine = !!rides?.length && rides.every((r) => r.user_id === me);

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView
        contentContainerStyle={[st.list, { paddingBottom: barSpace + 16 }]}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor={C.textSoft} />}
      >
        <View style={st.head}>
          <Text style={[TYPE.title, { flex: 1, color: C.text }]} accessibilityRole="header">
            Home
          </Text>
          <Pressable accessibilityRole="button" accessibilityLabel="Find people" onPress={() => router.push('/search')} style={st.find}>
            <UserPlusIcon color={C.text} />
          </Pressable>
          <Pressable accessibilityRole="button" accessibilityLabel="Your profile" onPress={() => router.navigate('/profile')} style={st.me}>
            <Avatar id={profile?.id} name={profile?.username ?? '?'} color={color} size={44} />
          </Pressable>
        </View>

        <View style={st.today}>
          <View style={st.todayTop}>
            <Text style={st.todayLabel}>Today</Text>
            <View style={st.left} accessible accessibilityLabel={`Round ${left}`}>
              <ClockIcon size={16} color={C.muted} />
              <Text style={st.leftText}>{left}</Text>
            </View>
          </View>
          <View style={st.heldRow}>
            <Text style={[TYPE.result, { color: routeColor(color) }]}>{held ?? '—'}</Text>
            <Text style={st.heldUnit}>hexes held</Text>
          </View>
          {standing ? (
            <Pressable accessibilityRole="link" accessibilityLabel={`${standing.line}. Open Ranks`} onPress={() => router.navigate('/leaderboard')} style={st.rankLink}>
              <Text style={st.rankText} numberOfLines={2}>
                {standing.line}
              </Text>
              <ChevronIcon size={18} color={C.muted} />
            </Pressable>
          ) : (
            <Muted style={{ minHeight: 24 }}>{held ? 'Yours until midnight UTC.' : 'Walk to take your first hexes today.'}</Muted>
          )}
        </View>

        {rides === null && !failed ? <Muted style={{ textAlign: 'center', paddingVertical: 24 }}>Loading walks…</Muted> : null}
        {failed && !rides ? (
          <View style={st.empty}>
            <Body style={{ ...F.bodySemi }}>Couldn’t load walks</Body>
            <Muted style={{ color: C.textSoft }}>Check your connection.</Muted>
            <Button label="Try again" variant="secondary" onPress={load} />
          </View>
        ) : null}
        {rides?.length ? <Text style={[TYPE.section, { color: C.text, marginTop: 8 }]}>Latest walks</Text> : null}
        {rides?.length === 0 ? (
          <View style={st.empty}>
            <Text style={[TYPE.section, { color: C.text }]}>Record your first walk</Text>
            <Body style={{ color: C.textSoft }}>Walk through a hexagon to take it. Close a loop to take what’s inside.</Body>
            <Button label="Record" variant="record" onPress={() => router.push('/record')} />
          </View>
        ) : null}
        {rides?.map((r, i) => (
          <View key={r.id} style={{ gap: 14 }}>
            <ActivityCard
              ride={r}
              rider={{ id: r.user_id, name: r.user_id === me ? 'You' : r.username, color: r.color }}
              trail={trails[r.id] ?? previewTrail(r.preview)}
              own={!!trails[r.id]}
              stolen={r.stolen}
              onPress={() => router.push({ pathname: '/activity/[id]', params: { id: r.id } })}
              onPressRider={() => router.push({ pathname: '/rider/[id]', params: { id: r.user_id } })}
            />
            {onlyMine && i === 0 ? (
              <Pressable accessibilityRole="button" onPress={() => router.push('/search')} style={st.empty}>
                <Text style={{ ...F.bodySemi, fontSize: 17, color: C.text }}>Find people</Text>
                <Body style={{ color: C.textSoft }}>Follow friends to see their walks here and race them on the Following board.</Body>
              </Pressable>
            ) : null}
          </View>
        ))}
        {rides?.length ? <Muted style={{ textAlign: 'center' }}>You and people you follow, last 30 days. Shared maps leave out the start and end of each walk.</Muted> : null}
      </ScrollView>
    </SafeAreaView>
  );
}

/** Time left in today's round, updated every 30 seconds. */
function useMinutesLeft() {
  const [left, setLeft] = useState(() => shortLeft(msToRoundEnd()));
  useEffect(() => {
    const id = setInterval(() => setLeft(shortLeft(msToRoundEnd())), 30_000);
    return () => clearInterval(id);
  }, []);
  return left;
}

const st = StyleSheet.create({
  list: { padding: 16, gap: 14, maxWidth: 640, width: '100%', alignSelf: 'center' },
  head: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingTop: 8 },
  find: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: C.panel, borderWidth: 1, borderColor: C.border },
  me: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  today: { backgroundColor: C.panel, borderRadius: 20, borderWidth: 1, borderColor: C.border, paddingHorizontal: 16, paddingTop: 14, paddingBottom: 6, minHeight: 144 },
  todayTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  todayLabel: { ...F.bodySemi, fontSize: 17, lineHeight: 22, color: C.text },
  left: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  leftText: { ...TYPE.support, color: C.textSoft, fontVariant: ['tabular-nums'] },
  heldRow: { flexDirection: 'row', alignItems: 'baseline', gap: 8, marginTop: 4 },
  heldUnit: { ...F.bodySemi, fontSize: 20, color: C.text },
  rankLink: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 44 },
  rankText: { flex: 1, ...TYPE.support, ...F.bodyMedium, color: C.text },
  empty: { backgroundColor: C.panel, borderRadius: 20, borderWidth: 1, borderColor: C.border, padding: 18, gap: 12 },
});
