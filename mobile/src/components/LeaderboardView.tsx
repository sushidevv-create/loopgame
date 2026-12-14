import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { FlatList, Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { Body, Display, Muted } from './ui';
import { useRoundCountdown } from '../hooks/useCountdown';
import { getBlocks, getFollowingSeason, getFollowingToday, getSeasonLeaderboard, getTodayLeaderboard, type LeaderRow, type SeasonRow } from '../lib/api';
import { SportSwitch } from './SportSwitch';
import { useUserId } from '../lib/auth';
import { SPORTS, useSport } from '../lib/sport';
import { currentPosition } from '../lib/location';
import { C, F } from '../lib/theme';
import { useTabBarSpace } from './TabBar';

type Period = 'today' | 'season';
type Scope = 'following' | 'near' | 'global';
type Row = { key: string; rank: number; name: string; color: string; sub: string; value: string; valueLabel: string; extra?: string; me: boolean };

/** Today / season boards for the riders you follow, riders near you, or everyone. Tap a row for their profile. */
export function LeaderboardView() {
  const barSpace = useTabBarSpace();
  const me = useUserId();
  const { sport } = useSport();
  const countdown = useRoundCountdown();
  const [period, setPeriod] = useState<Period>('today');
  const [scope, setScope] = useState<Scope>('following');
  const [rows, setRows] = useState<Row[]>([]);
  const [riders, setRiders] = useState(0);
  const [loading, setLoading] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  const following = scope === 'following';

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
      const s = scope;
      if (s === 'following') {
        const data = period === 'today' ? toTodayRows(await getFollowingToday(sport), false) : toSeasonRows(await getFollowingSeason(sport));
        setRiders(data.length);
        setRows(data);
        return;
      }
      // Players you blocked drop out of the open boards (they keep their rank numbers).
      const blocked = new Set((await getBlocks().catch(() => [])).map((b) => b.id));
      const visible = <T extends { user_id: string }>(xs: T[]) => xs.filter((x) => !blocked.has(x.user_id));
      if (period === 'season') {
        const data = visible(await getSeasonLeaderboard(sport));
        setRiders(data.length);
        setRows(toSeasonRows(data));
        return;
      }
      let near: { lat: number; lng: number } | undefined;
      if (s === 'near') {
        const fix = await currentPosition();
        if (!fix) {
          setNote('Allow location to see players near you.');
          setRows([]);
          return;
        }
        near = { lat: fix.lat, lng: fix.lng };
      }
      const all = await getTodayLeaderboard(near, sport);
      const data = visible(all);
      setRiders(all[0]?.riders ?? 0);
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
    { id: 'following', label: 'Following' },
    { id: 'near', label: 'Near me' },
    { id: 'global', label: 'Global' },
  ];
  const showPointsColumn = period === 'today' && scope === 'global';
  // Your row, pinned under the list when you're further down than the first screen of rows.
  const mine = rows.find((x) => x.me);
  const pinMine = !!mine && mine.rank > 7;

  const renderRow = (item: Row) => (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${item.rank}. ${item.name}, ${item.value} ${item.valueLabel}`}
            onPress={() => router.push({ pathname: '/rider/[id]', params: { id: item.key } })}
            style={[st.item, item.me && st.itemMe]}
          >
            <Text style={[st.rank, { color: item.rank <= 3 ? C.text : C.muted }]}>{item.rank}</Text>
            <View style={[st.avatar, { backgroundColor: item.color }]}>
              <Text style={st.avatarText}>{item.name.charAt(0).toUpperCase()}</Text>
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Body numberOfLines={1} style={{ ...F.bodySemi, fontSize: 17 }}>
                {item.name}
              </Body>
              <Muted numberOfLines={1}>{item.sub}</Muted>
            </View>
            <View style={{ alignItems: 'flex-end' }}>
              <Display style={{ fontSize: 17 }}>{item.value}</Display>
              <Muted style={{ fontSize: 13 }}>{item.valueLabel}</Muted>
            </View>
            {showPointsColumn ? <Text style={[st.pts, { color: item.me ? C.text : C.textSoft }]}>{item.extra ?? ''}</Text> : null}
          </Pressable>
  );

  return (
    <View style={{ flex: 1, backgroundColor: C.bg }}>
      <View style={st.header}>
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
                <Text style={[st.chipText, on && { color: C.accentInk, ...F.bodyBold }]} numberOfLines={1}>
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
              <Text style={[st.segText, period === p && { color: C.accentInk, ...F.bodyBold }]}>
                {p === 'today' ? 'Today' : 'Season'}
              </Text>
            </Pressable>
          ))}
        </View>

        <View style={st.row}>
          <Muted>
            {period === 'today'
              ? `Round ends in ${countdown}, ${riders} players`
              : `This month, ${riders} ${following ? 'players' : 'players scored'}`}
          </Muted>
          <Muted>{following ? (period === 'today' ? 'You and who you follow' : 'Points from daily top 10') : period === 'today' ? 'Top 10 earn points' : 'Points from daily top 10'}</Muted>
        </View>
        {SPORTS.length > 1 && sport === 'foot' && period === 'today' ? (
          <Muted>On foot hexagons are smaller (about 50 m), so counts are higher than on Bike.</Muted>
        ) : null}
      </View>

      <FlatList
        data={rows}
        keyExtractor={(r) => r.key}
        contentContainerStyle={{ paddingHorizontal: 8, paddingBottom: barSpace + 16, maxWidth: 640, width: '100%', alignSelf: 'center' }}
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
          following && rows.length <= 1 && !loading ? (
            <Pressable accessibilityRole="button" onPress={() => router.push('/search')} style={st.cta}>
              <Body style={{ ...F.bodySemi }}>Race your friends</Body>
              <Muted style={{ color: C.textSoft }}>Find people to follow, or share your profile link.</Muted>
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
  chipText: { ...F.bodySemi, fontSize: 13, color: C.textSoft },
  segment: { flexDirection: 'row', padding: 4, borderRadius: 26, backgroundColor: C.panel, borderWidth: 1, borderColor: C.border },
  segBtn: { flex: 1, height: 42, borderRadius: 21, alignItems: 'center', justifyContent: 'center' },
  segOn: { backgroundColor: C.text },
  segText: { ...F.bodySemi, fontSize: 17, color: C.muted },
  item: { flexDirection: 'row', alignItems: 'center', gap: 12, height: 60, paddingHorizontal: 12, borderBottomWidth: 1, borderBottomColor: C.border },
  pinned: { borderTopWidth: 1, borderTopColor: C.border, backgroundColor: C.bg, paddingHorizontal: 8, maxWidth: 640, width: '100%', alignSelf: 'center' },
  itemMe: { backgroundColor: C.accentSoft, borderLeftWidth: 3, borderLeftColor: C.accent, borderBottomColor: C.border },
  rank: { width: 26, ...F.display, fontSize: 17 },
  avatar: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  avatarText: { ...F.bodyBold, fontSize: 13, color: C.accentInk },
  pts: { width: 48, textAlign: 'right', ...F.display, fontSize: 17 },
  cta: { marginTop: 16, marginHorizontal: 8, padding: 14, borderRadius: 14, backgroundColor: C.panel, borderWidth: 1, borderColor: C.border, gap: 4 },
});
