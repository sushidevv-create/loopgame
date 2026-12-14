// One rider in a list (search, followers, following, requests): tap for their profile.
import { router } from 'expo-router';
import { useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { followRider, unfollowRider, type FollowStatus, type RiderRow } from '../lib/api';
import { notify } from '../lib/dialog';
import { C, F } from '../lib/theme';
import { LockIcon } from './Icons';
import { Body, Muted } from './ui';

type Props = {
  rider: RiderRow;
  sub?: string;
  /** Replaces the Follow button (e.g. Accept / Decline, Remove). */
  actions?: React.ReactNode;
};

export function RiderListItem({ rider, sub, actions }: Props) {
  const [status, setStatus] = useState<FollowStatus>(rider.my_status);
  const [busy, setBusy] = useState(false);

  async function toggle() {
    setBusy(true);
    try {
      if (status === 'none') setStatus(await followRider(rider.id));
      else {
        await unfollowRider(rider.id);
        setStatus('none');
      }
    } catch (e) {
      notify('Couldn’t change follow', e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  const label = status === 'accepted' ? 'Following' : status === 'pending' ? 'Requested' : 'Follow';
  const quiet = status !== 'none';
  return (
    <View style={st.row}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`Open ${rider.username}’s profile`}
        onPress={() => router.push({ pathname: '/rider/[id]', params: { id: rider.id } })}
        style={st.who}
      >
        <View style={[st.avatar, { backgroundColor: rider.color }]}>
          <Text style={st.avatarText}>{rider.username.charAt(0).toUpperCase()}</Text>
        </View>
        <View style={{ flex: 1, minWidth: 0 }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
            <Body style={{ fontFamily: F.bodySemi, flexShrink: 1 }} numberOfLines={1}>
              {rider.username}
            </Body>
            {rider.is_private ? <LockIcon size={14} color={C.muted} /> : null}
          </View>
          {sub ? <Muted numberOfLines={1}>{sub}</Muted> : null}
        </View>
      </Pressable>
      {actions ??
        (status === 'self' ? null : (
          <Pressable accessibilityRole="button" accessibilityLabel={`${label} ${rider.username}`} onPress={toggle} disabled={busy} style={[st.btn, quiet && st.btnQuiet]}>
            {busy ? <ActivityIndicator color={quiet ? C.text : C.actionInk} /> : <Text style={[st.btnText, quiet && { color: C.text }]}>{label}</Text>}
          </Pressable>
        ))}
    </View>
  );
}

export const listStyles = StyleSheet.create({
  btn: { minHeight: 44, minWidth: 96, paddingHorizontal: 14, borderRadius: 22, backgroundColor: C.action, alignItems: 'center', justifyContent: 'center' },
  btnQuiet: { backgroundColor: 'transparent', borderWidth: 1.5, borderColor: '#3A414D' },
  btnText: { fontFamily: F.bodyBold, fontSize: 15, color: C.actionInk },
});

const st = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 64, paddingVertical: 8, borderBottomWidth: 1, borderBottomColor: C.border },
  who: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 },
  avatar: { width: 40, height: 40, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontFamily: F.bodyBold, fontSize: 17, color: C.accentInk },
  ...listStyles,
});
