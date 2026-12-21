// Where you stand on the Following board, in words: "2nd in Following · 6 behind Maya".
import type { LeaderRow } from './api.types';

/** 1st, 2nd, 3rd, 4th… 11th, 12th, 13th, 21st. */
export function ordinal(n: number) {
  const t = n % 100;
  const s = t >= 11 && t <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th';
  return `${n}${s}`;
}

export type Standing = { rank: number; hexes: number; line: string };

/** Your place among you and the people you follow, or null when there's no one to compare with. */
export function followingStanding(rows: LeaderRow[], me: string | null): Standing | null {
  if (!me || rows.length < 2) return null;
  const sorted = [...rows].sort((a, b) => a.rank - b.rank);
  const i = sorted.findIndex((r) => r.user_id === me);
  if (i < 0) return null;
  const mine = sorted[i];
  const place = `${ordinal(mine.rank)} in Following`;
  if (i === 0) {
    const next = sorted[1];
    const gap = mine.hexes - next.hexes;
    return { rank: mine.rank, hexes: mine.hexes, line: gap > 0 ? `${place} · ${gap} ahead of ${next.username}` : `${place} · level with ${next.username}` };
  }
  const above = sorted[i - 1];
  const gap = above.hexes - mine.hexes;
  return { rank: mine.rank, hexes: mine.hexes, line: gap > 0 ? `${place} · ${gap} behind ${above.username}` : `${place} · level with ${above.username}` };
}

/** "6h 18m left", "42m left". */
export function shortLeft(ms: number) {
  const m = Math.max(0, Math.floor(ms / 60000));
  const h = Math.floor(m / 60);
  return h ? `${h}h ${m % 60}m left` : `${m}m left`;
}
