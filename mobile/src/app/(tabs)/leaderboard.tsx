import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Body, Display, Muted } from '../../components/ui';
import { useRoundCountdown } from '../../hooks/useCountdown';
import {
  getClubSeason,
  getClubToday,
  getMyClubs,
  getSeasonLeaderboard,
  getTodayLeaderboard,
  type Club,
  type LeaderRow,
  type SeasonRow,
} from '../../lib/api';
import { SportSwitch } from '../../components/SportSwitch';
import { useUserId } from '../../lib/auth';
import { useSport } from '../../lib/sport';
import { currentPosition } from '../../lib/location';
import { C, F } from '../../lib/theme';

type Period = 'today' | 'season';
/** A club id, or one of the open scopes. */
type Scope = string | 'near' | 'global';
type Row = { key: string; rank: number; name: string; color: string; sub: string; value: string; valueLabel: string; extra?: string; me: boolean };

export default function Leaderboard() {
  const me = useUserId();
  const { sport } = useSport();
  const countdown = useRoundCountdown();
  const [period, setPeriod] = useState<Period>('today');
  const [clubs, setClubs] = useState<Club[]>([]);
  const [scope, setScope] = useState<Scope | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [riders, setRiders] = useState(0);
  const [loading, setLoading] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  const club = clubs.find((c) => c.id === scope) ?? null;

  const toTodayRows = useCallback(
    (data: LeaderRow[], showPoints: boolean): Row[] =>
      data.map((r) => ({
        key: r.user_id,
        rank: r.rank,
        name: r.user_id === me ? 'You' : r.username,
        color: r.color,
        sub: r.hexes ? 'Holding territory' : 'No territory yet today',
        value: String(r.hexes),
        valueLabel: 'hexes',
        extra: showPoints && r.points ? `+${r.points}` : undefined,
        me: r.user_id === me,
      })),
    [me],
  );

  const toSeasonRows = useCallback(
    (data: SeasonRow[]): Row[] =>
      data.map((r) => ({
        key: r.user_id,
        rank: r.rank,
        name: r.user_id === me ? 'You' : r.username,
        color: r.color,
        sub: `${r.days_in_top10} day${r.days_in_top10 === 1 ? '' : 's'} in the top 10`,
        value: String(r.points),
        valueLabel: 'points',
        me: r.user_id === me,
      })),
    [me],
  );

  const load = useCallback(async () => {
    setLoading(true);
    setNote(null);
    try {
      const myClubs = await getMyClubs();
      setClubs(myClubs);
      // Default to the rider's first club.
      let s = scope;
      if (s === null || (s !== 'near' && s !== 'global' && !myClubs.some((c) => c.id === s))) {
        s = myClubs[0]?.id ?? 'global';
        setScope(s);
      }

      if (s !== 'near' && s !== 'global') {
        const data = period === 'today' ? toTodayRows(await getClubToday(s, sport), false) : toSeasonRows(await getClubSeason(s, sport));
        setRiders(data.length);
        setRows(data);
        return;
      }
      if (period === 'season') {
        const data = await getSeasonLeaderboard(sport);
        setRiders(data.length);
        setRows(toSeasonRows(data));
        return;
      }
      let near: { lat: number; lng: number } | undefined;
      if (s === 'near') {
        const fix = await currentPosition();
        if (!fix) {
          setNote('Allow location to see riders near you.');
          setRows([]);
          return;
        }
        near = { lat: fix.lat, lng: fix.lng };
      }
      const data = await getTodayLeaderboard(near, sport);
      setRiders(data[0]?.riders ?? 0);
      setRows(toTodayRows(data, s === 'global'));
    } catch (e) {
      setNote(e instanceof Error ? e.message : 'Could not load the leaderboard.');
    } finally {
      setLoading(false);
    }
  }, [period, scope, sport, toTodayRows, toSeasonRows]);

  useFocusEffect(
    useCallback(() => {
      load();
    }, [load]),
  );

  const scopes: { id: Scope; label: string }[] = [
    ...clubs.map((c) => ({ id: c.id, label: c.name })),
    { id: 'near', label: 'Near me' },
    { id: 'global', label: 'Global' },
  ];
  const showPointsColumn = period === 'today' && scope === 'global';

  return (
    <SafeAreaView edges={['top']} style={{ flex: 1, backgroundColor: C.bg }}>
      <View style={st.header}>
        <Display style={{ fontSize: 28, letterSpacing: -0.5 }}>Leaderboard</Display>
        <SportSwitch />

        <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
          {scopes.map((s) => {
            const on = s.id === scope;
            return (
              <Pressable
                key={s.id}
                accessibilityRole="button"
                accessibilityState={{ selected: on }}
                onPress={() => setScope(s.id)}
                style={[st.chip, on && st.chipOn]}
              >
                <Text style={[st.chipText, on && { color: C.accentInk, fontFamily: F.bodyBold }]} numberOfLines={1}>
                  {s.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        <View style={st.segment}>
          {(['today', 'season'] as Period[]).map((p) => (
            <Pressable
              key={p}
              accessibilityRole="button"
              accessibilityState={{ selected: period === p }}
              onPress={() => setPeriod(p)}
              style={[st.segBtn, period === p && st.segOn]}
            >
              <Text style={[st.segText, period === p && { color: C.accentInk, fontFamily: F.bodyBold }]}>
                {p === 'today' ? 'Today' : 'Season'}
              </Text>
            </Pressable>
          ))}
        </View>

        <Muted>
          {period === 'today'
            ? `Round ends in ${countdown}. ${riders} ${club ? (riders === 1 ? 'member' : 'members') : riders === 1 ? 'rider' : 'riders'} on the board${club ? '' : '; the top 10 score points at midnight'}.`
            : `This month so far. Each day’s top 10 score 100, 80, 65 … 10 points.`}
        </Muted>
        {sport === 'foot' && period === 'today' ? (
          <Muted>On foot hexagons are smaller (about 50 m), so counts are higher than on Bike.</Muted>
        ) : null}
        {rows.length ? (
          <View style={st.headRow} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
            <Text style={[st.head, { width: 34 }]}>Pos</Text>
            <Text style={[st.head, { flex: 1 }]}>Rider</Text>
            <Text style={[st.head, st.num]}>{period === 'today' ? 'Hexes' : 'Points'}</Text>
            {showPointsColumn ? <Text style={[st.head, { width: 48, textAlign: 'right' }]}>Pts</Text> : null}
          </View>
        ) : null}
      </View>

      <FlatList
        data={rows}
        keyExtractor={(r) => r.key}
        contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 24, maxWidth: 640, width: '100%', alignSelf: 'center' }}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor={C.accent} />}
        ListEmptyComponent={
          !loading ? (
            <View style={{ alignItems: 'center', marginTop: 48, paddingHorizontal: 24, gap: 12 }}>
              <Body style={{ color: C.muted, textAlign: 'center' }}>
                {note ?? (period === 'today' ? 'Nobody has captured anything yet today. Be first.' : 'No points yet this month.')}
              </Body>
            </View>
          ) : undefined
        }
        ListFooterComponent={
          !clubs.length && !loading ? (
            <Pressable accessibilityRole="button" onPress={() => router.navigate('/profile')} style={st.clubCta}>
              <Body style={{ fontFamily: F.bodySemi }}>Ride with a club?</Body>
              <Muted style={{ color: C.textSoft }}>Create one or join with an invite link from your Profile tab.</Muted>
            </Pressable>
          ) : undefined
        }
        renderItem={({ item }) => (
          <View
            style={[st.item, item.me && st.itemMe]}
            accessible
            accessibilityLabel={`${item.rank}. ${item.name}, ${item.value} ${item.valueLabel}${showPointsColumn && item.extra ? `, ${item.extra} points` : ''}`}
          >
            <Text style={[st.rank, item.me && { color: C.accent }]}>{item.rank}</Text>
            <View style={[st.swatch, { backgroundColor: item.color }]} />
            <View style={{ flex: 1, minWidth: 0 }}>
              <Body numberOfLines={1} style={{ fontFamily: F.bodySemi, fontSize: 16 }}>
                {item.name}
              </Body>
              {period === 'season' ? <Muted numberOfLines={1}>{item.sub}</Muted> : null}
            </View>
            <Text style={[st.value, st.num]}>{item.value}</Text>
            {showPointsColumn ? <Text style={[st.pts, { color: item.me ? C.accent : C.textSoft }]}>{item.extra ?? ''}</Text> : null}
          </View>
        )}
      />
    </SafeAreaView>
  );
}

const st = StyleSheet.create({
  header: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 10, gap: 12, maxWidth: 640, width: '100%', alignSelf: 'center' },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  chip: { paddingHorizontal: 14, height: 44, borderRadius: 999, backgroundColor: C.panel, borderWidth: 1, borderColor: C.border, justifyContent: 'center', maxWidth: 220 },
  chipOn: { backgroundColor: C.text, borderColor: C.text },
  chipText: { fontFamily: F.bodySemi, fontSize: 13, color: C.textSoft },
  segment: { flexDirection: 'row', padding: 3, borderRadius: 10, backgroundColor: C.panel, borderWidth: 1, borderColor: C.border },
  segBtn: { flex: 1, height: 44, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  segOn: { backgroundColor: C.text },
  segText: { fontFamily: F.bodySemi, fontSize: 14, color: C.muted },
  // Race results: tight rows on the paper, hairline rules, numbers in the bib face.
  headRow: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 8, paddingTop: 4, borderBottomWidth: 1.5, borderBottomColor: C.text, paddingBottom: 6 },
  head: { fontFamily: F.bodySemi, fontSize: 12, color: C.muted },
  num: { width: 64, textAlign: 'right' },
  item: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 52, paddingHorizontal: 8, borderBottomWidth: 1, borderBottomColor: C.divider },
  itemMe: { backgroundColor: C.accentSoft, borderLeftWidth: 4, borderLeftColor: C.accent, paddingLeft: 4 },
  rank: { width: 34, fontFamily: F.display, fontSize: 22, color: C.text, fontVariant: ['tabular-nums'] },
  swatch: { width: 14, height: 14, borderRadius: 3 },
  value: { fontFamily: F.display, fontSize: 22, color: C.text, fontVariant: ['tabular-nums'] },
  pts: { width: 48, textAlign: 'right', fontFamily: F.display, fontSize: 17, fontVariant: ['tabular-nums'] },
  clubCta: { marginTop: 16, padding: 14, borderRadius: 10, backgroundColor: C.panel, borderWidth: 1, borderColor: C.border, gap: 4 },
});
