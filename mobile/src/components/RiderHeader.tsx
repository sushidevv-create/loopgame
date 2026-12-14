// Profile header for You and for other riders: a big colour hero with the rider's initial,
// their name, Followers / Following / Activities, and Follow (or Share profile on your own).
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Defs, LinearGradient, Path, Rect, Stop } from 'react-native-svg';
import type { Rider } from '../lib/api';
import { C, F } from '../lib/theme';
import { BackIcon, LockIcon } from './Icons';
import { Display, Muted } from './ui';

const HERO = 230;

/** Hexagon outlines for the hero background (flat-top, 26 px). */
function hexPattern(w: number, h: number, r = 26) {
  const dx = r * 1.5;
  const dy = r * Math.sqrt(3);
  let d = '';
  for (let col = 0; col * dx < w + r; col++) {
    for (let row = -1; row * dy < h + dy; row++) {
      const cx = col * dx;
      const cy = row * dy + (col % 2 ? dy / 2 : 0);
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI / 3) * i;
        d += `${i ? 'L' : 'M'}${(cx + r * Math.cos(a)).toFixed(1)} ${(cy + r * Math.sin(a)).toFixed(1)}`;
      }
      d += 'Z';
    }
  }
  return d;
}
const PATTERN = hexPattern(700, HERO + 120);

export function followLabel(r: Pick<Rider, 'my_status' | 'their_status'>) {
  if (r.my_status === 'accepted') return 'Following';
  if (r.my_status === 'pending') return 'Requested';
  return r.their_status === 'accepted' ? 'Follow back' : 'Follow';
}

type Props = {
  rider: Pick<Rider, 'id' | 'username' | 'color' | 'is_private' | 'followers' | 'following' | 'activities' | 'my_status' | 'their_status'>;
  /** Shown instead of the name (your own profile: the name editor). */
  nameSlot?: ReactNode;
  /** Your own profile: Share profile + Find riders. Someone else's: Follow. */
  self?: boolean;
  busy?: boolean;
  onFollow?: () => void;
  onShare?: () => void;
  back?: boolean;
};

export function RiderHeader({ rider, nameSlot, self, busy, onFollow, onShare, back }: Props) {
  const insets = useSafeAreaInsets();
  const following = rider.my_status === 'accepted' || rider.my_status === 'pending';
  const openList = (tab: 'followers' | 'following') => router.push({ pathname: '/follows', params: { user: rider.id, tab } });

  return (
    <View>
      <View style={[st.hero, { height: HERO + insets.top }]}>
        <Svg width="100%" height="100%" style={StyleSheet.absoluteFill} preserveAspectRatio="xMidYMid slice">
          <Defs>
            <LinearGradient id="fade" x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={rider.color} stopOpacity={0.38} />
              <Stop offset="0.55" stopColor={rider.color} stopOpacity={0.16} />
              <Stop offset="1" stopColor={C.bg} stopOpacity={1} />
            </LinearGradient>
          </Defs>
          <Rect x="0" y="0" width="100%" height="100%" fill={C.bg} />
          <Rect x="0" y="0" width="100%" height="100%" fill="url(#fade)" />
          <Path d={PATTERN} stroke={rider.color} strokeOpacity={0.18} strokeWidth={1} fill="none" />
        </Svg>
        {back ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Back"
            onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}
            style={[st.round, { top: insets.top + 8, left: 16 }]}
          >
            <BackIcon color={C.text} />
          </Pressable>
        ) : null}
        <View style={[st.avatar, { backgroundColor: rider.color }]}>
          <Text style={st.avatarText}>{rider.username.charAt(0).toUpperCase()}</Text>
        </View>
      </View>

      <View style={st.body}>
        {nameSlot ?? (
          <View style={st.nameRow}>
            <Display style={{ fontSize: 26, textAlign: 'center', flexShrink: 1 }} numberOfLines={1}>
              {rider.username}
            </Display>
            {rider.is_private ? <LockIcon color={C.muted} /> : null}
          </View>
        )}
        {!self && rider.their_status === 'accepted' ? <Muted style={{ textAlign: 'center' }}>Follows you</Muted> : null}

        <View style={st.counts}>
          <Count label="Followers" value={rider.followers} onPress={() => openList('followers')} />
          <Count label="Following" value={rider.following} onPress={() => openList('following')} />
          <Count label="Activities" value={rider.activities} />
        </View>

        <View style={st.actions}>
          {self ? (
            <>
              <Pill label="Share profile" onPress={onShare} busy={busy} />
              <Pressable accessibilityRole="button" accessibilityLabel="Find riders" onPress={() => router.push('/search')} style={st.iconBtn}>
                <Text style={st.iconBtnText}>Find riders</Text>
              </Pressable>
            </>
          ) : (
            <Pill label={followLabel(rider)} onPress={onFollow} busy={busy} quiet={following} />
          )}
        </View>
      </View>
    </View>
  );
}

function Count({ label, value, onPress }: { label: string; value: number; onPress?: () => void }) {
  return (
    <Pressable accessibilityRole={onPress ? 'button' : undefined} accessibilityLabel={`${value} ${label}`} onPress={onPress} disabled={!onPress} style={st.count}>
      <Display style={{ fontSize: 20, fontVariant: ['tabular-nums'] }}>{value.toLocaleString('en')}</Display>
      <Muted>{label}</Muted>
    </Pressable>
  );
}

function Pill({ label, onPress, busy, quiet }: { label: string; onPress?: () => void; busy?: boolean; quiet?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      disabled={busy}
      style={({ pressed }) => [st.pill, quiet && st.pillQuiet, pressed && { opacity: 0.8 }]}
    >
      {busy ? <ActivityIndicator color={quiet ? C.text : C.actionInk} /> : <Text style={[st.pillText, quiet && { color: C.text }]}>{label}</Text>}
    </Pressable>
  );
}

const st = StyleSheet.create({
  hero: { width: '100%', alignItems: 'center', justifyContent: 'flex-end', zIndex: 1 },
  round: {
    position: 'absolute',
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: C.overlay,
    borderWidth: 1,
    borderColor: C.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatar: { width: 104, height: 104, borderRadius: 52, alignItems: 'center', justifyContent: 'center', borderWidth: 4, borderColor: C.bg, marginBottom: -36 },
  avatarText: { fontFamily: F.display, fontSize: 44, color: C.accentInk },
  body: { paddingTop: 46, paddingHorizontal: 16, gap: 14, maxWidth: 640, width: '100%', alignSelf: 'center' },
  nameRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  counts: { flexDirection: 'row', justifyContent: 'center' },
  count: { flex: 1, maxWidth: 120, alignItems: 'center', minHeight: 44, justifyContent: 'center' },
  actions: { flexDirection: 'row', justifyContent: 'center', gap: 10 },
  pill: { minWidth: 150, height: 46, paddingHorizontal: 22, borderRadius: 23, backgroundColor: C.action, alignItems: 'center', justifyContent: 'center' },
  pillQuiet: { backgroundColor: 'transparent', borderWidth: 1.5, borderColor: '#3A414D' },
  pillText: { fontFamily: F.bodyBold, fontSize: 17, color: C.actionInk },
  iconBtn: { height: 46, paddingHorizontal: 18, borderRadius: 23, borderWidth: 1.5, borderColor: '#3A414D', alignItems: 'center', justifyContent: 'center' },
  iconBtnText: { fontFamily: F.bodyBold, fontSize: 17, color: C.text },
});
