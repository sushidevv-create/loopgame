// You: profile hero with followers and following, season totals, then tabs for Activities,
// My grid (today's territory) and Stats (season numbers, colour, privacy, settings).
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { ActivityCard } from '../../components/ActivityCard';
import { GameMap } from '../../components/GameMap';
import type { GameMapHandle } from '../../components/GameMap.types';
import { InstallCard } from '../../components/InstallCard';
import { SportSwitch } from '../../components/SportSwitch';
import { Body, Button, Display, Muted } from '../../components/ui';
import { useHexes } from '../../hooks/useHexes';
import {
  getFollowRequests,
  getMyFollowCode,
  getMyStats,
  getMyToday,
  getProfile,
  getRecentRides,
  getRider,
  resetFollowCode,
  setPrivate,
  updateProfile,
  type MyStats,
  type Profile,
  type RideRow,
  type Rider,
} from '../../lib/api';
import { RiderHeader } from '../../components/RiderHeader';
import { inviteUrl, shareProfile } from '../../lib/invite';
import { signOutOrReset, useAuth, useUserId } from '../../lib/auth';
import { DEMO, DEMO_FALLBACK } from '../../lib/demo/flag';
import { confirm as ask, notify } from '../../lib/dialog';
import { km } from '../../lib/geo';
import { currentPosition } from '../../lib/location';
import { SPORT_LABEL, useSport } from '../../lib/sport';
import { C, F, PALETTE } from '../../lib/theme';
import { loadTrails } from '../../lib/trails';
import { regionAround, WORLD, type LatLng, type MapRegion } from '../../lib/types';
import { useTabBarSpace } from '../../components/TabBar';

type Tab = 'activities' | 'grid' | 'stats';
const TABS: [Tab, string][] = [
  ['activities', 'Activities'],
  ['grid', 'My grid'],
  ['stats', 'Stats'],
];

export default function YouScreen() {
  const barSpace = useTabBarSpace();
  const me = useUserId();
  const auth = useAuth();
  const { sport } = useSport();
  const [tab, setTab] = useState<Tab>('activities');
  const [profile, setProfile] = useState<Profile | null>(null);
  const [stats, setStats] = useState<MyStats | null>(null);
  const [rides, setRides] = useState<RideRow[]>([]);
  const [trails, setTrails] = useState<Record<string, LatLng[]>>({});
  const [rider, setRider] = useState<Rider | null>(null);
  const [requests, setRequests] = useState(0);
  const [code, setCode] = useState<string | null>(null);
  const [sharing, setSharing] = useState(false);
  const [loading, setLoading] = useState(false);
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState('');

  const load = useCallback(async () => {
    if (!me) return;
    setLoading(true);
    try {
      const [p, s, r, who, reqs] = await Promise.all([getProfile(me), getMyStats(sport), getRecentRides(me), getRider(me), getFollowRequests()]);
      setProfile(p);
      setStats(s);
      setRides(r);
      setRider(who);
      setRequests(reqs.length);
      setTrails(await loadTrails(r.map((x) => x.id)));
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

  async function share() {
    if (!profile) return;
    setSharing(true);
    try {
      const c = code ?? (await getMyFollowCode());
      setCode(c);
      if ((await shareProfile(profile.username, c)) === 'copied') notify('Link copied', 'Anyone who opens it follows you. Send it to your riding friends.');
    } catch (e) {
      notify('Couldn’t share your profile', e instanceof Error ? e.message : String(e));
    } finally {
      setSharing(false);
    }
  }

  async function newLink() {
    if (!(await ask('Make a new link?', 'Your old link stops working. People who already follow you stay.', 'New link'))) return;
    try {
      setCode(await resetFollowCode());
    } catch (e) {
      notify('Couldn’t make a new link', e instanceof Error ? e.message : String(e));
    }
  }

  async function togglePrivate(next: boolean) {
    if (!rider) return;
    if (!next && requests && !(await ask('Make your profile public?', `Anyone can follow you and see your rides. The ${requests} waiting request${requests === 1 ? '' : 's'} will be accepted.`, 'Make public'))) return;
    const before = rider;
    setRider({ ...rider, is_private: next });
    try {
      await setPrivate(next);
      load();
    } catch (e) {
      setRider(before);
      notify('Couldn’t change privacy', e instanceof Error ? e.message : String(e));
    }
  }

  const color = profile?.color ?? C.accent;
  const card = { name: profile?.username ?? 'You', color };

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView
        contentContainerStyle={{ paddingBottom: barSpace + 16 }}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor={C.textSoft} />}
      >
        {rider && profile ? (
          <RiderHeader
            self
            rider={{ ...rider, username: profile.username, color }}
            busy={sharing}
            onShare={share}
            nameSlot={
              editing ? (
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
                    setName(profile.username);
                    setEditing(true);
                  }}
                  style={{ alignItems: 'center' }}
                >
                  <Display style={{ fontSize: 26 }} numberOfLines={1}>
                    {profile.username}
                  </Display>
                  <Muted>{rider.is_private ? 'Private profile' : 'Public profile'}, tap your name to change it</Muted>
                </Pressable>
              )
            }
          />
        ) : (
          <View style={{ height: 300 }} />
        )}

        <View style={st.page}>
        {requests ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push({ pathname: '/follows', params: { user: me ?? '', tab: 'requests' } })}
            style={st.requests}
          >
            <Body style={{ fontFamily: F.bodySemi, flex: 1 }}>
              {requests} follow request{requests === 1 ? '' : 's'}
            </Body>
            <Muted style={{ color: C.textSoft }}>Review</Muted>
          </Pressable>
        ) : null}

        <SportSwitch />
        <View style={st.totals}>
          <Total label="Points" value={String(stats?.season_points ?? 0)} accent />
          <Total label="Distance" value={km(stats?.season_distance_m ?? 0)} unit="km" />
          <Total label="Hexes" value={String(stats?.season_hexes ?? 0)} />
        </View>
        <Muted style={{ fontSize: 13, marginTop: -8 }}>{SPORT_LABEL[sport]}, this season</Muted>

        {/* Tabs */}
        <View style={st.tabs} accessibilityRole="tablist">
          {TABS.map(([id, label]) => {
            const on = tab === id;
            return (
              <Pressable key={id} accessibilityRole="tab" accessibilityState={{ selected: on }} onPress={() => setTab(id)} style={[st.tab, on && st.tabOn]}>
                <Text style={[st.tabText, on && st.tabTextOn]}>{label}</Text>
              </Pressable>
            );
          })}
        </View>

        {tab === 'activities' ? (
          <View style={{ gap: 14 }}>
            {rides.length === 0 ? (
              <View style={st.empty}>
                <Body style={{ color: C.textSoft }}>No activities yet.</Body>
                <Button label="Record" variant="record" onPress={() => router.push('/record')} />
              </View>
            ) : null}
            {rides.map((r) => (
              <ActivityCard key={r.id} ride={r} rider={card} trail={trails[r.id]} onPress={() => router.push({ pathname: '/activity/[id]', params: { id: r.id } })} />
            ))}
          </View>
        ) : null}

        {tab === 'grid' ? <MyGrid me={me} /> : null}

        {tab === 'stats' ? (
          <View style={{ gap: 18 }}>
            <View style={st.grid}>
              <StatCard label="Season points" value={String(stats?.season_points ?? 0)} color={color} />
              <StatCard label="Season rank" value={stats?.season_rank ? `#${stats.season_rank}` : '—'} />
              <StatCard label={`${SPORT_LABEL[sport]} distance`} value={km(stats?.season_distance_m ?? 0)} unit=" km" />
              <StatCard label="Hexes captured" value={String(stats?.season_hexes ?? 0)} />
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

            <View style={st.setting}>
              <View style={{ flex: 1, gap: 2 }}>
                <Body style={{ fontFamily: F.bodySemi }}>Private profile</Body>
                <Muted style={{ color: C.textSoft }}>
                  {rider?.is_private
                    ? 'You approve each follower. Only they see your rides.'
                    : 'Anyone can follow you and see your rides.'}
                </Muted>
              </View>
              <Switch
                accessibilityLabel="Private profile"
                value={rider?.is_private ?? true}
                onValueChange={togglePrivate}
                trackColor={{ true: C.accent, false: C.border }}
                thumbColor={C.text}
              />
            </View>
            <Muted style={{ marginTop: -10 }}>Either way, the first and last 200 m of each ride are hidden.</Muted>

            <View style={st.setting}>
              <View style={{ flex: 1, gap: 2 }}>
                <Body style={{ fontFamily: F.bodySemi }}>Your follow link</Body>
                <Muted style={{ color: C.textSoft }} numberOfLines={1}>
                  {code ? inviteUrl(code) : 'Anyone who opens it follows you.'}
                </Muted>
              </View>
              {code ? (
                <Pressable accessibilityRole="button" onPress={newLink} style={st.smallBtnQuiet}>
                  <Text style={{ fontFamily: F.bodyBold, color: C.text }}>New link</Text>
                </Pressable>
              ) : (
                <Pressable accessibilityRole="button" onPress={share} style={st.smallBtn}>
                  <Text style={{ fontFamily: F.bodyBold, color: C.actionInk }}>Share</Text>
                </Pressable>
              )}
            </View>

            <InstallCard />
            {DEMO ? null : <Button label="Sign out" variant="secondary" onPress={signOutOrReset} />}
          </View>
        ) : null}
        </View>
      </ScrollView>
    </View>
  );
}

/** Today's territory on the current game's map: your hexagons only. */
function MyGrid({ me }: { me: string | null }) {
  const { sport } = useSport();
  const map = useRef<GameMapHandle>(null);
  const [region, setRegion] = useState<MapRegion | null>(null);
  const [here, setHere] = useState<LatLng | null>(null);
  const [held, setHeld] = useState<number | null>(null);
  const { visible } = useHexes(region, sport);
  const mine = visible.filter((h) => h.owner === me);

  useEffect(() => {
    let alive = true;
    currentPosition().then((fix) => {
      if (!alive || !fix) return;
      const p = { latitude: fix.lat, longitude: fix.lng };
      setHere(p);
      map.current?.centerOn(p, true);
    });
    getMyToday(sport)
      .then((t) => alive && setHeld(t.hexes))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [sport]);

  return (
    <View style={{ gap: 10 }}>
      <Body style={{ color: C.textSoft }}>
        {held == null ? '…' : held === 0 ? `No ${SPORT_LABEL[sport]} hexes yet today.` : `You hold ${held} ${SPORT_LABEL[sport]} hexes today.`}
      </Body>
      <View style={st.mapBox}>
        <GameMap ref={map} hexes={mine} me={me} initialRegion={here ? regionAround(here) : DEMO ? regionAround(DEMO_FALLBACK) : WORLD} onRegionChange={setRegion} user={here} />
      </View>
      <Muted style={{ fontSize: 13 }}>Hexes reset at midnight UTC. Move the map to see more of yours.</Muted>
    </View>
  );
}

function Total({ label, value, unit, accent }: { label: string; value: string; unit?: string; accent?: boolean }) {
  return (
    <View style={{ flex: 1 }}>
      <Display style={{ fontSize: 24, color: C.text }} numberOfLines={1}>
        {value}
        {unit ? <Text style={{ fontSize: 13, fontFamily: F.bodyMedium, color: C.muted }}> {unit}</Text> : null}
      </Display>
      <Muted style={{ fontSize: 13 }}>{label}</Muted>
    </View>
  );
}

function StatCard({ label, value, unit, color }: { label: string; value: string; unit?: string; color?: string }) {
  return (
    <View style={st.stat}>
      <Muted>{label}</Muted>
      <Display style={{ fontSize: 26, color: color ?? C.text }}>
        {value}
        {unit ? <Text style={{ fontSize: 17, fontFamily: F.bodyMedium, color: C.muted }}>{unit}</Text> : null}
      </Display>
    </View>
  );
}

const st = StyleSheet.create({
  page: { padding: 16, gap: 16, maxWidth: 640, width: '100%', alignSelf: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  avatar: { width: 72, height: 72, borderRadius: 36, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontFamily: F.display, fontSize: 30, color: C.accentInk },
  nameInput: {
    width: 220,
    minWidth: 0,
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: C.border,
    backgroundColor: C.panel,
    color: C.text,
    paddingHorizontal: 12,
    fontFamily: F.bodySemi,
    fontSize: 17,
  },
  smallBtn: { height: 44, paddingHorizontal: 14, borderRadius: 12, backgroundColor: C.action, justifyContent: 'center' },
  requests: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, paddingHorizontal: 16, borderRadius: 14, backgroundColor: C.panel, borderWidth: 1, borderColor: C.border },
  setting: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 12, backgroundColor: C.panel, borderWidth: 1, borderColor: C.border },
  smallBtnQuiet: { height: 44, paddingHorizontal: 14, borderRadius: 12, borderWidth: 1.5, borderColor: '#3A414D', justifyContent: 'center' },
  totals: { flexDirection: 'row', gap: 8, paddingVertical: 4 },
  tabs: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: C.border },
  tab: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderBottomWidth: 2, borderBottomColor: 'transparent', marginBottom: -1 },
  tabOn: { borderBottomColor: C.text },
  tabText: { fontFamily: F.bodySemi, fontSize: 17, color: C.muted },
  tabTextOn: { color: C.text },
  empty: { backgroundColor: C.panel, borderRadius: 12, borderWidth: 1, borderColor: C.border, padding: 16, gap: 12 },
  mapBox: { height: 380, borderRadius: 12, overflow: 'hidden', borderWidth: 1, borderColor: C.border },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  stat: { flexBasis: '47%', flexGrow: 1, padding: 14, borderRadius: 12, backgroundColor: C.panel, borderWidth: 1, borderColor: C.border },
  sectionTitle: { fontFamily: F.bodySemi, fontSize: 13, color: C.textSoft },
  swatch: { width: 44, height: 44, borderRadius: 22, borderWidth: 3, borderColor: 'transparent' },
  swatchOn: { borderColor: C.bg, outlineColor: C.text, outlineWidth: 2, outlineOffset: 2 },
});
