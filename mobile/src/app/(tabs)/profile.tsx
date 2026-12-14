// You: Strava-style profile. Header with name, clubs and season totals; tabs for Activities,
// My grid (today's territory) and Stats (season numbers, colour, settings).
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { ActivityCard } from '../../components/ActivityCard';
import { GameMap } from '../../components/GameMap';
import type { GameMapHandle } from '../../components/GameMap.types';
import { InstallCard } from '../../components/InstallCard';
import { SportSwitch } from '../../components/SportSwitch';
import { Body, Button, Display, Muted } from '../../components/ui';
import { useHexes } from '../../hooks/useHexes';
import {
  getMyClubs,
  getMyStats,
  getMyToday,
  getProfile,
  getRecentRides,
  updateProfile,
  type Club,
  type MyStats,
  type Profile,
  type RideRow,
} from '../../lib/api';
import { signOutOrReset, useAuth, useUserId } from '../../lib/auth';
import { DEMO, DEMO_FALLBACK } from '../../lib/demo/flag';
import { notify } from '../../lib/dialog';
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
  const [clubs, setClubs] = useState<Club[]>([]);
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

  const color = profile?.color ?? C.accent;
  const rider = { name: profile?.username ?? 'You', color };

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: C.bg }}>
      <ScrollView
        contentContainerStyle={[st.page, { paddingBottom: barSpace + 16 }]}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor={C.textSoft} />}
      >
        {/* Header */}
        <View style={st.header}>
          <View style={[st.avatar, { backgroundColor: color }]}>
            <Text style={st.avatarText}>{(profile?.username ?? '?').charAt(0).toUpperCase()}</Text>
          </View>
          <View style={{ flex: 1, minWidth: 0, gap: 4 }}>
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
                <Display style={{ fontSize: 26 }} numberOfLines={1}>
                  {profile?.username ?? '…'}
                </Display>
                <Muted style={{ fontSize: 13 }}>Tap to change your name</Muted>
              </Pressable>
            )}
          </View>
        </View>

        {clubs.length ? (
          <View style={st.badges}>
            {clubs.map((c) => (
              <Pressable
                key={c.id}
                accessibilityRole="link"
                accessibilityLabel={`Open ${c.name}`}
                onPress={() => router.push({ pathname: '/club/[id]', params: { id: c.id } })}
                style={st.badge}
              >
                <Text style={st.badgeText} numberOfLines={1}>
                  {c.name}
                </Text>
              </Pressable>
            ))}
          </View>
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
              <ActivityCard key={r.id} ride={r} rider={rider} trail={trails[r.id]} onPress={() => router.push({ pathname: '/activity/[id]', params: { id: r.id } })} />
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

            <InstallCard />
            {DEMO ? null : <Button label="Sign out" variant="secondary" onPress={signOutOrReset} />}
          </View>
        ) : null}
      </ScrollView>
    </SafeAreaView>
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
    flex: 1,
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
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  badge: { minHeight: 32, paddingHorizontal: 12, borderRadius: 16, borderWidth: 1, borderColor: C.border, backgroundColor: C.panel, justifyContent: 'center', maxWidth: '100%' },
  badgeText: { fontFamily: F.bodySemi, fontSize: 13, color: C.text },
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
