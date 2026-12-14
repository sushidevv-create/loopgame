// One of your clubs on the Profile screen. Owners can open "Manage": list the club publicly,
// answer join requests, rename it, make a new invite link and remove members.
import { useCallback, useState } from 'react';
import { Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import {
  answerJoinRequest,
  getClubMembers,
  getJoinRequests,
  removeClubMember,
  renameClub,
  resetClubCode,
  setClubPublic,
  type Club,
  type ClubMember,
  type JoinRequest,
} from '../lib/api';
import { confirm, notify } from '../lib/dialog';
import { inviteUrl } from '../lib/invite';
import { clubColor } from '../lib/clubColor';
import { router } from 'expo-router';
import { C, F } from '../lib/theme';
import { Body, Button, Display, Muted } from './ui';

type Props = {
  club: Club;
  onInvite: (c: Club) => void;
  onLeave: (c: Club) => void;
  /** Reload the club list after a change (name, members, requests). */
  onChanged: () => void;
};

const errText = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function ClubCard({ club, onInvite, onLeave, onChanged }: Props) {
  const owner = club.role === 'owner';
  const [open, setOpen] = useState(false);
  const [requests, setRequests] = useState<JoinRequest[]>([]);
  const [members, setMembers] = useState<ClubMember[]>([]);
  const [name, setName] = useState(club.name);
  const [busy, setBusy] = useState(false);

  const loadManage = useCallback(async () => {
    try {
      const [r, m] = await Promise.all([getJoinRequests(club.id), getClubMembers(club.id)]);
      setRequests(r);
      setMembers(m);
    } catch (e) {
      notify('Couldn’t load the club', errText(e));
    }
  }, [club.id]);

  async function run(action: () => Promise<unknown>, failTitle: string) {
    setBusy(true);
    try {
      await action();
      await loadManage();
      onChanged();
    } catch (e) {
      notify(failTitle, errText(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <View style={st.card}>
      <View style={[st.strip, { backgroundColor: clubColor(club.id) }]} />
      <View style={st.row}>
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={`Open ${club.name}`}
          onPress={() => router.push({ pathname: '/club/[id]', params: { id: club.id } })}
          style={{ flex: 1, minWidth: 0, minHeight: 44, justifyContent: 'center' }}
        >
          <Display style={{ fontSize: 18 }} numberOfLines={1}>
            {club.name}
          </Display>
          <Muted>
            {club.members} rider{club.members === 1 ? '' : 's'}
            {owner ? ', created by you' : ''}
            {club.is_public ? ', listed publicly' : ''}
          </Muted>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityLabel={`Leave ${club.name}`} onPress={() => onLeave(club)} style={st.linkBtn}>
          <Muted style={{ fontSize: 13 }}>Leave</Muted>
        </Pressable>
      </View>

      <Button label="Invite riders" onPress={() => onInvite(club)} style={{ height: 46 }} />
      <Muted numberOfLines={1}>{inviteUrl(club.code)}</Muted>

      {owner ? (
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ expanded: open }}
          accessibilityLabel={`Manage ${club.name}`}
          onPress={() => {
            if (!open) loadManage();
            setOpen(!open);
          }}
          style={st.manageBtn}
        >
          <Body style={{ fontFamily: F.bodySemi, fontSize: 14 }}>{open ? 'Hide settings' : 'Manage club'}</Body>
          {club.requests > 0 ? (
            <View style={st.badge}>
              <Text style={st.badgeText}>
                {club.requests} request{club.requests === 1 ? '' : 's'}
              </Text>
            </View>
          ) : null}
        </Pressable>
      ) : null}

      {owner && open ? (
        <View style={{ gap: 14 }}>
          <View style={st.row}>
            <View style={{ flex: 1 }}>
              <Body style={{ fontFamily: F.bodySemi, fontSize: 15 }}>List publicly</Body>
              <Muted>Riders can find {club.name} and ask to join. You decide who gets in.</Muted>
            </View>
            <Switch
              value={club.is_public}
              disabled={busy}
              onValueChange={(v) => run(() => setClubPublic(club.id, v), 'Couldn’t change that')}
              trackColor={{ true: C.accent, false: C.border }}
              thumbColor={C.text}
              accessibilityLabel="List this club publicly"
            />
          </View>

          {club.is_public || requests.length ? (
            <View style={{ gap: 8 }}>
              <Body style={st.sub}>Waiting to join</Body>
              {requests.length === 0 ? <Muted>No requests right now.</Muted> : null}
              {requests.map((r) => (
                <View key={r.user_id} style={st.row}>
                  <View style={[st.dot, { backgroundColor: r.color }]} />
                  <Body style={{ flex: 1, fontSize: 15 }} numberOfLines={1}>
                    {r.username}
                  </Body>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Decline ${r.username}`}
                    disabled={busy}
                    onPress={() => run(() => answerJoinRequest(club.id, r.user_id, false), 'Couldn’t decline')}
                    style={[st.pill, st.pillGhost]}
                  >
                    <Text style={st.pillGhostText}>Decline</Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Accept ${r.username}`}
                    disabled={busy}
                    onPress={() => run(() => answerJoinRequest(club.id, r.user_id, true), 'Couldn’t accept')}
                    style={st.pill}
                  >
                    <Text style={st.pillText}>Accept</Text>
                  </Pressable>
                </View>
              ))}
            </View>
          ) : null}

          <View style={{ gap: 8 }}>
            <Body style={st.sub}>Club name</Body>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <TextInput
                value={name}
                onChangeText={setName}
                maxLength={40}
                style={st.input}
                placeholderTextColor={C.muted}
                accessibilityLabel="Club name"
              />
              <Pressable
                accessibilityRole="button"
                disabled={busy || name.trim() === club.name}
                onPress={() => run(() => renameClub(club.id, name), 'Couldn’t rename')}
                style={[st.pill, { height: 44, opacity: name.trim() === club.name ? 0.5 : 1 }]}
              >
                <Text style={st.pillText}>Save</Text>
              </Pressable>
            </View>
          </View>

          <View style={{ gap: 8 }}>
            <Body style={st.sub}>Members</Body>
            {members.map((m) => (
              <View key={m.user_id} style={st.row}>
                <View style={[st.dot, { backgroundColor: m.color }]} />
                <Body style={{ flex: 1, fontSize: 15 }} numberOfLines={1}>
                  {m.username}
                  {m.role === 'owner' ? <Text style={{ color: C.muted }}> (owner)</Text> : null}
                </Body>
                {m.role === 'owner' ? null : (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={`Remove ${m.username}`}
                    disabled={busy}
                    onPress={async () => {
                      if (await confirm(`Remove ${m.username}?`, `They leave ${club.name}. They can ask to join again.`, 'Remove', true))
                        run(() => removeClubMember(club.id, m.user_id), 'Couldn’t remove');
                    }}
                    style={st.linkBtn}
                  >
                    <Muted style={{ fontSize: 13 }}>Remove</Muted>
                  </Pressable>
                )}
              </View>
            ))}
          </View>

          <Pressable
            accessibilityRole="button"
            disabled={busy}
            onPress={async () => {
              if (await confirm('Make a new invite link?', 'The old link stops working. Share the new one with your riders.', 'New link'))
                run(() => resetClubCode(club.id), 'Couldn’t make a new link');
            }}
            style={st.linkBtn}
          >
            <Body style={{ fontSize: 14, color: C.textSoft }}>Make a new invite link</Body>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}

const st = StyleSheet.create({
  card: { backgroundColor: C.panel, borderRadius: 12, padding: 14, paddingTop: 0, gap: 10, borderWidth: 1, borderColor: C.border, overflow: 'hidden' },
  strip: { height: 8, marginHorizontal: -14, marginBottom: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  linkBtn: { minHeight: 44, minWidth: 44, justifyContent: 'center', paddingHorizontal: 6 },
  manageBtn: { minHeight: 44, flexDirection: 'row', alignItems: 'center', gap: 8 },
  badge: { backgroundColor: C.accent, borderRadius: 10, paddingHorizontal: 8, paddingVertical: 2 },
  badgeText: { fontFamily: F.bodyBold, fontSize: 12, color: C.accentInk },
  sub: { fontFamily: F.bodySemi, fontSize: 13, color: C.textSoft },
  dot: { width: 14, height: 14, borderRadius: 7 },
  pill: { minHeight: 44, paddingHorizontal: 14, borderRadius: 12, backgroundColor: C.accent, alignItems: 'center', justifyContent: 'center' },
  pillText: { fontFamily: F.bodyBold, color: C.accentInk, fontSize: 14 },
  pillGhost: { backgroundColor: 'transparent', borderWidth: 1, borderColor: C.border },
  pillGhostText: { fontFamily: F.bodySemi, color: C.text, fontSize: 14 },
  input: {
    flex: 1,
    height: 44,
    borderRadius: 12,
    paddingHorizontal: 12,
    backgroundColor: C.bg,
    borderWidth: 1,
    borderColor: C.border,
    color: C.text,
    fontFamily: F.body,
    fontSize: 15,
  },
});
