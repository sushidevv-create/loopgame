// A club's page: cover, name and members; tabs for its Leaderboard, Members, and Invite & settings.
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ClubCard } from '../../components/ClubCard';
import { CloseIcon } from '../../components/Icons';
import { LeaderboardView } from '../../components/LeaderboardView';
import { Body, Display, Muted } from '../../components/ui';
import { getClubMembers, getMyClubs, leaveClub, type Club, type ClubMember } from '../../lib/api';
import { useUserId } from '../../lib/auth';
import { clubColor } from '../../lib/clubColor';
import { confirm, notify } from '../../lib/dialog';
import { copyInvite, inviteUrl, shareInvite } from '../../lib/invite';
import { C, F } from '../../lib/theme';

type Tab = 'board' | 'members' | 'settings';

export default function ClubScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const me = useUserId();
  const [club, setClub] = useState<Club | null | undefined>(undefined);
  const [members, setMembers] = useState<ClubMember[]>([]);
  const [tab, setTab] = useState<Tab>('board');

  const load = useCallback(async () => {
    if (!id) return;
    try {
      const mine = await getMyClubs();
      const c = mine.find((x) => x.id === id) ?? null;
      setClub(c);
      if (c) setMembers(await getClubMembers(c.id));
    } catch (e) {
      notify('Couldn’t load the club', e instanceof Error ? e.message : String(e));
      setClub((c) => c ?? null);
    }
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const close = () => (router.canGoBack() ? router.back() : router.replace('/clubs'));

  async function invite(c: Club) {
    try {
      const how = await shareInvite(c.name, c.code);
      if (how === 'copied') notify('Invite link copied', `Paste it in your club chat:\n${inviteUrl(c.code)}`);
    } catch {
      await copyInvite(c.code);
      notify('Invite link copied', inviteUrl(c.code));
    }
  }

  async function leave(c: Club) {
    if (!(await confirm(`Leave ${c.name}?`, 'You can rejoin later with the invite link.', 'Leave', true))) return;
    try {
      await leaveClub(c.id);
      close();
    } catch (e) {
      notify('Couldn’t leave', e instanceof Error ? e.message : String(e));
    }
  }

  const tabs: [Tab, string][] = [
    ['board', 'Leaderboard'],
    ['members', 'Members'],
    ['settings', club?.role === 'owner' ? `Settings${club.requests ? ` (${club.requests})` : ''}` : 'Invite'],
  ];

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: C.bg }}>
      <View style={[st.cover, { backgroundColor: club ? clubColor(club.id) : C.panel }]}>
        <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={close} style={st.close}>
          <CloseIcon size={20} color={C.text} />
        </Pressable>
      </View>
      <View style={st.head}>
        <View style={[st.logo, { borderColor: C.bg }]}>
          <Text style={st.logoText}>{club?.name.charAt(0).toUpperCase() ?? '·'}</Text>
        </View>
        {club === null ? <Muted>This club isn’t available. You may have left it.</Muted> : null}
        {club ? (
          <>
            <Display style={{ fontSize: 26 }} numberOfLines={2}>
              {club.name}
            </Display>
            <Muted>
              {club.members} rider{club.members === 1 ? '' : 's'}
              {club.is_public ? ', public' : ', invite only'}
              {club.role === 'owner' ? ', you own it' : ''}
            </Muted>
          </>
        ) : null}
        <View style={st.tabs} accessibilityRole="tablist">
          {tabs.map(([tid, label]) => {
            const on = tab === tid;
            return (
              <Pressable key={tid} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => setTab(tid)} style={[st.tab, on && st.tabOn]}>
                <Text style={[st.tabText, on && st.tabTextOn]} numberOfLines={1}>
                  {label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </View>

      {club && tab === 'board' ? <LeaderboardView clubId={club.id} /> : null}

      {club && tab === 'members' ? (
        <ScrollView contentContainerStyle={st.body}>
          {members.map((m) => (
            <View key={m.user_id} style={st.member}>
              <View style={[st.avatar, { backgroundColor: m.color }]}>
                <Text style={st.avatarText}>{m.username.charAt(0).toUpperCase()}</Text>
              </View>
              <Body style={{ flex: 1, fontFamily: F.bodySemi }} numberOfLines={1}>
                {m.user_id === me ? 'You' : m.username}
              </Body>
              {m.role === 'owner' ? <Muted>Owner</Muted> : null}
            </View>
          ))}
        </ScrollView>
      ) : null}

      {club && tab === 'settings' ? (
        <ScrollView contentContainerStyle={st.body}>
          <ClubCard club={club} onInvite={invite} onLeave={leave} onChanged={load} />
        </ScrollView>
      ) : null}
    </SafeAreaView>
  );
}

const st = StyleSheet.create({
  cover: { height: 96, paddingHorizontal: 16, paddingTop: 8 },
  close: { width: 44, height: 44, borderRadius: 22, backgroundColor: 'rgba(14,17,22,0.75)', alignItems: 'center', justifyContent: 'center' },
  head: { paddingHorizontal: 16, gap: 6, marginTop: -32, maxWidth: 640, width: '100%', alignSelf: 'center' },
  logo: { width: 64, height: 64, borderRadius: 14, backgroundColor: C.panel, borderWidth: 3, alignItems: 'center', justifyContent: 'center' },
  logoText: { fontFamily: F.display, fontSize: 28, color: C.accent },
  tabs: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: C.border, marginTop: 8 },
  tab: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderBottomWidth: 2, borderBottomColor: 'transparent', marginBottom: -1 },
  tabOn: { borderBottomColor: C.accent },
  tabText: { fontFamily: F.bodySemi, fontSize: 15, color: C.muted },
  tabTextOn: { color: C.text },
  body: { padding: 16, gap: 4, maxWidth: 640, width: '100%', alignSelf: 'center' },
  member: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, borderBottomWidth: 1, borderBottomColor: C.border },
  avatar: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontFamily: F.display, fontSize: 15, color: C.accentInk },
});
