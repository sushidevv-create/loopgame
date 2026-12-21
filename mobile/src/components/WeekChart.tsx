// "Hexes this week": one bar per day (Monday first) in your colour, today underlined.
import { useMemo } from "react";
import { StyleSheet, Text, View } from "react-native";
import type { RideRow } from "../lib/api";
import { C, F, routeColor, SCHEME } from "../lib/theme";
import { Muted } from "./ui";

const DAYS = ["M", "T", "W", "T", "F", "S", "S"];

function weekStart(d: Date) {
  const s = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  s.setDate(s.getDate() - ((s.getDay() + 6) % 7));
  return s;
}

/** Hexes per day this week, and the totals for this week and last. */
export function weekHexes(
  rides: Pick<RideRow, "started_at" | "hexes_captured">[],
  now = new Date(),
) {
  const start = weekStart(now).getTime();
  const lastStart = start - 7 * 86_400_000;
  const days = [0, 0, 0, 0, 0, 0, 0];
  let last = 0;
  for (const r of rides) {
    const t = new Date(r.started_at).getTime();
    if (t >= start)
      days[Math.min(6, Math.floor((t - start) / 86_400_000))] +=
        r.hexes_captured;
    else if (t >= lastStart) last += r.hexes_captured;
  }
  return {
    days,
    total: days.reduce((a, b) => a + b, 0),
    last,
    today: (now.getDay() + 6) % 7,
  };
}

export function WeekChart({
  rides,
  color = C.accent,
}: {
  rides: Pick<RideRow, "started_at" | "hexes_captured">[];
  color?: string;
}) {
  const w = useMemo(() => weekHexes(rides), [rides]);
  const max = Math.max(...w.days, 1);
  const change =
    w.last > 0 ? Math.round(((w.total - w.last) / w.last) * 100) : null;
  const ink = routeColor(color);
  const H = 120;

  return (
    <View style={st.card}>
      <Text style={st.title}>Hexes this week</Text>
      <Muted style={{ fontSize: 15 }}>
        {w.total === 0 ? (
          "Nothing yet this week. Go for a walk."
        ) : change === null ? (
          `${w.total} so far this week`
        ) : (
          <>
            <Text
              style={{ color: change >= 0 ? ink : C.textSoft, ...F.bodySemi }}
            >{`${change >= 0 ? "+" : ""}${change}%`}</Text>{" "}
            on last week, {w.total} so far
          </>
        )}
      </Muted>
      {w.total === 0 ? null : (
        <View
          style={st.bars}
          accessible
          accessibilityLabel={`Hexes each day this week: ${w.days.map((v, i) => `${FULL[i]} ${v}`).join(", ")}`}
        >
          {w.days.map((v, d) => {
            const h = v ? Math.max(6, Math.round((v / max) * H)) : 0;
            const future = d > w.today;
            return (
              <View key={d} style={st.col}>
                <Text
                  style={[st.count, { color: v ? C.textSoft : "transparent" }]}
                >
                  {v || 0}
                </Text>
                <View style={[st.slot, { height: H }]}>
                  <View
                    style={[
                      st.bar,
                      {
                        height: h || 2,
                        backgroundColor: v
                          ? SCHEME === "light"
                            ? ink
                            : color
                          : future
                            ? "transparent"
                            : C.track,
                      },
                    ]}
                  />
                </View>
                <Text style={[st.dayText, d === w.today && st.dayOn]}>
                  {DAYS[d]}
                </Text>
              </View>
            );
          })}
        </View>
      )}
    </View>
  );
}

const FULL = [
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
  "Sunday",
];

const st = StyleSheet.create({
  card: {
    backgroundColor: C.panel,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: C.border,
    padding: 16,
    gap: 2,
  },
  title: {
    ...F.bodyBold,
    fontSize: 22,
    lineHeight: 28,
    color: C.text,
    letterSpacing: -0.3,
  },
  bars: { flexDirection: "row", marginTop: 14 },
  col: { flex: 1, alignItems: "center", gap: 6 },
  count: {
    ...F.body,
    fontSize: 13,
    lineHeight: 18,
    fontVariant: ["tabular-nums"],
  },
  slot: { justifyContent: "flex-end", alignItems: "center" },
  bar: { width: 12, borderRadius: 6 },
  dayText: {
    ...F.body,
    fontSize: 13,
    lineHeight: 18,
    color: C.muted,
    paddingBottom: 2,
  },
  dayOn: { ...F.bodyBold, color: C.text, textDecorationLine: "underline" },
});
