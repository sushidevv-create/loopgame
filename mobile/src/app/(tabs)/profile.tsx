import { useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Body, Button, Display, Muted } from '../../components/ui';
import {
  getMyStats,
  getProfile,
  getRecentRides,
  updateProfile,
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
import { notify } from '../../lib/dialog';
import { formatDuration, km, rideDateLabel } from '../../lib/geo';
import { C, F, PALETTE } from '../../lib/theme';

export default function ProfileScreen() {
  const me = useUserId();
  const auth = useAuth();
  const [profile, setProfile] = useState<Profile | null>(null);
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
      const [p, s, r] = await Promise.all([getProfile(me), getMyStats(sport), getRecentRides(me)]);
      setProfile(p);
      setStats(s);
      setRides(r);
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
                    {rideDateLabel(r.started_at)}, {km(r.distance_m)} km
                  </Body>
                  <Muted>
                    {r.status === 'active' ? 'In progress' : formatDuration(ms)}, {r.loops_closed} loop
                    {r.loops_closed === 1 ? '' : 's'} closed{r.source === 'import' ? ', imported' : ''}
                  </Muted>
                </View>
                <Display style={{ color, fontSize: 15 }}>+{r.hexes_captured} hexes</Display>
              </View>
            );
          })}
        </View>

        <InstallCard />

        {DEMO ? null : <Button label="Sign out" variant="secondary" onPress={signOutOrReset} style={{ marginTop: 8 }} />}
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
