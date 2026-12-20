// A rider's profile: hero header with Follow, then their activities (if you can see them).
import { Redirect, router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { RefreshControl, ScrollView, StyleSheet, View } from 'react-native';
import { ActivityCard } from '../../components/ActivityCard';
import { BlockIcon, FlagIcon, LockIcon } from '../../components/Icons';
import { Sheet } from '../../components/Sheet';
import { RiderHeader } from '../../components/RiderHeader';
import { Body, Muted } from '../../components/ui';
import { blockRider, followRider, getRider, getRiderActivities, unfollowRider, type FeedItem, type Rider } from '../../lib/api';
import { useUserId } from '../../lib/auth';
import { confirm, notify } from '../../lib/dialog';
import { C, F } from '../../lib/theme';
import { loadTrails, previewTrail } from '../../lib/trails';
import type { LatLng } from '../../lib/types';

export default function RiderScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const me = useUserId();
  const [rider, setRider] = useState<Rider | null>(null);
  const [rides, setRides] = useState<FeedItem[]>([]);
  const [trails, setTrails] = useState<Record<string, LatLng[]>>({});
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [missing, setMissing] = useState(false);
  const [menu, setMenu] = useState(false);

  const load = useCallback(async () => {
    if (!id) return;
    setLoading(true);
    try {
      const who = await getRider(id);
      setRider(who);
      setMissing(!who);
      const list = who?.can_see ? await getRiderActivities(id) : [];
      setRides(list);
      if (id === me) setTrails(await loadTrails(list.map((r) => r.id)));
    } catch (e) {
      notify('Couldn’t load this profile', e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [id, me]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  async function follow() {
    if (!rider) return;
    if (rider.my_status !== 'none') {
      const what = rider.my_status === 'pending' ? 'Cancel your request?' : `Unfollow ${rider.username}?`;
      const note = rider.my_status === 'pending' ? 'You can ask again later.' : rider.is_private ? 'Their profile is private: you’ll need to ask again to see their walks.' : 'Their walks leave your Home feed.';
      if (!(await confirm(what, note, rider.my_status === 'pending' ? 'Cancel request' : 'Unfollow', true))) return;
    }
    setBusy(true);
    try {
      if (rider.my_status === 'none') await followRider(rider.id);
      else await unfollowRider(rider.id);
      await load();
    } catch (e) {
      notify('Couldn’t change follow', e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  }

  async function block() {
    if (!rider) return;
    setMenu(false);
    if (!(await confirm(`Block ${rider.username}?`, 'They can’t follow you or see your walks, and you won’t see theirs. They aren’t told.', 'Block', true))) return;
    try {
      await blockRider(rider.id);
      notify(`${rider.username} is blocked`, 'You can unblock them in You → Stats → Blocked players.');
      if (router.canGoBack()) router.back();
      else router.replace('/');
    } catch (e) {
      notify('Couldn’t block', e instanceof Error ? e.message : String(e));
    }
  }

  function report() {
    if (!rider) return;
    setMenu(false);
    router.push({ pathname: '/report/[id]', params: { id: rider.id, name: rider.username } });
  }

  if (id && me && id === me) return <Redirect href="/profile" />;

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView contentContainerStyle={{ paddingBottom: 40 }} refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor={C.textSoft} />}>
        {rider ? (
          <RiderHeader rider={rider} back busy={busy} onFollow={follow} onMore={() => setMenu(true)} />
        ) : (
          <RiderHeader
            back
            rider={{ id: id ?? '', username: missing ? 'Not found' : ' ', color: C.neutralAvatar, is_private: false, followers: 0, following: 0, activities: 0, my_status: 'self', their_status: 'none' }}
          />
        )}
        <View style={st.page}>
          {rider && !rider.can_see ? (
            <View style={st.closed}>
              <LockIcon size={22} color={C.textSoft} />
              <Body style={{ ...F.bodySemi, textAlign: 'center' }}>This profile is private</Body>
              <Muted style={{ textAlign: 'center', color: C.textSoft }}>
                {rider.my_status === 'pending' ? `You’ve asked to follow ${rider.username}. Their walks show here once they accept.` : `Follow ${rider.username} to see their walks.`}
              </Muted>
            </View>
          ) : null}
          {rider?.can_see && !rides.length && !loading ? <Muted style={{ textAlign: 'center' }}>No activities yet.</Muted> : null}
          {rides.map((r) => (
            <ActivityCard
              key={r.id}
              ride={r}
              rider={{ id: r.user_id, name: r.username, color: r.color }}
              trail={trails[r.id] ?? previewTrail(r.preview)}
              stolen={r.stolen}
              onPress={() => router.push({ pathname: '/activity/[id]', params: { id: r.id } })}
            />
          ))}
        </View>
      </ScrollView>
      {rider ? (
        <Sheet
          open={menu}
          title={rider.username}
          onClose={() => setMenu(false)}
          actions={[
            { icon: <FlagIcon color={C.text} />, title: `Report ${rider.username}`, detail: 'A name, photo or behaviour. They won’t know it was you.', onPress: report },
            { icon: <BlockIcon color={C.danger} />, title: `Block ${rider.username}`, detail: 'They can’t follow you or see your walks. You won’t see theirs.', danger: true, onPress: block },
          ]}
        />
      ) : null}
    </View>
  );
}

const st = StyleSheet.create({
  page: { padding: 16, gap: 14, maxWidth: 640, width: '100%', alignSelf: 'center' },
  closed: { alignItems: 'center', gap: 8, padding: 24, borderRadius: 16, backgroundColor: C.panel, borderWidth: 1, borderColor: C.border },
});
