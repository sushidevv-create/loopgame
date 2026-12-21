// One walk: the route on the map, then the result (hexes taken) large, what it did (loops, takeovers),
// distance, time and pace, and for your own walk today, where you now stand among the people you follow.
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Animated, Platform, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { activityTitle, rideMs } from '../../components/ActivityCard';
import { Avatar } from '../../components/Avatar';
import { GameMap } from '../../components/GameMap';
import { ChevronIcon, CloseIcon, TrophyIcon } from '../../components/Icons';
import { Body, Button, Muted } from '../../components/ui';
import { getActivity, getFollowingToday, getMyToday, type FeedItem } from '../../lib/api';
import { useUserId } from '../../lib/auth';
import { useReduceMotion } from '../../lib/feedback';
import { formatDuration, km, rideDateLabel } from '../../lib/geo';
import { takeStandingBefore } from '../../lib/rankUp';
import { followingStanding, ordinal } from '../../lib/standing';
import { C, F, routeColor, TYPE } from '../../lib/theme';
import { loadTrail, previewTrail } from '../../lib/trails';
import type { LatLng, MapRegion } from '../../lib/types';

/** A region that fits the whole trail, with room around it. */
function regionFor(trail: LatLng[]): MapRegion {
  let [s, w, n, e] = [90, 180, -90, -180];
  for (const p of trail) {
    s = Math.min(s, p.latitude);
    n = Math.max(n, p.latitude);
    w = Math.min(w, p.longitude);
    e = Math.max(e, p.longitude);
  }
  const lat = (s + n) / 2;
  const span = Math.max(n - s, (e - w) * Math.cos((lat * Math.PI) / 180), 0.004);
  return { latitude: lat, longitude: (w + e) / 2, latitudeDelta: span * 1.6, longitudeDelta: (span * 1.6) / Math.cos((lat * Math.PI) / 180) };
}

/** "1 loop closed · 8 hexes taken from Maya" */
export function resultLine(r: FeedItem) {
  const parts: string[] = [];
  if (r.status === 'active') return 'Still walking. Hexes count as they’re taken.';
  parts.push(`${r.loops_closed} loop${r.loops_closed === 1 ? '' : 's'} closed`);
  const top = r.stolen?.[0];
  if (top) parts.push(`${top.count} hex${top.count === 1 ? '' : 'es'} taken from ${top.username}`);
  return parts.join(' · ');
}

type Rank = { line: string; held: number; up: string | null };

export default function ActivityScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const me = useUserId();
  const { height } = useWindowDimensions();
  const reduceMotion = useReduceMotion();
  const [ride, setRide] = useState<FeedItem | null | undefined>(undefined);
  const [trail, setTrail] = useState<LatLng[] | null>(null);
  const [rank, setRank] = useState<Rank | null>(null);
  const [upFade] = useState(() => new Animated.Value(1));
  const [showUp, setShowUp] = useState(false);

  useEffect(() => {
    if (!me || !id) return;
    let alive = true;
    (async () => {
      let a: FeedItem | null = null;
      try {
        a = await getActivity(id);
      } catch {
        a = null;
      }
      if (!alive) return;
      // Your own walk: the full trail kept on this phone. Someone else's: the shared preview, if any.
      const local = a?.user_id === me ? await loadTrail(id) : null;
      if (!alive) return;
      setTrail(local ?? previewTrail(a?.preview));
      setRide(a);
      // Your own walk from today: where you stand now. Always fresh from the server, never added up here.
      if (a && a.user_id === me && rideDateLabel(a.started_at) === 'Today') {
        try {
          const [rows, mine, before] = await Promise.all([getFollowingToday(a.sport), getMyToday(a.sport), takeStandingBefore(id)]);
          if (!alive) return;
          const s = followingStanding(rows, me);
          const line = s ? `${ordinal(s.rank)} in Following` : mine.rank ? `${ordinal(mine.rank)} of ${mine.riders} today` : 'Not ranked yet';
          const up = s && before && s.rank < before ? `Up to ${ordinal(s.rank)} in Following` : null;
          setRank({ line, held: mine.hexes, up });
          if (up) setShowUp(true);
        } catch {
          // No standing: the summary still shows the walk.
        }
      }
    })();
    return () => {
      alive = false;
    };
  }, [me, id]);

  // "Up to 1st in Following" for 1.8 s, then it fades into the ordinary rank row.
  useEffect(() => {
    if (!showUp) return;
    if (reduceMotion) {
      const t = setTimeout(() => setShowUp(false), 1800);
      return () => clearTimeout(t);
    }
    const anim = Animated.sequence([
      Animated.delay(1800),
      Animated.timing(upFade, { toValue: 0, duration: 160, useNativeDriver: Platform.OS !== 'web' }),
    ]);
    anim.start(({ finished }) => {
      if (!finished) return;
      setShowUp(false);
      Animated.timing(upFade, { toValue: 1, duration: 160, useNativeDriver: Platform.OS !== 'web' }).start();
    });
    return () => anim.stop();
  }, [showUp, reduceMotion, upFade]);

  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const mine = ride?.user_id === me;
  const ms = ride ? rideMs(ride) : 0;
  const speed = ride && ms > 0 ? ride.distance_m / 1000 / (ms / 3_600_000) : 0;
  const pace = ride && ride.distance_m > 0 ? ms / 60000 / (ride.distance_m / 1000) : 0;
  const mapH = Math.round(Math.min(340, height * 0.4));
  const name = mine ? 'You' : ride?.username ?? '';

  return (
    <SafeAreaView edges={['top', 'bottom']} style={{ flex: 1, backgroundColor: C.bg }}>
      <View style={st.header}>
        <Pressable accessibilityRole="button" accessibilityLabel="Close summary" onPress={close} style={st.close}>
          <CloseIcon size={22} color={C.text} />
        </Pressable>
        <Text style={st.headerTitle} accessibilityRole="header">
          {mine ? 'Walk summary' : 'Walk'}
        </Text>
        <View style={{ width: 44 }} />
      </View>

      <ScrollView contentContainerStyle={{ paddingBottom: 16 }}>
        {ride && trail ? (
          <View style={{ height: mapH }} accessible accessibilityRole="image" accessibilityLabel={mine ? 'Map of your route' : `Map of ${name}’s shared route`}>
            <GameMap
              hexes={[]}
              me={me}
              color={ride.color}
              initialRegion={regionFor(trail)}
              trail={trail}
              trailColor={ride.color}
              trailStart={null}
              showsUser={false}
              bottomInset={8}
            />
          </View>
        ) : null}

        <View style={st.body}>
          {ride === undefined ? <Muted style={{ textAlign: 'center', paddingVertical: 40 }}>Loading…</Muted> : null}
          {ride === null ? <Body style={{ textAlign: 'center', color: C.textSoft, paddingVertical: 40 }}>This walk isn’t available.</Body> : null}
          {ride ? (
            <>
              <Pressable
                accessibilityRole="link"
                accessibilityLabel={mine ? 'Your profile' : `Open ${ride.username}’s profile`}
                onPress={() => router.push(mine ? '/profile' : { pathname: '/rider/[id]', params: { id: ride.user_id } })}
                style={st.who}
              >
                <Avatar id={ride.user_id} name={mine ? 'You' : ride.username} color={ride.color} size={32} />
                <Text style={st.whoName} numberOfLines={1}>
                  {name} <Text style={st.whoSoft}>· {activityTitle(ride)}</Text>
                </Text>
                <Text style={st.whoSoft}>{rideDateLabel(ride.started_at)}</Text>
              </Pressable>

              <View style={st.result} accessible accessibilityLabel={`${ride.hexes_captured} hexes taken. ${resultLine(ride)}`}>
                <View style={st.resultRow}>
                  <Text style={[TYPE.result, { color: routeColor(ride.color) }]}>+{ride.hexes_captured}</Text>
                  <Text style={st.resultUnit}>hexes taken</Text>
                </View>
                <Text style={st.resultLine}>{resultLine(ride)}</Text>
              </View>

              <View style={st.stats}>
                <Stat label="Distance" value={`${km(ride.distance_m)} km`} />
                <Stat label="Time" value={ride.status === 'active' ? '—' : formatDuration(ms)} />
                {ride.sport === 'foot' ? (
                  <Stat label="Pace (/km)" value={pace > 0 && isFinite(pace) ? `${Math.floor(pace)}:${String(Math.round((pace % 1) * 60) % 60).padStart(2, '0')}` : '—'} />
                ) : (
                  <Stat label="Avg km/h" value={speed > 0 ? speed.toFixed(1) : '—'} />
                )}
              </View>

              {rank ? (
                <Pressable accessibilityRole="link" accessibilityLabel={`${rank.line}, ${rank.held} held today. Open Ranks`} onPress={() => router.navigate('/leaderboard')} style={st.rank}>
                  <TrophyIcon size={20} color={routeColor(ride.color)} />
                  <Animated.Text style={[st.rankText, { opacity: upFade }]} numberOfLines={1} accessibilityLiveRegion="polite">
                    {showUp && rank.up ? rank.up : rank.line}
                  </Animated.Text>
                  <Text style={st.rankHeld}>{rank.held} held today</Text>
                  <ChevronIcon size={18} color={C.muted} />
                </Pressable>
              ) : null}

              {!trail ? (
                <Muted style={st.note}>{mine ? 'No map for this walk: it was recorded on another phone or too short.' : 'No map shared.'}</Muted>
              ) : !mine ? (
                <Muted style={st.note}>Shared route. The start and end are hidden.</Muted>
              ) : null}
            </>
          ) : null}
        </View>
      </ScrollView>
      {mine ? (
        <View style={st.footer}>
          <Button label="Done" onPress={close} />
        </View>
      ) : null}
    </SafeAreaView>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flex: 1, alignItems: 'center', gap: 2 }}>
      <Text style={st.statValue} numberOfLines={1}>
        {value}
      </Text>
      <Text style={st.statLabel}>{label}</Text>
    </View>
  );
}

const st = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8, minHeight: 52 },
  close: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  headerTitle: { flex: 1, textAlign: 'center', ...F.bodySemi, fontSize: 17, color: C.text },
  body: { paddingHorizontal: 16, paddingTop: 8, maxWidth: 560, width: '100%', alignSelf: 'center' },
  who: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 56 },
  whoName: { flex: 1, ...F.bodySemi, fontSize: 17, color: C.text },
  whoSoft: { ...F.body, fontSize: 15, color: C.muted },
  result: { paddingTop: 4, paddingBottom: 16, gap: 4, borderBottomWidth: 1, borderColor: C.divider },
  resultRow: { flexDirection: 'row', alignItems: 'baseline', gap: 10, flexWrap: 'wrap' },
  resultUnit: { ...F.bodyBold, fontSize: 22, color: C.text },
  resultLine: { ...TYPE.support, color: C.textSoft },
  stats: { flexDirection: 'row', paddingVertical: 16, borderBottomWidth: 1, borderColor: C.divider },
  statValue: { ...F.bodyBold, fontSize: 22, lineHeight: 28, color: C.text, fontVariant: ['tabular-nums'] },
  statLabel: { ...TYPE.label, color: C.muted },
  rank: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 56, borderBottomWidth: 1, borderColor: C.divider },
  rankText: { flex: 1, ...F.bodySemi, fontSize: 17, color: C.text },
  rankHeld: { ...TYPE.support, color: C.textSoft, fontVariant: ['tabular-nums'] },
  note: { textAlign: 'center', paddingTop: 16 },
  footer: { paddingHorizontal: 16, paddingTop: 8, paddingBottom: 8, maxWidth: 560, width: '100%', alignSelf: 'center' },
});
