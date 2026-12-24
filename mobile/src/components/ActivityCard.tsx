// One walk as a feed card: who walked and what they took, then the map, then distance, time and loops.
// The walker and the walk are separate buttons: the header opens the profile, the rest opens the walk.
import { Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import type { RideRow } from '../lib/api';
import { formatDuration, km, rideDateLabel } from '../lib/geo';
import { C, F, PRESSED_CARD, routeColor, TYPE } from '../lib/theme';
import type { LatLng } from '../lib/types';
import { Avatar } from './Avatar';
import { TrailThumb } from './TrailThumb';

/** "Morning ride", "Evening walk"… from the start time and sport. */
export function activityTitle(r: Pick<RideRow, 'started_at' | 'sport'>) {
  const h = new Date(r.started_at).getHours();
  const part = h < 5 ? 'Night' : h < 12 ? 'Morning' : h < 14 ? 'Lunch' : h < 18 ? 'Afternoon' : h < 22 ? 'Evening' : 'Night';
  return `${part} ${r.sport === 'foot' ? 'walk' : 'ride'}`;
}

export const rideMs = (r: RideRow) => (r.ended_at ? new Date(r.ended_at).getTime() - new Date(r.started_at).getTime() : 0);

type Props = {
  ride: RideRow;
  rider: { id?: string; name: string; color: string };
  trail?: LatLng[] | null;
  /** The trail is your own full one from this phone (not a shared preview). */
  own?: boolean;
  /** Who this ride took hexagons from. */
  stolen?: { username: string; count: number }[];
  onPress?: () => void;
  /** Tapping the walker opens their profile. */
  onPressRider?: () => void;
};

/** "Took 12 hexes from mila_rides and 3 from tom" */
export function stolenLine(stolen: { username: string; count: number }[] | undefined) {
  if (!stolen?.length) return null;
  const [first, ...rest] = stolen;
  const tail = rest.slice(0, 2).map((x) => `${x.count} from ${x.username}`);
  return `Took ${first.count} hex${first.count === 1 ? '' : 'es'} from ${first.username}${tail.length ? `, ${tail.join(', ')}` : ''}`;
}

/** A filled hexagon in a player's colour. */
export function HexDot({ color, size = 16 }: { color: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      <Path d="M12 2.5 20.5 7.3v9.4L12 21.5l-8.5-4.8V7.3z" fill={color} stroke={routeColor(color)} strokeWidth={1.5} strokeLinejoin="round" />
    </Svg>
  );
}

export function ActivityCard({ ride, rider, trail, own, stolen, onPress, onPressRider }: Props) {
  const title = activityTitle(ride);
  const steals = stolenLine(stolen);
  const live = ride.status === 'active';
  const loops = `${ride.loops_closed} loop${ride.loops_closed === 1 ? '' : 's'} closed`;
  return (
    <View style={st.card}>
      <Pressable
        accessibilityRole={onPressRider ? 'link' : undefined}
        accessibilityLabel={onPressRider ? (rider.name === 'You' ? 'Your profile' : `Open ${rider.name}’s profile`) : undefined}
        onPress={onPressRider}
        disabled={!onPressRider}
        style={({ pressed }) => [st.head, pressed && PRESSED_CARD]}
      >
        <Avatar id={rider.id} name={rider.name} color={rider.color} size={40} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={st.name} numberOfLines={1}>
            {rider.name}
          </Text>
          <Text style={st.when} numberOfLines={2}>
            {rideDateLabel(ride.started_at)} · {live ? 'Walking now' : title}
          </Text>
        </View>
        <View style={st.score}>
          <HexDot color={rider.color} />
          <Text style={st.scoreText}>+{ride.hexes_captured}</Text>
          <Text style={st.scoreUnit}>hexes</Text>
        </View>
      </Pressable>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${rider.name === 'You' ? 'Your' : `${rider.name}’s`} ${title.toLowerCase()}, ${km(ride.distance_m)} km, ${ride.hexes_captured} hexes`}
        onPress={onPress}
        style={({ pressed }) => pressed && PRESSED_CARD}
      >
        {trail ? <TrailThumb points={trail} color={rider.color} radius={0} height={160} own={own} /> : null}
        <View style={st.stats}>
          <Text style={st.stat}>{km(ride.distance_m)} km</Text>
          <View style={st.sep} />
          <Text style={st.stat}>{live ? '—' : formatDuration(rideMs(ride))}</Text>
          <View style={st.sep} />
          <Text style={st.stat}>{loops}</Text>
        </View>
        {steals ? <Text style={st.steals}>{steals}</Text> : null}
      </Pressable>
    </View>
  );
}

const st = StyleSheet.create({
  card: { backgroundColor: C.panel, borderRadius: 20, borderWidth: 1, borderColor: C.border, overflow: 'hidden' },
  head: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 72, paddingHorizontal: 16, paddingVertical: 12 },
  name: { ...F.bodySemi, fontSize: 17, lineHeight: 22, color: C.text },
  when: { ...TYPE.label, color: C.muted },
  score: { flexDirection: 'row', alignItems: 'center', gap: 5 },
  scoreText: { ...F.bodyBold, fontSize: 17, lineHeight: 22, color: C.text, fontVariant: ['tabular-nums'] },
  scoreUnit: { ...F.bodyBold, fontSize: 17, lineHeight: 22, color: C.text },
  stats: { flexDirection: 'row', alignItems: 'center', minHeight: 52, paddingHorizontal: 16 },
  stat: { flex: 1, textAlign: 'center', ...F.bodySemi, fontSize: 15, lineHeight: 20, color: C.text, fontVariant: ['tabular-nums'] },
  sep: { width: 1, height: 20, backgroundColor: C.divider },
  steals: { ...TYPE.support, color: C.textSoft, paddingHorizontal: 16, paddingBottom: 14, marginTop: -4 },
});
