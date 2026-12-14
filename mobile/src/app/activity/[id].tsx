// One activity: big map of the trail, title, and a stats grid.
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { activityTitle, rideMs } from '../../components/ActivityCard';
import { BikeIcon, CloseIcon, FootIcon } from '../../components/Icons';
import { TrailThumb } from '../../components/TrailThumb';
import { Body, Display, Muted } from '../../components/ui';
import { getRecentRides, type RideRow } from '../../lib/api';
import { useAuth, useUserId } from '../../lib/auth';
import { formatDuration, km, rideDateLabel } from '../../lib/geo';
import { SPORT_LABEL } from '../../lib/sport';
import { C, F } from '../../lib/theme';
import { loadTrail } from '../../lib/trails';
import type { LatLng } from '../../lib/types';

export default function ActivityScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const me = useUserId();
  const { profile } = useAuth();
  const [ride, setRide] = useState<RideRow | null | undefined>(undefined);
  const [trail, setTrail] = useState<LatLng[] | null>(null);

  useEffect(() => {
    if (!me || !id) return;
    let alive = true;
    (async () => {
      try {
        const rides = await getRecentRides(me);
        if (alive) setRide(rides.find((r) => r.id === id) ?? null);
      } catch {
        if (alive) setRide(null);
      }
      const t = await loadTrail(id);
      if (alive) setTrail(t);
    })();
    return () => {
      alive = false;
    };
  }, [me, id]);

  const close = () => (router.canGoBack() ? router.back() : router.replace('/'));
  const ms = ride ? rideMs(ride) : 0;
  const speed = ride && ms > 0 ? ride.distance_m / 1000 / (ms / 3_600_000) : 0;
  const pace = ride && ride.distance_m > 0 ? ms / 60000 / (ride.distance_m / 1000) : 0;

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: C.bg }}>
      <View style={st.bar}>
        <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={close} style={st.close}>
          <CloseIcon size={20} color={C.text} />
        </Pressable>
      </View>
      <ScrollView contentContainerStyle={st.body}>
        {ride === undefined ? <Muted>Loading…</Muted> : null}
        {ride === null ? <Muted>This activity isn’t available.</Muted> : null}
        {ride ? (
          <>
            <TrailThumb points={trail} height={280} />
            {!trail ? <Muted>The map is saved on the phone that recorded this activity.</Muted> : null}
            <View style={{ gap: 4 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                {ride.sport === 'foot' ? <FootIcon size={16} color={C.muted} /> : <BikeIcon size={16} color={C.muted} />}
                <Muted>
                  {profile?.username ?? 'You'}, {rideDateLabel(ride.started_at)}, {SPORT_LABEL[ride.sport]}
                </Muted>
              </View>
              <Display style={{ fontSize: 28 }}>{activityTitle(ride)}</Display>
            </View>
            <View style={st.grid}>
              <Cell label="Distance" value={km(ride.distance_m)} unit="km" />
              <Cell label="Time" value={ride.status === 'active' ? '—' : formatDuration(ms)} />
              {ride.sport === 'foot' ? (
                <Cell label="Pace" value={pace > 0 && isFinite(pace) ? `${Math.floor(pace)}:${String(Math.round((pace % 1) * 60)).padStart(2, '0')}` : '—'} unit="/km" />
              ) : (
                <Cell label="Avg speed" value={speed > 0 ? speed.toFixed(1) : '—'} unit="km/h" />
              )}
              <Cell label="Hexes" value={`+${ride.hexes_captured}`} accent />
              <Cell label="Loops closed" value={String(ride.loops_closed)} />
              <Cell label="Status" value={ride.status === 'active' ? 'Recording' : 'Saved'} />
            </View>
          </>
        ) : null}
      </ScrollView>
    </SafeAreaView>
  );
}

function Cell({ label, value, unit, accent }: { label: string; value: string; unit?: string; accent?: boolean }) {
  return (
    <View style={st.cell}>
      <Muted style={{ fontSize: 12 }}>{label}</Muted>
      <Body style={{ fontFamily: F.display, fontSize: 24, color: accent ? C.accent : C.text }}>
        {value}
        {unit ? <Body style={{ fontSize: 13, color: C.muted }}> {unit}</Body> : null}
      </Body>
    </View>
  );
}

const st = StyleSheet.create({
  bar: { paddingHorizontal: 16, paddingVertical: 8, maxWidth: 640, width: '100%', alignSelf: 'center' },
  close: { width: 44, height: 44, borderRadius: 22, borderWidth: 1, borderColor: C.border, alignItems: 'center', justifyContent: 'center' },
  body: { padding: 16, paddingTop: 4, gap: 16, maxWidth: 640, width: '100%', alignSelf: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', borderTopWidth: 1, borderColor: C.border },
  cell: { width: '50%', paddingVertical: 14, paddingRight: 8, borderBottomWidth: 1, borderColor: C.border, gap: 2 },
});
