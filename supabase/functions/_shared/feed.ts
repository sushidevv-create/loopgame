// What a finished ride shares with club-mates: a simplified, privacy-trimmed trail and who it took
// hexagons from. Raw GPS points never leave the server.
import { distM } from "./capture.ts";

/** Default metres cut off both ends of a shared walk (players can choose 0–5000 m in settings). */
export const PRIVACY_TRIM_M = 200;
const MAX_PREVIEW_POINTS = 200;

type P = { lat: number; lng: number };

/**
 * A ride's trail for feed cards: the first and last PRIVACY_TRIM_M metres removed, at most
 * MAX_PREVIEW_POINTS points, coordinates rounded to ~1 m. Null when the ride is too short to share
 * anything once trimmed.
 */
export function trailPreview(points: P[], trimM = PRIVACY_TRIM_M): [number, number][] | null {
  if (points.length < 2) return null;
  const cum = [0];
  for (let i = 1; i < points.length; i++) cum.push(cum[i - 1] + distM(points[i - 1], points[i]));
  const total = cum[cum.length - 1];
  if (total < trimM * 2 + 100) return null;
  const kept = points.filter((_, i) => cum[i] >= trimM && cum[i] <= total - trimM);
  if (kept.length < 2) return null;
  const step = Math.max(1, Math.ceil(kept.length / MAX_PREVIEW_POINTS));
  const out: [number, number][] = [];
  for (let i = 0; i < kept.length; i += step) out.push([+kept[i].lat.toFixed(5), +kept[i].lng.toFixed(5)]);
  const last = kept[kept.length - 1];
  const lastOut = out[out.length - 1];
  if (lastOut[0] !== +last.lat.toFixed(5) || lastOut[1] !== +last.lng.toFixed(5)) out.push([+last.lat.toFixed(5), +last.lng.toFixed(5)]);
  return out;
}

export type Stolen = { username: string; count: number };

/** Adds this batch's steals to a ride's running list; keeps the top 5. */
export function mergeStolen(prev: Stolen[] | null | undefined, events: { type: string; stolen?: Stolen[] }[]): Stolen[] {
  const by = new Map<string, number>();
  for (const s of prev ?? []) by.set(s.username, (by.get(s.username) ?? 0) + s.count);
  for (const e of events) for (const s of e.stolen ?? []) by.set(s.username, (by.get(s.username) ?? 0) + s.count);
  return [...by.entries()]
    .map(([username, count]) => ({ username, count }))
    .sort((a, b) => b.count - a.count || a.username.localeCompare(b.username))
    .slice(0, 5);
}
