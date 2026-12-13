// Builds fake rides for tests. Coordinates are around a neutral test city (Amsterdam).
import type { Pt } from "../functions/_shared/capture.ts";

export const ORIGIN = { lat: 52.3676, lng: 4.9041 };
const M_PER_DEG_LAT = 111_320;
const mPerDegLng = (lat: number) => 111_320 * Math.cos((lat * Math.PI) / 180);

/** Metres east/north of ORIGIN → lat/lng. */
export function at(x: number, y: number) {
  return { lat: ORIGIN.lat + y / M_PER_DEG_LAT, lng: ORIGIN.lng + x / mPerDegLng(ORIGIN.lat) };
}

/**
 * Rides through waypoints (metres from ORIGIN) at `speed` m/s, one GPS fix every `every` seconds.
 */
export function ride(waypoints: [number, number][], opts: { speed?: number; every?: number; t0?: number; acc?: number } = {}): Pt[] {
  const speed = opts.speed ?? 6; // ~22 km/h
  const every = opts.every ?? 3;
  let t = opts.t0 ?? Date.UTC(2026, 11, 12, 9, 0, 0);
  const step = speed * every;
  const out: Pt[] = [];
  const push = (x: number, y: number) => out.push({ ...at(x, y), t, acc: opts.acc ?? 5 });
  push(...waypoints[0]);
  let carry = 0;
  for (let i = 1; i < waypoints.length; i++) {
    const [x0, y0] = waypoints[i - 1];
    const [x1, y1] = waypoints[i];
    const len = Math.hypot(x1 - x0, y1 - y0);
    let s = step - carry;
    while (s <= len) {
      t += every * 1000;
      push(x0 + ((x1 - x0) * s) / len, y0 + ((y1 - y0) * s) / len);
      s += step;
    }
    carry = len - (s - step);
  }
  return out;
}

export const square = (side: number, x = 0, y = 0): [number, number][] => [
  [x, y],
  [x + side, y],
  [x + side, y + side],
  [x, y + side],
  [x, y],
];

export const rect = (w: number, h: number, x = 0, y = 0): [number, number][] => [
  [x, y],
  [x + w, y],
  [x + w, y + h],
  [x, y + h],
  [x, y],
];
