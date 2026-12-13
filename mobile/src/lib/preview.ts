// Live preview of the hexagons a loop would capture if the rider closed it now.
// Uses the same hexagon maths as the server, loaded only when a ride needs it.
// The server still decides what is actually captured.
import type { Sport } from './api.types';
import type { LatLng } from './types';

export type PreviewHex = { h3: string; boundary: [number, number][] };

type Engine = typeof import('../../../supabase/functions/_shared/capture.ts');
let engine: Promise<Engine> | null = null;
const load = () => (engine ??= import('../../../supabase/functions/_shared/capture.ts'));

/** Starts loading the hexagon maths in the background (call when a ride starts). */
export function preloadPreview() {
  load().catch(() => {
    engine = null;
  });
}

/**
 * Hexagons inside the loop formed by `ring` (closed back to its first point), on one game's map.
 * Returns [] when the loop is outside the size limits, so the preview never promises what won't count.
 */
export async function previewCells(ring: LatLng[], sport: Sport): Promise<PreviewHex[]> {
  if (ring.length < 3) return [];
  const e = await load();
  const pts = ring.map((p) => ({ lat: p.latitude, lng: p.longitude, t: 0 }));
  const { ringAreaKm2, cellsForLoop, cellGeometry, RULES } = e;
  const area = ringAreaKm2(pts);
  if (area < RULES.minAreaKm2 || area > RULES.maxAreaKm2) return [];
  return cellsForLoop(pts, sport).map((h3) => ({ h3, boundary: cellGeometry(h3).boundary }));
}
