import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import Constants from 'expo-constants';
import { Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Body, Button, Display, Muted } from '../../components/ui';
import {
  createClub,
  getMyClubs,
  getMyStats,
  getProfile,
  getRecentRides,
  joinClub,
  leaveClub,
  sendFeedback,
  updateProfile,
  type Club,
  type MyStats,
  type Profile,
  type RideRow,
} from '../../lib/api';
import { signOutOrReset, useAuth, useUserId } from '../../lib/auth';
import { DEMO } from '../../lib/demo/flag';
import { SPORT_LABEL, useSport } from '../../lib/sport';
import { SportSwitch } from '../../components/SportSwitch';
import { BikeIcon, FootIcon } from '../../components/Icons';
import { InstallCard } from '../../components/InstallCard';
import { confirm, notify } from '../../lib/dialog';
import { copyInvite, inviteUrl, shareInvite } from '../../lib/invite';
import { formatDuration, km, rideDateLabel } from '../../lib/geo';
import { C, F, PALETTE } from '../../lib/theme';

export default function ProfileScreen() {
  const me = useUserId();
  const auth = useAuth();
  const [profile, setProfile] = useState<Profile | null>(null);
  const [clubs, setClubs] = useState<Club[]>([]);
  const [clubName, setClubName] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [clubBusy, setClubBusy] = useState(false);
  const [fbKind, setFbKind] = useState<'bug' | 'idea'>('idea');
  const [fbText, setFbText] = useState('');
  const [fbBusy, setFbBusy] = useState(false);
  const { sport } = useSport();
  const [stats, setStats] = useState<MyStats | null>(null);
  const [rides, setRides] = useState<RideRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState('');

  const load = useCallback(async () => {
    if (!me) return;
    setLoading(true);
    try {
      const [p, s, r, c] = await Promise.all([getProfile(me), getMyStats(sport), getRecentRides(me), getMyClubs()]);
      setProfile(p);
      setStats(s);
      setRides(r);
      setClubs(c);
    } catch (e) {
      notify('Could not load your profile', e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [me, sport]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  async function pickColor(hex: string) {
    if (!me || !profile) return;
    const before = profile.color;
    setProfile({ ...profile, color: hex });
    try {
      await updateProfile(me, { color: hex });
      auth.setProfile({ ...profile, color: hex });
    } catch (e) {
      setProfile({ ...profile, color: before });
      notify('Could not change colour', e instanceof Error ? e.message : String(e));
    }
  }

  async function saveName() {
    if (!me || !profile) return;
    const n = name.trim();
    try {
      await updateProfile(me, { username: n });
      setProfile({ ...profile, username: n });
      auth.setProfile({ ...profile, username: n });
      setEditing(false);
    } catch (e) {
      notify('Could not change name', e instanceof Error ? e.message : String(e));
    }
  }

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

  async function submitFeedback() {
    if (fbText.trim().length < 3) return notify('Tell us a bit more', 'A sentence or two is perfect.');
    setFbBusy(true);
    try {
      await sendFeedback(fbText.trim(), {
        kind: fbKind,
        screen: 'profile',
        platform: Platform.OS,
        appVersion: Constants.expoConfig?.version ?? 'dev',
        userAgent: Platform.OS === 'web' && typeof navigator !== 'undefined' ? navigator.userAgent : undefined,
      });
      setFbText('');
      notify('Thanks!', 'Your feedback goes straight to the build queue.');
    } catch (e) {
      notify('Couldn’t send', e instanceof Error ? e.message : String(e));
    } finally {
      setFbBusy(false);
    }
  }

  const color = profile?.color ?? C.accent;

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView
        contentContainerStyle={{ padding: 16, gap: 18, maxWidth: 640, width: '100%', alignSelf: 'center' }}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor={C.accent} />}
      >
        <View style={st.header}>
          <View style={[st.avatar, { backgroundColor: color }]}>
            <Text style={st.avatarText}>{(profile?.username ?? '?').charAt(0).toUpperCase()}</Text>
          </View>
          <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
            {editing ? (
              <View style={{ flexDirection: 'row', gap: 8, alignItems: 'center' }}>
                <TextInput
                  value={name}
                  onChangeText={setName}
                  autoFocus
                  autoCapitalize="none"
                  maxLength={20}
                  style={st.nameInput}
                  accessibilityLabel="Rider name"
                  onSubmitEditing={saveName}
                />
                <Pressable accessibilityRole="button" onPress={saveName} style={st.smallBtn}>
                  <Text style={{ fontFamily: F.bodyBold, color: C.accentInk }}>Save</Text>
                </Pressable>
              </View>
            ) : (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Edit rider name"
                onPress={() => {
                  setName(profile?.username ?? '');
                  setEditing(true);
                }}
              >
                <Display style={{ fontSize: 24 }} numberOfLines={1}>
                  {profile?.username ?? '…'}
                </Display>
                <Muted>Tap to change your rider name</Muted>
              </Pressable>
            )}
          </View>
        </View>

        <SportSwitch />
        <View style={st.grid}>
          <StatCard label="Season points" value={String(stats?.season_points ?? 0)} color={color} />
          <StatCard label="Season rank" value={stats?.season_rank ? `#${stats.season_rank}` : '—'} />
          <StatCard label={`${SPORT_LABEL[sport]} distance this season`} value={km(stats?.season_distance_m ?? 0)} unit=" km" />
          <StatCard label="Hexes captured" value={String(stats?.season_hexes ?? 0)} />
        </View>

        <View style={{ gap: 10 }}>
          <Body style={st.sectionTitle}>{clubs.length === 1 ? 'Your club' : 'Your clubs'}</Body>
          {clubs.map((c) => (
            <View key={c.id} style={st.club}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Display style={{ fontSize: 18 }} numberOfLines={1}>
                    {c.name}
                  </Display>
                  <Muted>
                    {c.members} rider{c.members === 1 ? '' : 's'}
                    {c.role === 'owner' ? ' · you created it' : ''}
                  </Muted>
                </View>
                <Pressable accessibilityRole="button" accessibilityLabel={`Leave ${c.name}`} onPress={() => leave(c)} style={st.linkBtn}>
                  <Muted style={{ fontSize: 13 }}>Leave</Muted>
                </Pressable>
              </View>
              <Button label="Invite riders" onPress={() => invite(c)} style={{ height: 46 }} />
              <Muted numberOfLines={1}>{inviteUrl(c.code)}</Muted>
              {DEMO ? <Muted style={{ fontSize: 12 }}>Demo: invite links only work on this phone.</Muted> : null}
            </View>
          ))}
          <View style={st.club}>
            <Body style={{ fontFamily: F.bodySemi }}>{clubs.length ? 'Start another club' : 'Start a club'}</Body>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <TextInput
                value={clubName}
                onChangeText={setClubName}
                placeholder="Club name"
                placeholderTextColor={C.muted}
                maxLength={40}
                style={[st.nameInput, { fontSize: 15 }]}
                accessibilityLabel="New club name"
                onSubmitEditing={newClub}
              />
              <Pressable accessibilityRole="button" onPress={newClub} disabled={clubBusy} style={st.smallBtn}>
                <Text style={{ fontFamily: F.bodyBold, color: C.accentInk }}>Create</Text>
              </Pressable>
            </View>
            <Body style={{ fontFamily: F.bodySemi, marginTop: 6 }}>Join with an invite</Body>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <TextInput
                value={joinCode}
                onChangeText={setJoinCode}
                placeholder="Invite link or code"
                placeholderTextColor={C.muted}
                autoCapitalize="none"
                autoCorrect={false}
                style={[st.nameInput, { fontSize: 15 }]}
                accessibilityLabel="Invite link or code"
                onSubmitEditing={joinWithCode}
              />
              <Pressable accessibilityRole="button" onPress={joinWithCode} disabled={clubBusy} style={[st.smallBtn, { backgroundColor: C.text }]}>
                <Text style={{ fontFamily: F.bodyBold, color: C.accentInk }}>Join</Text>
              </Pressable>
            </View>
          </View>
        </View>

        <View style={{ gap: 10 }}>
          <Body style={st.sectionTitle}>Your territory colour</Body>
          <View style={{ flexDirection: 'row', gap: 10, flexWrap: 'wrap' }}>
            {PALETTE.map((p) => {
              const on = p.hex.toLowerCase() === color.toLowerCase();
              return (
                <Pressable
                  key={p.hex}
                  accessibilityRole="button"
                  accessibilityLabel={`${p.name} territory colour`}
                  accessibilityState={{ selected: on }}
                  onPress={() => pickColor(p.hex)}
                  style={[st.swatch, { backgroundColor: p.hex }, on && st.swatchOn]}
                />
              );
            })}
          </View>
        </View>

        <View style={{ gap: 8 }}>
          <Body style={st.sectionTitle}>Recent activity</Body>
          {rides.length === 0 ? <Muted>Nothing yet. Start from the map.</Muted> : null}
          {rides.map((r) => {
            const ms = r.ended_at ? new Date(r.ended_at).getTime() - new Date(r.started_at).getTime() : 0;
            return (
              <View key={r.id} style={st.ride}>
                {r.sport === 'foot' ? <FootIcon size={20} color={C.textSoft} /> : <BikeIcon size={20} color={C.textSoft} />}
                <View style={{ flex: 1 }}>
                  <Body style={{ fontFamily: F.bodySemi, fontSize: 15 }}>
                    {rideDateLabel(r.started_at)} · {km(r.distance_m)} km
                  </Body>
                  <Muted>
                    {r.status === 'active' ? 'In progress' : formatDuration(ms)} · {r.loops_closed} loop
                    {r.loops_closed === 1 ? '' : 's'} closed{r.source === 'import' ? ' · imported' : ''}
                  </Muted>
                </View>
                <Display style={{ color, fontSize: 15 }}>+{r.hexes_captured} hexes</Display>
              </View>
            );
          })}
        </View>

        <View style={st.club}>
          <Body style={{ fontFamily: F.bodySemi }}>Send feedback</Body>
          <Muted style={{ color: C.textSoft }}>Found a bug or have an idea? It goes straight to the build queue.</Muted>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {(['bug', 'idea'] as const).map((k) => (
              <Pressable
                key={k}
                accessibilityRole="button"
                accessibilityState={{ selected: fbKind === k }}
                onPress={() => setFbKind(k)}
                style={[st.kind, fbKind === k && st.kindOn]}
              >
                <Text style={{ fontFamily: F.bodySemi, color: fbKind === k ? C.accentInk : C.textSoft }}>{k === 'bug' ? 'Something’s wrong' : 'Idea'}</Text>
              </Pressable>
            ))}
          </View>
          <TextInput
            value={fbText}
            onChangeText={setFbText}
            placeholder={fbKind === 'bug' ? 'What happened, and what did you expect?' : 'What would make LOOP better?'}
            placeholderTextColor={C.muted}
            multiline
            maxLength={2000}
            style={[st.nameInput, { height: undefined, minHeight: 96, paddingTop: 12, textAlignVertical: 'top', fontSize: 15 }]}
            accessibilityLabel="Feedback"
          />
          <Button label="Send" onPress={submitFeedback} busy={fbBusy} style={{ height: 46 }} />
        </View>

        <InstallCard />

        {DEMO ? (
          <Muted style={{ fontSize: 12, color: C.textSoft }}>
            Demo mode: your rivals are computer riders, and everything is saved on this phone only.
          </Muted>
        ) : null}
        <Button
          label={DEMO ? 'Start demo over' : 'Sign out'}
          variant="secondary"
          onPress={async () => {
            if (!DEMO || (await confirm('Start the demo over?', 'Your name, territory, rides and clubs on this phone will be cleared.', 'Start over', true))) signOutOrReset();
          }}
          style={{ marginTop: 8 }}
        />
      </ScrollView>
    </SafeAreaView>
  );
}

function StatCard({ label, value, unit, color }: { label: string; value: string; unit?: string; color?: string }) {
  return (
    <View style={st.stat}>
      <Muted>{label}</Muted>
      <Display style={{ fontSize: 26, color: color ?? C.text }}>
        {value}
        {unit ? <Text style={{ fontSize: 14, fontFamily: F.bodyMedium, color: C.muted }}>{unit}</Text> : null}
      </Display>
    </View>
  );
}

const st = StyleSheet.create({
  header: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  avatar: { width: 68, height: 68, borderRadius: 34, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontFamily: F.display, fontSize: 28, color: C.accentInk },
  nameInput: {
    flex: 1,
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.panel,
    color: C.text,
    paddingHorizontal: 12,
    fontFamily: F.bodySemi,
    fontSize: 16,
  },
  smallBtn: { height: 44, paddingHorizontal: 14, borderRadius: 12, backgroundColor: C.accent, justifyContent: 'center' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  stat: {
    flexBasis: '47%',
    flexGrow: 1,
    padding: 14,
    borderRadius: 16,
    backgroundColor: C.panel,
    borderWidth: 1,
    borderColor: C.border,
  },
  sectionTitle: { fontFamily: F.bodySemi, fontSize: 13, color: C.textSoft },
  club: { gap: 10, padding: 14, borderRadius: 16, backgroundColor: C.panel, borderWidth: 1, borderColor: C.border },
  kind: { flex: 1, minHeight: 44, borderRadius: 12, borderWidth: 1, borderColor: C.border, alignItems: 'center', justifyContent: 'center' },
  kindOn: { backgroundColor: C.accent, borderColor: C.accent },
  linkBtn: { minHeight: 44, minWidth: 44, justifyContent: 'center', alignItems: 'flex-end' },
  swatch: { width: 44, height: 44, borderRadius: 22, borderWidth: 3, borderColor: 'transparent' },
  swatchOn: { borderColor: C.bg, outlineColor: C.text, outlineWidth: 2, outlineOffset: 2 },
  ride: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 14,
    backgroundColor: C.panel,
    borderWidth: 1,
    borderColor: C.border,
  },
});
