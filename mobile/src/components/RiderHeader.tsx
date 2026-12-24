// Profile header for You and for other players: a large avatar ringed in their colour,
// their name, Followers / Following / Activities, and Follow (or Share profile on your own).
import { Avatar } from './Avatar';
import { router } from 'expo-router';
import type { ReactNode } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import type { Rider } from '../lib/api';
import { C, F, PRESSED } from '../lib/theme';
import { BackIcon, CameraIcon, LockIcon, MoreIcon } from './Icons';
import { Display, Muted } from './ui';

const HERO = 132;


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
  /** Someone else's profile: the "…" menu (report, block). */
  onMore?: () => void;
  /** Your own profile: tap the picture to change your photo. */
  onAvatarPress?: () => void;
};

export function RiderHeader({ rider, nameSlot, self, busy, onFollow, onShare, back, onMore, onAvatarPress }: Props) {
  const insets = useSafeAreaInsets();
  const following = rider.my_status === 'accepted' || rider.my_status === 'pending';
  const openList = (tab: 'followers' | 'following') => router.push({ pathname: '/follows', params: { user: rider.id, tab } });

  return (
    <View>
      <View style={[st.hero, { height: HERO + insets.top }]}>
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
        {onMore ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`More options for ${rider.username}`}
            onPress={onMore}
            style={[st.round, { top: insets.top + 8, right: 16 }]}
          >
            <MoreIcon color={C.text} />
          </Pressable>
        ) : null}
        <Pressable
          disabled={!onAvatarPress}
          onPress={onAvatarPress}
          accessibilityRole={onAvatarPress ? 'button' : undefined}
          accessibilityLabel={onAvatarPress ? 'Change your photo' : undefined}
          style={[st.ring, { borderColor: rider.color }]}
        >
          <Avatar id={rider.id} name={rider.username} color={rider.color} size={98} />
          {onAvatarPress ? (
            <View style={st.photoBadge}>
              <CameraIcon size={16} color={C.actionInk} />
            </View>
          ) : null}
        </Pressable>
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
              <Pressable accessibilityRole="button" accessibilityLabel="Find people" onPress={() => router.push('/search')} style={st.iconBtn}>
                <Text style={st.iconBtnText}>Find people</Text>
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
      style={({ pressed }) => [st.pill, quiet && st.pillQuiet, pressed && PRESSED]}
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
  ring: { width: 112, height: 112, borderRadius: 56, borderWidth: 2, alignItems: 'center', justifyContent: 'center', backgroundColor: C.bg, marginBottom: -24 },
  photoBadge: { position: 'absolute', right: 0, bottom: 2, width: 32, height: 32, borderRadius: 16, backgroundColor: C.action, borderWidth: 2, borderColor: C.bg, alignItems: 'center', justifyContent: 'center' },
  body: { paddingTop: 34, paddingHorizontal: 16, gap: 14, maxWidth: 640, width: '100%', alignSelf: 'center' },
  nameRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 8 },
  counts: { flexDirection: 'row', justifyContent: 'center', backgroundColor: C.panel, borderRadius: 20, borderWidth: 1, borderColor: C.border, paddingVertical: 10 },
  count: { flex: 1, maxWidth: 120, alignItems: 'center', minHeight: 44, justifyContent: 'center' },
  actions: { flexDirection: 'row', justifyContent: 'center', gap: 10 },
  pill: { minWidth: 150, height: 48, paddingHorizontal: 24, borderRadius: 24, backgroundColor: C.action, alignItems: 'center', justifyContent: 'center' },
  pillQuiet: { backgroundColor: 'transparent', borderWidth: 1.5, borderColor: C.borderStrong },
  pillText: { ...F.bodyBold, fontSize: 17, color: C.actionInk },
  iconBtn: { height: 48, paddingHorizontal: 18, borderRadius: 24, borderWidth: 1.5, borderColor: C.borderStrong, alignItems: 'center', justifyContent: 'center' },
  iconBtnText: { ...F.bodyBold, fontSize: 17, color: C.text },
});
