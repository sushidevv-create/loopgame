// Your clubs, public clubs to join, and start / join-by-invite. Shown in the Clubs tab.
import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { createClub, getMyClubs, joinClub, leaveClub, type Club } from '../lib/api';
import { confirm, notify } from '../lib/dialog';
import { copyInvite, inviteUrl, shareInvite } from '../lib/invite';
import { C, F } from '../lib/theme';
import { ClubCard } from './ClubCard';
import { JoinClubs } from './JoinClubs';
import { Body, Muted } from './ui';
import { useTabBarSpace } from './TabBar';

export function ClubsPanel() {
  const barSpace = useTabBarSpace();
  const [clubs, setClubs] = useState<Club[]>([]);
  const [clubName, setClubName] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [clubBusy, setClubBusy] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadCount, setLoadCount] = useState(0);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setClubs(await getMyClubs());
      setLoadCount((n) => n + 1);
    } catch (e) {
      notify('Couldn’t load your clubs', e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  async function newClub() {
    if (clubName.trim().length < 3) return notify('Name your club', 'At least 3 characters.');
    setClubBusy(true);
    try {
      const c = await createClub(clubName);
      setClubName('');
      await load();
      notify(`${c.name} is ready`, `Share this invite link with your riders:\n${inviteUrl(c.code)}`);
    } catch (e) {
      notify('Couldn’t create the club', e instanceof Error ? e.message : String(e));
    } finally {
      setClubBusy(false);
    }
  }

  async function joinWithCode() {
    // Accept a full invite link or just the code.
    const code = joinCode.trim().split('/').filter(Boolean).pop() ?? '';
    if (!code) return;
    setClubBusy(true);
    try {
      const c = await joinClub(code);
      setJoinCode('');
      await load();
      notify(`Welcome to ${c.name}`);
    } catch (e) {
      notify('Couldn’t join', e instanceof Error ? e.message : String(e));
    } finally {
      setClubBusy(false);
    }
  }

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
      await load();
    } catch (e) {
      notify('Couldn’t leave', e instanceof Error ? e.message : String(e));
    }
  }

  return (
    <ScrollView
      contentContainerStyle={{ padding: 16, paddingBottom: barSpace + 16, gap: 18, maxWidth: 640, width: '100%', alignSelf: 'center' }}
      refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor={C.textSoft} />}
    >
        <View style={{ gap: 10 }}>
          <Body style={st.sectionTitle}>{clubs.length === 1 ? 'Your club' : 'Your clubs'}</Body>
          {clubs.length === 0 ? <Muted>You’re not in a club yet. Join one below or start your own.</Muted> : null}
          {clubs.map((c) => (
            <ClubCard key={c.id} club={c} onInvite={invite} onLeave={leave} onChanged={load} />
          ))}
        </View>

        <JoinClubs refreshKey={loadCount} />

        <View style={{ gap: 10 }}>
          <View style={st.club}>
            <Body style={{ fontFamily: F.bodySemi }}>{clubs.length ? 'Start another club' : 'Start a club'}</Body>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <TextInput
                value={clubName}
                onChangeText={setClubName}
                placeholder="Club name"
                placeholderTextColor={C.muted}
                maxLength={40}
                style={[st.nameInput, { fontSize: 17 }]}
                accessibilityLabel="New club name"
                onSubmitEditing={newClub}
              />
              <Pressable accessibilityRole="button" onPress={newClub} disabled={clubBusy} style={st.smallBtn}>
                <Text style={{ fontFamily: F.bodyBold, color: C.accentInk }}>Create</Text>
              </Pressable>
            </View>
            <Body style={{ fontFamily: F.bodySemi, marginTop: 6 }}>Have an invite link?</Body>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <TextInput
                value={joinCode}
                onChangeText={setJoinCode}
                placeholder="Invite link or code"
                placeholderTextColor={C.muted}
                autoCapitalize="none"
                autoCorrect={false}
                style={[st.nameInput, { fontSize: 17 }]}
                accessibilityLabel="Invite link or code"
                onSubmitEditing={joinWithCode}
              />
              <Pressable accessibilityRole="button" onPress={joinWithCode} disabled={clubBusy} style={[st.smallBtn, { backgroundColor: C.text }]}>
                <Text style={{ fontFamily: F.bodyBold, color: C.accentInk }}>Join</Text>
              </Pressable>
            </View>
          </View>
        </View>
    </ScrollView>
  );
}

const st = StyleSheet.create({
  sectionTitle: { fontFamily: F.bodySemi, fontSize: 13, color: C.textSoft },
  club: { gap: 10, padding: 14, borderRadius: 12, backgroundColor: C.panel, borderWidth: 1, borderColor: C.border },
  nameInput: {
    flex: 1,
    minWidth: 0,
    height: 44,
    borderRadius: 12,
    paddingHorizontal: 12,
    backgroundColor: C.bg,
    borderWidth: 1,
    borderColor: C.border,
    color: C.text,
    fontFamily: F.body,
  },
  smallBtn: { minHeight: 44, paddingHorizontal: 16, borderRadius: 12, backgroundColor: C.action, alignItems: 'center', justifyContent: 'center' },
});
