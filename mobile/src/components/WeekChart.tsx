// "Hexes this week": a dot chart, one column per day (Monday first), today's column in lime.
import { useMemo } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Svg, { Circle } from 'react-native-svg';
import type { RideRow } from '../lib/api';
import { C, F, SCHEME } from '../lib/theme';
import { Muted } from './ui';

const ROWS = 14;
const COLS_PER_DAY = 3;
const DAYS = ['M', 'T', 'W', 'T', 'F', 'S', 'S'];

function weekStart(d: Date) {
  const s = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  s.setDate(s.getDate() - ((s.getDay() + 6) % 7));
  return s;
}

/** Hexes per day this week, and the totals for this week and last. */
export function weekHexes(rides: Pick<RideRow, 'started_at' | 'hexes_captured'>[], now = new Date()) {
  const start = weekStart(now).getTime();
  const lastStart = start - 7 * 86_400_000;
  const days = [0, 0, 0, 0, 0, 0, 0];
  let last = 0;
  for (const r of rides) {
    const t = new Date(r.started_at).getTime();
    if (t >= start) days[Math.min(6, Math.floor((t - start) / 86_400_000))] += r.hexes_captured;
    else if (t >= lastStart) last += r.hexes_captured;
  }
  return { days, total: days.reduce((a, b) => a + b, 0), last, today: (now.getDay() + 6) % 7 };
}

export function WeekChart({ rides }: { rides: Pick<RideRow, 'started_at' | 'hexes_captured'>[] }) {
  const w = useMemo(() => weekHexes(rides), [rides]);
  const max = Math.max(...w.days, 1);
  const change =
    w.last > 0 ? Math.round(((w.total - w.last) / w.last) * 100) : null;
  const W = 330;
  const H = 150;
  const cols = 7 * COLS_PER_DAY;
  const gx = (W - 12) / (cols - 1);
  const gy = (H - 12) / (ROWS - 1);
  const dots: { x: number; y: number; o: number; on: boolean }[] = [];
  w.days.forEach((v, d) => {
    const lit = v ? Math.max(1, Math.round((v / max) * ROWS)) : 0;
    const future = d > w.today;
    for (let c = 0; c < COLS_PER_DAY; c++) {
      for (let r = 0; r < ROWS; r++) {
        const on = r < lit;
        dots.push({ x: 6 + (d * COLS_PER_DAY + c) * gx, y: H - 6 - r * gy, o: on ? (d === w.today ? 1 : SCHEME === 'light' ? 0.7 : 0.5) : future ? (SCHEME === 'light' ? 0.5 : 0.06) : SCHEME === 'light' ? 1 : 0.12, on });
      }
    }
  });

  return (
    <View style={st.card}>
      <Text style={st.title}>Hexes this week</Text>
      <Muted style={{ fontSize: 14 }}>
        {w.total === 0 ? (
          'Nothing yet this week. Go for a walk.'
        ) : change === null ? (
          `${w.total} so far this week`
        ) : (
          <>
            <Text style={{ color: change >= 0 ? C.accentText : C.textSoft, ...F.bodySemi }}>{`${change >= 0 ? '+' : ''}${change}%`}</Text> on last week, {w.total} so far
          </>
        )}
      </Muted>
      <View style={{ marginTop: 14 }} accessible accessibilityLabel={`Hexes each day this week: ${w.days.map((v, i) => `${['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'][i]} ${v}`).join(', ')}`}>
        <Svg width="100%" height={H} viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
          {dots.map((p, i) => (
            <Circle key={i} cx={p.x} cy={p.y} r={3.4} fill={p.on || SCHEME === 'dark' ? C.accent : C.border} fillOpacity={p.o} />
          ))}
        </Svg>
      </View>
      <View style={st.days}>
        {DAYS.map((d, i) => (
          <View key={i} style={[st.day, i === w.today && st.dayOn]}>
            <Text style={[st.dayText, i === w.today && { color: C.accentInk, ...F.bodyBold }]}>{d}</Text>
          </View>
        ))}
      </View>
    </View>
  );
}

const st = StyleSheet.create({
  card: { backgroundColor: C.panel, borderRadius: 24, borderWidth: 1, borderColor: C.border, padding: 18, gap: 2 },
  title: { ...F.bodyBold, fontSize: 20, color: C.text, letterSpacing: -0.3 },
  days: { flexDirection: 'row', marginTop: 8 },
  day: { flex: 1, height: 30, alignItems: 'center', justifyContent: 'center', borderRadius: 15, marginHorizontal: 6 },
  dayOn: { backgroundColor: C.accent },
  dayText: { ...F.body, fontSize: 13, color: C.muted },
});
