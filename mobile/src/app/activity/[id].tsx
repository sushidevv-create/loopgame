// One activity: the trail on the real map, edge to edge, under a glass summary sheet with the
// distance large, a row of stats and one line saying what the ride did to the map.
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { activityTitle, rideMs } from '../../components/ActivityCard';
import { GameMap } from '../../components/GameMap';
import { BikeIcon, ClockIcon, CloseIcon, FootIcon, HexIcon, SpeedIcon } from '../../components/Icons';
import { TrailThumb } from '../../components/TrailThumb';
import { Body, Display, Muted } from '../../components/ui';
import { getActivity, type FeedItem } from '../../lib/api';
import { useUserId } from '../../lib/auth';
import { formatDuration, km, rideDateLabel } from '../../lib/geo';
import { SPORT_LABEL } from '../../lib/sport';
import { C, F } from '../../lib/theme';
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
  return { latitude: lat, longitude: (w + e) / 2, latitudeDelta: span * 1.9, longitudeDelta: (span * 1.9) / Math.cos((lat * Math.PI) / 180) };
}

/** One line about what the ride did to the map. */
export function summaryLine(r: FeedItem, mine: boolean) {
  const who = mine ? 'You' : r.username;
  if (r.status === 'active') return `${who === 'You' ? 'You’re' : `${who} is`} still out. Hexes count as they’re taken.`;
  const hexes = `${r.hexes_captured} hex${r.hexes_captured === 1 ? '' : 'es'}`;
  const loops = r.loops_closed ? ` and closed ${r.loops_closed} loop${r.loops_closed === 1 ? '' : 's'}` : ' along the way';
  const steal = r.stolen?.[0] ? `, ${r.stolen[0].count} of them from ${r.stolen[0].username}` : '';
  if (!r.hexes_captured) return `No new ground this time. Come back to a point you’ve passed to close a loop and take everything inside.`;
  return `${who} took ${hexes}${loops}${steal}.`;
}

export default function ActivityScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const me = useUserId();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const [ride, setRide] = useState<FeedItem | null | undefined>(undefined);
  const [trail, setTrail] = useState<LatLng[] | null>(null);
  const [sheetH, setSheetH] = useState(0);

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
      // Your own ride: the full trail kept on this phone. Someone else's: the trimmed preview.
      const local = a?.user_id === me ? await loadTrail(id) : null;
      if (!alive) return;
      setTrail(local ?? previewTrail(a?.preview));
      setRide(a);
    })();
    return () => {
      alive = false;
    };
  }, [me, id]);

  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const mine = ride?.user_id === me;
  const ms = ride ? rideMs(ride) : 0;
  const speed = ride && ms > 0 ? ride.distance_m / 1000 / (ms / 3_600_000) : 0;
  const pace = ride && ride.distance_m > 0 ? ms / 60000 / (ride.distance_m / 1000) : 0;
  // The map fills the screen above the sheet and runs a little under its rounded top.
  const mapH = sheetH ? Math.max(height - Math.min(sheetH, height * 0.66) + 36, 220) : 0;

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      {ride && sheetH ? (
        <View style={[st.map, { height: mapH }]} accessible accessibilityRole="image" accessibilityLabel="Map of this walk">
          {trail ? (
            <GameMap
              hexes={[]}
              me={me}
              initialRegion={regionFor(trail)}
              trail={trail}
              trailColor={mine ? C.accent : ride.color}
              trailStart={mine ? trail[0] : null}
              bottomInset={44}
            />
          ) : (
            <View style={{ flex: 1, justifyContent: 'flex-end', paddingBottom: 36 }}>
              <TrailThumb points={null} height={mapH - 36} color={ride.color} />
            </View>
          )}
        </View>
      ) : null}

      <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={close} style={[st.close, { top: insets.top + 8 }]}>
        <CloseIcon size={20} color={C.text} />
      </Pressable>

      <View style={[st.sheet, { maxHeight: height * 0.66, paddingBottom: Math.max(insets.bottom, 12) }]}>
        <View onLayout={(e) => setSheetH(Math.round(e.nativeEvent.layout.height) + Math.max(insets.bottom, 12))}>
          <ScrollView bounces={false} contentContainerStyle={st.sheetBody}>
            <View style={st.handle} />
            {ride === undefined ? <Muted style={{ textAlign: 'center', paddingVertical: 40 }}>Loading…</Muted> : null}
            {ride === null ? <Body style={{ textAlign: 'center', color: C.textSoft, paddingVertical: 40 }}>This activity isn’t available.</Body> : null}
            {ride ? (
              <>
                <Pressable
                  accessibilityRole="link"
                  accessibilityLabel={mine ? 'Your profile' : `Open ${ride.username}’s profile`}
                  onPress={() => router.push(mine ? '/profile' : { pathname: '/rider/[id]', params: { id: ride.user_id } })}
                  style={st.who}
                >
                  {ride.sport === 'foot' ? <FootIcon size={16} color={C.muted} /> : <BikeIcon size={16} color={C.muted} />}
                  <Muted>
                    {mine ? 'You' : ride.username}, {rideDateLabel(ride.started_at)}, {SPORT_LABEL[ride.sport]}
                  </Muted>
                </Pressable>
                <Display style={{ fontSize: 22, textAlign: 'center' }}>{activityTitle(ride)}</Display>
                <View style={st.rule} />

                <View style={{ alignItems: 'center' }}>
                  <View style={st.label}>
                    <View style={st.dot} />
                    <Muted style={{ color: C.textSoft }}>Distance</Muted>
                  </View>
                  <Display style={st.big}>
                    {km(ride.distance_m)}
                    <Text style={st.bigUnit}> km</Text>
                  </Display>
                  <View style={st.pill}>
                    <HexIcon size={16} color={C.accentText} />
                    <Text style={st.pillText}>+{ride.hexes_captured} hexes</Text>
                  </View>
                </View>

                <View style={st.stats}>
                  <Stat icon={<ClockIcon size={14} color={C.muted} />} label="Time" value={ride.status === 'active' ? '—' : formatDuration(ms)} />
                  {ride.sport === 'foot' ? (
                    <Stat
                      icon={<SpeedIcon color={C.muted} />}
                      label="Pace"
                      value={pace > 0 && isFinite(pace) ? `${Math.floor(pace)}:${String(Math.round((pace % 1) * 60)).padStart(2, '0')} /km` : '—'}
                    />
                  ) : (
                    <Stat icon={<SpeedIcon color={C.muted} />} label="Avg speed" value={speed > 0 ? `${speed.toFixed(1)} km/h` : '—'} />
                  )}
                  <Stat icon={<HexIcon color={C.muted} />} label="Loops closed" value={String(ride.loops_closed)} />
                </View>

                <Body style={{ color: C.textSoft, textAlign: 'center' }}>{summaryLine(ride, mine)}</Body>
                {!trail ? <Muted style={{ textAlign: 'center' }}>No map for this one: it was too short to share, or recorded on another phone.</Muted> : null}
                {trail && !mine ? <Muted style={{ textAlign: 'center' }}>The first and last 200 m are left off to protect where people start and finish.</Muted> : null}
              </>
            ) : null}
          </ScrollView>
        </View>
      </View>
    </View>
  );
}

function Stat({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <View style={{ flex: 1, alignItems: 'center', gap: 4 }}>
      <Display style={{ fontSize: 17, fontVariant: ['tabular-nums'] }} numberOfLines={1}>
        {value}
      </Display>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
        {icon}
        <Muted>{label}</Muted>
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  map: { position: 'absolute', top: 0, left: 0, right: 0, overflow: 'hidden' },
  close: {
    position: 'absolute',
    left: 16,
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: C.overlay,
    borderWidth: 1,
    borderColor: C.border,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2,
  },
  sheet: { position: 'absolute', left: 0, right: 0, bottom: 0, borderTopLeftRadius: 28, borderTopRightRadius: 28, backgroundColor: C.panel, borderWidth: 1, borderBottomWidth: 0, borderColor: C.border, overflow: 'hidden' },
  sheetBody: { paddingHorizontal: 20, paddingTop: 10, paddingBottom: 8, gap: 14, maxWidth: 560, width: '100%', alignSelf: 'center' },
  handle: { alignSelf: 'center', width: 40, height: 5, borderRadius: 3, backgroundColor: C.border },
  who: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6, minHeight: 32 },
  rule: { height: 1, backgroundColor: C.border, marginHorizontal: -20 },
  label: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 6, height: 6, borderRadius: 3, backgroundColor: C.accent },
  big: { ...F.bodyBold, fontSize: 56, letterSpacing: -1.5, fontVariant: ['tabular-nums'], lineHeight: 64 },
  bigUnit: { fontSize: 20, ...F.bodyMedium, color: C.muted, letterSpacing: 0 },
  pill: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: 14, height: 36, borderRadius: 18, backgroundColor: C.panel, borderWidth: 1, borderColor: C.border },
  pillText: { ...F.bodySemi, fontSize: 15, color: C.text },
  stats: { flexDirection: 'row', paddingVertical: 4 },
});
