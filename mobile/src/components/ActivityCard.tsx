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
        <View style={{ flex: 1, minWidth: 0 }}>
          <Body style={{ fontFamily: F.bodySemi, fontSize: 17 }} numberOfLines={1}>
            {rider.name}
          </Body>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            {ride.sport === 'foot' ? <FootIcon size={14} color={C.muted} /> : <BikeIcon size={14} color={C.muted} />}
            <Muted style={{ fontSize: 13 }}>
              {rideDateLabel(ride.started_at)}
              {ride.status === 'active' ? ', in progress' : ''}
            </Muted>
          </View>
        </View>
      </Pressable>

      <Display style={{ fontSize: 20 }} numberOfLines={1}>
        {title}
      </Display>

      <View style={st.stats}>
        <Stat label="Distance" value={`${km(ride.distance_m)} km`} />
        <Stat label="Time" value={ride.status === 'active' ? '—' : formatDuration(rideMs(ride))} />
        <Stat label="Hexes" value={`+${ride.hexes_captured}`} accent />
      </View>

      {trail ? <TrailThumb points={trail} color={rider.color} /> : null}
      {steals ? <Body style={{ fontSize: 17, color: C.textSoft }}>{steals}</Body> : null}
    </Pressable>
  );
}

function Stat({ label, value, accent }: { label: string; value: string; accent?: boolean }) {
  return (
    <View style={{ flex: 1 }}>
      <Muted style={{ fontSize: 13 }}>{label}</Muted>
      <Display style={{ fontSize: 18, color: C.text }}>{value}</Display>
    </View>
  );
}

const st = StyleSheet.create({
  card: { backgroundColor: C.panel, borderRadius: 12, borderWidth: 1, borderColor: C.border, padding: 14, gap: 12 },
  who: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  avatar: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontFamily: F.display, fontSize: 17, color: C.accentInk },
  stats: { flexDirection: 'row', gap: 8 },
});
