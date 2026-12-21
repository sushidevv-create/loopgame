// You: profile hero with followers and following, season totals, then tabs for Activities,
// My grid (today's territory) and Stats (season numbers, colour, privacy, settings).
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Platform, Pressable, RefreshControl, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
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
  getMySettings,
  removeAvatar,
  setHideDistance,
  uploadAvatar,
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
import { setKnownAvatar } from '../../components/Avatar';
import { Sheet } from '../../components/Sheet';
import { CameraIcon, BlockIcon } from '../../components/Icons';
import { WeekChart } from '../../components/WeekChart';
import { inviteUrl, shareProfile } from '../../lib/invite';
import { signOutOrReset, useAuth, useUserId } from '../../lib/auth';
import { DEMO, DEMO_FALLBACK } from '../../lib/demo/flag';
import { confirm as ask, notify } from '../../lib/dialog';
import { km } from '../../lib/geo';
import { currentPosition } from '../../lib/location';
import { SPORT_LABEL, SPORTS, useSport } from '../../lib/sport';
import { saveAppearancePref, type AppearancePref } from '../../lib/appearance';
import { pickProfilePhoto } from '../../lib/photo';
import { setStepCheck, stepCheckOn } from '../../lib/stepCheck';
import { APPEARANCE, C, F, SCHEME } from '../../lib/theme';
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
  const [hideM, setHideM] = useState(200);
  const [photoMenu, setPhotoMenu] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const hideSave = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hideSaved = useRef(200);
  const [hideSaving, setHideSaving] = useState(false);
  const [stepCheck, setStepCheckState] = useState(true);
  useEffect(() => {
    stepCheckOn().then(setStepCheckState);
  }, []);

  const load = useCallback(async () => {
    if (!me) return;
    setLoading(true);
    try {
      const [p, s, r, who, reqs, mine] = await Promise.all([
        getProfile(me),
        getMyStats(sport),
        getRecentRides(me),
        getRider(me),
        getFollowRequests(),
        getMySettings(),
      ]);
      setHideM(mine.hide_m);
      hideSaved.current = mine.hide_m;
      setKnownAvatar(me, mine.avatar_path);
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
      if ((await shareProfile(profile.username, c)) === 'copied') notify('Link copied', 'Anyone who opens it follows you. Send it to your friends.');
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

  async function choosePhoto() {
    setPhotoMenu(false);
    if (!me) return;
    try {
      const picked = await pickProfilePhoto();
      if (!picked) return;
      setPhotoBusy(true);
      const path = await uploadAvatar(me, picked.base64);
      setKnownAvatar(me, path);
    } catch (e) {
      notify('Couldn’t change your photo', e instanceof Error ? e.message : String(e));
    } finally {
      setPhotoBusy(false);
    }
  }

  async function dropPhoto() {
    setPhotoMenu(false);
    if (!me) return;
    try {
      await removeAvatar();
      setKnownAvatar(me, null);
    } catch (e) {
      notify('Couldn’t remove your photo', e instanceof Error ? e.message : String(e));
    }
  }

  // Saved half a second after the last tap, so tapping + five times is one save.
  function changeHide(next: number) {
    const m = Math.max(0, Math.min(5000, next));
    setHideM(m);
    if (hideSave.current) clearTimeout(hideSave.current);
    setHideSaving(true);
    hideSave.current = setTimeout(async () => {
      try {
        await setHideDistance(m);
        hideSaved.current = m;
      } catch (e) {
        // Show the setting that's really in force, and say why the change didn't stick.
        setHideM(hideSaved.current);
        notify('Couldn’t save that', `${e instanceof Error ? e.message : String(e)} Your walks still hide ${hideSaved.current ? distanceText(hideSaved.current) : 'nothing'}.`);
      } finally {
        setHideSaving(false);
      }
    }, 500);
  }

  function pickAppearance(next: AppearancePref) {
    if (next === APPEARANCE) return;
    if (!saveAppearancePref(next)) notify('Saved', 'Close and reopen LOOP to switch.');
  }

  async function togglePrivate(next: boolean) {
    if (!rider) return;
    if (!next && requests && !(await ask('Make your profile public?', `Anyone can follow you and see your walks. The ${requests} waiting request${requests === 1 ? '' : 's'} will be accepted.`, 'Make public'))) return;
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
            busy={sharing || photoBusy}
            onShare={share}
            onAvatarPress={() => setPhotoMenu(true)}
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
                    accessibilityLabel="Your name"
                    onSubmitEditing={saveName}
                  />
                  <Pressable accessibilityRole="button" onPress={saveName} style={st.smallBtn}>
                    <Text style={{ ...F.bodyBold, color: C.actionInk }}>Save</Text>
                  </Pressable>
                </View>
              ) : (
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Edit your name"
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
            <Body style={{ ...F.bodySemi, flex: 1 }}>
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
        <Muted style={{ fontSize: 13, marginTop: -8 }}>{SPORTS.length > 1 ? `${SPORT_LABEL[sport]}, this season` : 'This season'}</Muted>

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
              <ActivityCard key={r.id} ride={r} rider={card} trail={trails[r.id]} own={!!trails[r.id]} onPress={() => router.push({ pathname: '/activity/[id]', params: { id: r.id } })} />
            ))}
          </View>
        ) : null}

        {tab === 'grid' ? <MyGrid me={me} /> : null}

        {tab === 'stats' ? (
          <View style={{ gap: 18 }}>
            <WeekChart rides={rides} color={color} />
            <View style={st.grid}>
              <StatCard label="Season points" value={String(stats?.season_points ?? 0)} color={color} />
              <StatCard label="Season rank" value={stats?.season_rank ? `#${stats.season_rank}` : '—'} />
              <StatCard label={`${SPORT_LABEL[sport]} distance`} value={km(stats?.season_distance_m ?? 0)} unit=" km" />
              <StatCard label="Hexes captured" value={String(stats?.season_hexes ?? 0)} />
            </View>

            <View style={st.setting}>
              <View style={{ flex: 1, gap: 2 }}>
                <Body style={{ ...F.bodySemi }}>Private profile</Body>
                <Muted style={{ color: C.textSoft }}>
                  {rider?.is_private
                    ? 'You approve each follower. Only they see your walks.'
                    : 'Anyone can follow you and see your walks.'}
                </Muted>
              </View>
              <Switch
                accessibilityLabel="Private profile"
                value={rider?.is_private ?? true}
                onValueChange={togglePrivate}
                trackColor={{ true: C.accent, false: C.border }}
                thumbColor="#FFFFFF"
              />
            </View>

            <View style={[st.setting, { flexDirection: 'column', alignItems: 'stretch' }]}>
              <View style={{ gap: 2 }}>
                <Body style={{ ...F.bodySemi }}>Hide the start and end of my walks</Body>
                <Muted style={{ color: C.textSoft }}>
                  {hideM === 0
                    ? 'Off: others see your whole walk and all your hexes once it ends.'
                    : `Others don’t see the first and last ${distanceText(hideM)} of your walks, or your hexes there. They still count for you.`}
                </Muted>
              </View>
              <View style={st.stepper}>
                <Pressable accessibilityRole="button" accessibilityLabel="Hide less" disabled={hideM <= 0} onPress={() => changeHide(hideM - (hideM > 1000 ? 500 : 100))} style={[st.stepBtn, hideM <= 0 && { opacity: 0.4 }]}>
                  <Text style={st.stepSign}>−</Text>
                </Pressable>
                <View style={{ flex: 1, alignItems: 'center' }}>
                  <Text style={st.stepValue} accessibilityLiveRegion="polite">
                    {hideM === 0 ? 'Off' : distanceText(hideM)}
                  </Text>
                  <Muted style={{ fontSize: 13 }}>{hideSaving ? 'Saving…' : 'Saved'}</Muted>
                </View>
                <Pressable accessibilityRole="button" accessibilityLabel="Hide more" disabled={hideM >= 5000} onPress={() => changeHide(hideM + (hideM >= 1000 ? 500 : 100))} style={[st.stepBtn, hideM >= 5000 && { opacity: 0.4 }]}>
                  <Text style={st.stepSign}>+</Text>
                </Pressable>
              </View>
            </View>

            {Platform.OS === 'ios' ? (
              <View style={st.setting}>
                <View style={{ flex: 1, gap: 2 }}>
                  <Body style={{ ...F.bodySemi }}>Step check</Body>
                  <Muted style={{ color: C.textSoft }}>
                    {stepCheck
                      ? 'LOOP counts your steps during a walk, so rides on a bus or in a car don’t take hexes. Turn off if you use a wheelchair.'
                      : 'Off: walks use speed only. After a bus or car ride, hexes count again 3 minutes after you’re back on foot.'}
                  </Muted>
                </View>
                <Switch
                  accessibilityLabel="Step check"
                  value={stepCheck}
                  onValueChange={(v) => {
                    setStepCheckState(v);
                    setStepCheck(v).catch(() => {});
                  }}
                  trackColor={{ true: C.accent, false: C.border }}
                  thumbColor="#FFFFFF"
                />
              </View>
            ) : null}

            <View style={[st.setting, { flexDirection: 'column', alignItems: 'stretch' }]}>
              <Body style={{ ...F.bodySemi }}>Appearance</Body>
              <View style={st.segment} accessibilityRole="radiogroup" accessibilityLabel="Appearance">
                {(['auto', 'light', 'dark'] as const).map((a) => {
                  const on = APPEARANCE === a;
                  return (
                    <Pressable key={a} accessibilityRole="radio" accessibilityState={{ checked: on }} aria-checked={on} onPress={() => pickAppearance(a)} style={[st.segBtn, on && st.segOn]}>
                      <Text style={[st.segText, on && { color: C.actionInk }]}>{a === 'auto' ? 'Automatic' : a === 'light' ? 'Light' : 'Dark'}</Text>
                    </Pressable>
                  );
                })}
              </View>
              {APPEARANCE === 'auto' ? <Muted style={{ color: C.textSoft }}>Follows your phone’s setting.</Muted> : null}
            </View>

            <View style={st.setting}>
              <View style={{ flex: 1, gap: 2 }}>
                <Body style={{ ...F.bodySemi }}>Your follow link</Body>
                <Muted style={{ color: C.textSoft }} numberOfLines={1}>
                  {code ? inviteUrl(code) : 'Anyone who opens it follows you.'}
                </Muted>
              </View>
              {code ? (
                <Pressable accessibilityRole="button" onPress={newLink} style={st.smallBtnQuiet}>
                  <Text style={{ ...F.bodyBold, color: C.text }}>New link</Text>
                </Pressable>
              ) : (
                <Pressable accessibilityRole="button" onPress={share} style={st.smallBtn}>
                  <Text style={{ ...F.bodyBold, color: C.actionInk }}>Share</Text>
                </Pressable>
              )}
            </View>

            <View style={st.links}>
              <Pressable accessibilityRole="button" onPress={() => router.push('/blocked')} style={st.linkRow}>
                <Text style={st.linkText}>Blocked players</Text>
              </Pressable>
              <Pressable accessibilityRole="link" onPress={() => router.push('/privacy')} style={[st.linkRow, { borderTopWidth: 1, borderColor: C.border }]}>
                <Text style={st.linkText}>Privacy</Text>
              </Pressable>
            </View>

            <InstallCard />
            <View style={{ flexDirection: 'row', gap: 10 }}>
              {DEMO ? null : <Button label="Sign out" variant="secondary" onPress={signOutOrReset} style={{ flex: 1 }} />}
              <Pressable accessibilityRole="button" onPress={() => router.push('/delete-account')} style={st.deleteBtn}>
                <Text style={{ ...F.bodyBold, fontSize: 17, color: C.danger }}>Delete account</Text>
              </Pressable>
            </View>
          </View>
        ) : null}
        </View>
      </ScrollView>
      <Sheet
        open={photoMenu}
        title="Profile photo"
        onClose={() => setPhotoMenu(false)}
        actions={[
          { icon: <CameraIcon size={22} color={C.text} />, title: 'Choose a photo', detail: 'Everyone signed in can see it. Where it was taken is removed.', onPress: choosePhoto },
          { icon: <BlockIcon color={C.danger} />, title: 'Remove photo', detail: 'Show your first letter instead.', danger: true, onPress: dropPhoto },
        ]}
      />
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
        {held == null ? '…' : held === 0 ? 'No hexes yet today.' : `You hold ${held} hexes today.`}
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
        {unit ? <Text style={{ fontSize: 13, ...F.bodyMedium, color: C.muted }}> {unit}</Text> : null}
      </Display>
      <Muted style={{ fontSize: 13 }}>{label}</Muted>
    </View>
  );
}

function StatCard({ label, value, unit, color }: { label: string; value: string; unit?: string; color?: string }) {
  return (
    <View style={st.stat}>
      <Muted>{label}</Muted>
      {/* Your colour as text only where it stays readable (pale colours fade on the light background). */}
      <Display style={{ fontSize: 26, color: color && SCHEME === 'dark' ? color : C.text }}>
        {value}
        {unit ? <Text style={{ fontSize: 17, ...F.bodyMedium, color: C.muted }}>{unit}</Text> : null}
      </Display>
    </View>
  );
}

const st = StyleSheet.create({
  page: { padding: 16, gap: 16, maxWidth: 640, width: '100%', alignSelf: 'center' },
  header: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  avatar: { width: 72, height: 72, borderRadius: 36, alignItems: 'center', justifyContent: 'center' },
  avatarText: { ...F.display, fontSize: 30, color: C.accentInk },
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
    ...F.bodySemi,
    fontSize: 17,
  },
  smallBtn: { height: 44, paddingHorizontal: 14, borderRadius: 12, backgroundColor: C.action, justifyContent: 'center' },
  requests: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 52, paddingHorizontal: 16, borderRadius: 14, backgroundColor: C.panel, borderWidth: 1, borderColor: C.border },
  setting: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 12, backgroundColor: C.panel, borderWidth: 1, borderColor: C.border },
  smallBtnQuiet: { height: 44, paddingHorizontal: 14, borderRadius: 12, borderWidth: 1.5, borderColor: C.quietBorder, justifyContent: 'center' },
  totals: { flexDirection: 'row', gap: 8, paddingVertical: 4 },
  tabs: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: C.border },
  tab: { flex: 1, minHeight: 44, alignItems: 'center', justifyContent: 'center', borderBottomWidth: 2, borderBottomColor: 'transparent', marginBottom: -1 },
  tabOn: { borderBottomColor: C.text },
  tabText: { ...F.bodySemi, fontSize: 17, color: C.muted },
  tabTextOn: { color: C.text },
  empty: { backgroundColor: C.panel, borderRadius: 12, borderWidth: 1, borderColor: C.border, padding: 16, gap: 12 },
  mapBox: { height: 380, borderRadius: 12, overflow: 'hidden', borderWidth: 1, borderColor: C.border },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  stat: { flexBasis: '47%', flexGrow: 1, padding: 14, borderRadius: 12, backgroundColor: C.panel, borderWidth: 1, borderColor: C.border },
  sectionTitle: { ...F.bodySemi, fontSize: 13, color: C.textSoft },
  stepper: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  stepBtn: { width: 44, height: 44, borderRadius: 22, borderWidth: 1.5, borderColor: C.quietBorder, alignItems: 'center', justifyContent: 'center' },
  stepSign: { ...F.bodyBold, fontSize: 22, color: C.text, marginTop: -2 },
  stepValue: { ...F.display, fontSize: 22, color: C.text },
  segment: { flexDirection: 'row', gap: 6, padding: 4, borderRadius: 24, backgroundColor: C.raised },
  segBtn: { flex: 1, minHeight: 44, borderRadius: 20, alignItems: 'center', justifyContent: 'center' },
  segOn: { backgroundColor: C.action },
  segText: { ...F.bodySemi, fontSize: 15, color: C.text },
  links: { borderRadius: 16, backgroundColor: C.panel, borderWidth: 1, borderColor: C.border, overflow: 'hidden' },
  linkRow: { minHeight: 52, justifyContent: 'center', paddingHorizontal: 16 },
  linkText: { ...F.bodySemi, fontSize: 17, color: C.text },
  deleteBtn: { flex: 1, minHeight: 52, borderRadius: 28, borderWidth: 1.5, borderColor: C.borderStrong, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
});

/** 200 m, 1.5 km */
function distanceText(m: number) {
  return m < 1000 ? `${m} m` : `${(m / 1000).toFixed(m % 1000 ? 1 : 0)} km`;
}
