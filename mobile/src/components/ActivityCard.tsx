// One ride as a feed card: who and when, a title, a stats row and the trail map.
import { Pressable, StyleSheet, Text, View } from 'react-native';
import type { RideRow } from '../lib/api';
import { formatDuration, km, rideDateLabel } from '../lib/geo';
import { C, F } from '../lib/theme';
import type { LatLng } from '../lib/types';
import { BikeIcon, FootIcon } from './Icons';
import { TrailThumb } from './TrailThumb';
import { Body, Display, Muted } from './ui';

/** "Morning ride", "Evening walk"… from the start time and sport. */
export function activityTitle(r: Pick<RideRow, 'started_at' | 'sport'>) {
  const h = new Date(r.started_at).getHours();
  const part = h < 5 ? 'Night' : h < 12 ? 'Morning' : h < 14 ? 'Lunch' : h < 18 ? 'Afternoon' : h < 22 ? 'Evening' : 'Night';
  return `${part} ${r.sport === 'foot' ? 'walk' : 'ride'}`;
}

export const rideMs = (r: RideRow) => (r.ended_at ? new Date(r.ended_at).getTime() - new Date(r.started_at).getTime() : 0);

type Props = {
  ride: RideRow;
  rider: { name: string; color: string };
  trail?: LatLng[] | null;
  /** Who this ride took hexagons from. */
  stolen?: { username: string; count: number }[];
  onPress?: () => void;
  /** Tapping the avatar or name opens the rider's profile. */
  onPressRider?: () => void;
};

/** "Took 12 hexes from mila_rides and 3 from tom" */
export function stolenLine(stolen: { username: string; count: number }[] | undefined) {
  if (!stolen?.length) return null;
  const [first, ...rest] = stolen;
  const tail = rest.slice(0, 2).map((x) => `${x.count} from ${x.username}`);
  return `Took ${first.count} hex${first.count === 1 ? '' : 'es'} from ${first.username}${tail.length ? `, ${tail.join(', ')}` : ''}`;
}

export function ActivityCard({ ride, rider, trail, stolen, onPress, onPressRider }: Props) {
  const title = activityTitle(ride);
  const steals = stolenLine(stolen);
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`${title}, ${km(ride.distance_m)} km, ${ride.hexes_captured} hexes`} onPress={onPress} style={st.card}>
      {trail ? <TrailThumb points={trail} color={rider.color} radius={0} height={160} /> : null}
      <View style={st.body}>
        <Pressable
          accessibilityRole={onPressRider ? 'link' : undefined}
          accessibilityLabel={onPressRider ? `Open ${rider.name}’s profile` : undefined}
          onPress={onPressRider}
          disabled={!onPressRider}
          style={st.who}
        >
          <View style={[st.avatar, { backgroundColor: rider.color }]}>
            <Text style={st.avatarText}>{rider.name.charAt(0).toUpperCase()}</Text>
          </View>
          <Muted numberOfLines={1} style={{ flex: 1, fontSize: 14 }}>
            {rider.name}, {rideDateLabel(ride.started_at)}
            {ride.status === 'active' ? ', in progress' : ''}
          </Muted>
          {ride.sport === 'foot' ? <FootIcon size={16} color={C.muted} /> : <BikeIcon size={16} color={C.muted} />}
        </Pressable>
        <Display style={{ fontSize: 20 }} numberOfLines={1}>
          {title}
        </Display>
        <View style={st.stats}>
          <Stat label="Distance" value={`${km(ride.distance_m)} km`} />
          <Stat label="Time" value={ride.status === 'active' ? '—' : formatDuration(rideMs(ride))} />
          <Stat label="Hexes" value={`+${ride.hexes_captured}`} />
        </View>
        {steals ? <Body style={{ fontSize: 15, color: C.textSoft }}>{steals}</Body> : null}
      </View>
    </Pressable>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <View style={{ flex: 1 }}>
      <Muted style={{ fontSize: 13 }}>{label}</Muted>
      <Text style={{ ...F.bodyBold, fontSize: 19, color: C.text, fontVariant: ['tabular-nums'] }}>{value}</Text>
    </View>
  );
}

const st = StyleSheet.create({
  card: { backgroundColor: C.panel, borderRadius: 24, borderWidth: 1, borderColor: C.border, overflow: 'hidden' },
  body: { padding: 16, gap: 10 },
  who: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 32 },
  avatar: { width: 28, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  avatarText: { ...F.bodyBold, fontSize: 13, color: C.accentInk },
  stats: { flexDirection: 'row', gap: 8 },
});
