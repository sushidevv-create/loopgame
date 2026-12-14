import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Body, Display, Muted } from './ui';
import { useRoundCountdown } from '../hooks/useCountdown';
import {
  getClubSeason,
  getClubToday,
  getMyClubs,
  getSeasonLeaderboard,
  getTodayLeaderboard,
  type Club,
  type LeaderRow,
  type SeasonRow,
} from '../lib/api';
import { SportSwitch } from './SportSwitch';
import { useUserId } from '../lib/auth';
import { useSport } from '../lib/sport';
import { currentPosition } from '../lib/location';
import { C, F } from '../lib/theme';
import { useTabBarSpace } from './TabBar';

type Period = 'today' | 'season';
/** A club id, or one of the open scopes. */
type Scope = string | 'near' | 'global';
type Row = { key: string; rank: number; name: string; color: string; sub: string; value: string; valueLabel: string; extra?: string; me: boolean };

/**
 * Today / season boards for everyone, nearby or one club. Shown inside the Clubs tab, and on a
 * club's page with `clubId` (then it stays on that club and hides the scope chips).
 */
export function LeaderboardView({ clubId }: { clubId?: string } = {}) {
  const barSpace = useTabBarSpace();
  const me = useUserId();
  const { sport } = useSport();
  const countdown = useRoundCountdown();
  const [period, setPeriod] = useState<Period>('today');
  const [clubs, setClubs] = useState<Club[]>([]);
  const [scope, setScope] = useState<Scope | null>(clubId ?? null);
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
      let s = clubId ?? scope;
      if (!clubId && (s === null || (s !== 'near' && s !== 'global' && !myClubs.some((c) => c.id === s)))) {
        s = myClubs[0]?.id ?? 'global';
        setScope(s);
      }

      if (s !== null && s !== 'near' && s !== 'global') {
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
  }, [period, scope, sport, toTodayRows, toSeasonRows, clubId]);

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
  // Your row, pinned under the list when you're further down than the first screen of rows.
  const mine = rows.find((x) => x.me);
  const pinMine = !!mine && mine.rank > 7;

  const renderRow = (item: Row) => (
          <View style={[st.item, item.me && st.itemMe]}>
            <Text style={[st.rank, { color: item.rank <= 3 ? C.text : C.muted }]}>{item.rank}</Text>
            <View style={[st.avatar, { backgroundColor: item.color }]}>
              <Text style={st.avatarText}>{item.name.charAt(0).toUpperCase()}</Text>
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Body numberOfLines={1} style={{ fontFamily: F.bodySemi, fontSize: 17 }}>
                {item.name}
              </Body>
              <Muted numberOfLines={1}>{item.sub}</Muted>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Display style={{ fontSize: 17 }}>{item.value}</Display>
              <Muted style={{ fontSize: 13 }}>{item.valueLabel}</Muted>
            </View>
            {showPointsColumn ? <Text style={[st.pts, { color: item.me ? C.text : C.textSoft }]}>{item.extra ?? ''}</Text> : null}
          </View>
  );

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <View style={st.header}>
        <SportSwitch />

        {clubId ? null : <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 8 }}>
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
        </ScrollView>}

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

        <View style={st.row}>
          <Muted>
            {period === 'today'
              ? `Round ends in ${countdown}, ${riders} ${club ? 'members' : 'riders'}`
              : `This month, ${riders} ${club ? 'members' : 'riders scored'}`}
          </Muted>
          <Muted>{club ? (period === 'today' ? 'Club ranking' : 'Daily club top 10 score') : period === 'today' ? 'Top 10 earn points' : 'Points from daily top 10'}</Muted>
        </View>
        {sport === 'foot' && period === 'today' ? (
          <Muted>On foot hexagons are smaller (about 50 m), so counts are higher than on Bike.</Muted>
        ) : null}
      </View>

      <FlatList
        data={rows}
        keyExtractor={(r) => r.key}
        contentContainerStyle={{ paddingHorizontal: 8, paddingBottom: clubId ? 24 : barSpace + 16, maxWidth: 640, width: '100%', alignSelf: 'center' }}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} tintColor={C.textSoft} />}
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
          !clubs.length && !loading && !clubId ? (
            <Pressable accessibilityRole="button" onPress={() => router.navigate('/clubs')} style={st.clubCta}>
              <Body style={{ fontFamily: F.bodySemi }}>Ride with a club?</Body>
              <Muted style={{ color: C.textSoft }}>Create one or join one under My clubs.</Muted>
            </Pressable>
          ) : undefined
        }
        renderItem={({ item }) => renderRow(item)}
      />
      {pinMine && mine ? <View style={st.pinned}>{renderRow(mine)}</View> : null}
    </View>
  );
}

const st = StyleSheet.create({
  header: { paddingHorizontal: 16, paddingTop: 10, paddingBottom: 10, gap: 12, maxWidth: 640, width: '100%', alignSelf: 'center' },
  row: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', gap: 8 },
  chip: { paddingHorizontal: 14, height: 38, borderRadius: 999, backgroundColor: C.panel, borderWidth: 1, borderColor: C.border, justifyContent: 'center', maxWidth: 220 },
  chipOn: { backgroundColor: C.action, borderColor: C.action },
  chipText: { fontFamily: F.bodySemi, fontSize: 13, color: C.textSoft },
  segment: { flexDirection: 'row', padding: 4, borderRadius: 14, backgroundColor: C.panel, borderWidth: 1, borderColor: C.border },
  segBtn: { flex: 1, height: 40, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  segOn: { backgroundColor: C.text },
  segText: { fontFamily: F.bodySemi, fontSize: 17, color: C.muted },
  item: { flexDirection: 'row', alignItems: 'center', gap: 12, height: 60, paddingHorizontal: 12, borderBottomWidth: 1, borderBottomColor: C.border },
  pinned: { borderTopWidth: 1, borderTopColor: C.border, backgroundColor: C.bg, paddingHorizontal: 8, maxWidth: 640, width: '100%', alignSelf: 'center' },
  itemMe: { backgroundColor: C.accentSoft, borderLeftWidth: 3, borderLeftColor: C.accent, borderBottomColor: C.border },
  rank: { width: 26, fontFamily: F.display, fontSize: 17 },
  avatar: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  avatarText: { fontFamily: F.bodyBold, fontSize: 13, color: C.accentInk },
  pts: { width: 48, textAlign: 'right', fontFamily: F.display, fontSize: 17 },
  clubCta: { marginTop: 16, marginHorizontal: 8, padding: 14, borderRadius: 14, backgroundColor: C.panel, borderWidth: 1, borderColor: C.border, gap: 4 },
});
