// Followers, Following and (on your own profile) follow requests.
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { BackIcon } from '../components/Icons';
import { listStyles, RiderListItem } from '../components/RiderListItem';
import { Body, Display } from '../components/ui';
import { answerFollowRequest, getFollowRequests, getFollows, removeFollower, type RiderRow } from '../lib/api';
import { useUserId } from '../lib/auth';
import { confirm, notify } from '../lib/dialog';
import { C, F } from '../lib/theme';

type Tab = 'followers' | 'following' | 'requests';

export default function FollowsScreen() {
  const params = useLocalSearchParams<{ user?: string; tab?: Tab }>();
  const me = useUserId();
  const user = params.user || me || '';
  const mine = user === me;
  const [tab, setTab] = useState<Tab>(params.tab === 'requests' && !mine ? 'followers' : (params.tab ?? 'followers'));
  const [rows, setRows] = useState<(RiderRow & { sub?: string })[]>([]);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    try {
      if (tab === 'requests') {
        const reqs = await getFollowRequests();
        setRows(reqs.map((r) => ({ id: r.id, username: r.username, color: r.color, my_status: 'none' as const, sub: 'Wants to follow you' })));
      } else {
        setRows(await getFollows(user, tab));
      }
    } catch (e) {
      notify('Couldn’t load the list', e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [user, tab]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  async function answer(id: string, accept: boolean) {
    try {
      await answerFollowRequest(id, accept);
      setRows((r) => r.filter((x) => x.id !== id));
    } catch (e) {
      notify('Couldn’t answer the request', e instanceof Error ? e.message : String(e));
    }
  }

  async function remove(r: RiderRow) {
    if (!(await confirm(`Remove ${r.username}?`, 'They stop seeing your rides. They won’t be told.', 'Remove', true))) return;
    try {
      await removeFollower(r.id);
      setRows((x) => x.filter((y) => y.id !== r.id));
    } catch (e) {
      notify('Couldn’t remove follower', e instanceof Error ? e.message : String(e));
    }
  }

  const tabs: [Tab, string][] = [
    ['followers', 'Followers'],
    ['following', 'Following'],
    ...(mine ? ([['requests', 'Requests']] as [Tab, string][]) : []),
  ];

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: C.bg }}>
      <View style={st.head}>
        <Pressable accessibilityRole="button" accessibilityLabel="Back" onPress={() => (router.canGoBack() ? router.back() : router.replace('/profile'))} style={st.back}>
          <BackIcon color={C.text} />
        </Pressable>
        <Display style={{ fontSize: 22 }}>{mine ? 'Your people' : 'People'}</Display>
      </View>
      <View style={st.tabs} accessibilityRole="tablist">
        {tabs.map(([id, label]) => {
          const on = tab === id;
          return (
            <Pressable key={id} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => setTab(id)} style={[st.tab, on && st.tabOn]}>
              <Text style={[st.tabText, on && { color: C.text }]}>{label}</Text>
            </Pressable>
          );
        })}
      </View>
      <FlatList
        data={rows}
        keyExtractor={(r) => r.id}
        contentContainerStyle={st.list}
        ListEmptyComponent={
          loading ? undefined : (
            <View style={{ alignItems: 'center', gap: 6, marginTop: 40 }}>
              <Body style={{ color: C.textSoft, textAlign: 'center' }}>
                {tab === 'requests' ? 'No requests waiting.' : tab === 'followers' ? 'No followers yet.' : 'Not following anyone yet.'}
              </Body>
              {mine && tab !== 'requests' ? (
                <Pressable accessibilityRole="button" onPress={() => router.push('/search')} style={{ minHeight: 44, justifyContent: 'center' }}>
                  <Text style={{ color: C.text, fontFamily: F.bodySemi, fontSize: 17, textDecorationLine: 'underline' }}>Find riders</Text>
                </Pressable>
              ) : null}
            </View>
          )
        }
        renderItem={({ item }) => (
          <RiderListItem
            rider={item}
            sub={item.sub}
            actions={
              tab === 'requests' ? (
                <View style={{ flexDirection: 'row', gap: 8 }}>
                  <Pressable accessibilityRole="button" accessibilityLabel={`Accept ${item.username}`} onPress={() => answer(item.id, true)} style={[listStyles.btn, { minWidth: 80 }]}>
                    <Text style={listStyles.btnText}>Accept</Text>
                  </Pressable>
                  <Pressable accessibilityRole="button" accessibilityLabel={`Decline ${item.username}`} onPress={() => answer(item.id, false)} style={[listStyles.btn, listStyles.btnQuiet, { minWidth: 80 }]}>
                    <Text style={[listStyles.btnText, { color: C.text }]}>Decline</Text>
                  </Pressable>
                </View>
              ) : mine && tab === 'followers' ? (
                <Pressable accessibilityRole="button" accessibilityLabel={`Remove ${item.username}`} onPress={() => remove(item)} style={[listStyles.btn, listStyles.btnQuiet]}>
                  <Text style={[listStyles.btnText, { color: C.text }]}>Remove</Text>
                </Pressable>
              ) : undefined
            }
          />
        )}
      />
    </SafeAreaView>
  );
}

const st = StyleSheet.create({
  head: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16, paddingTop: 8, maxWidth: 640, width: '100%', alignSelf: 'center' },
  back: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center', backgroundColor: C.panel, borderWidth: 1, borderColor: C.border },
  tabs: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: C.border, marginTop: 12, paddingHorizontal: 16, maxWidth: 640, width: '100%', alignSelf: 'center' },
  tab: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderBottomWidth: 2, borderBottomColor: 'transparent', marginBottom: -1 },
  tabOn: { borderBottomColor: C.text },
  tabText: { fontFamily: F.bodySemi, fontSize: 17, color: C.muted },
  list: { paddingHorizontal: 16, paddingBottom: 40, maxWidth: 640, width: '100%', alignSelf: 'center' },
});
