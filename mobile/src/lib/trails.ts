// Each ride's trail, kept on this phone only, for activity thumbnails and the activity page.
// Raw GPS stays private: it is never sent anywhere beyond the ride upload itself.
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { LatLng } from './types';

const KEY = (rideId: string) => `loop.trail.${rideId}`;
const INDEX = 'loop.trails';
const MAX_POINTS = 600;
const KEEP_RIDES = 50;

/** Every nth point so a long ride still fits, coordinates rounded to ~1 m. */
function simplify(points: LatLng[]): [number, number][] {
  const step = Math.max(1, Math.ceil(points.length / MAX_POINTS));
  const out: [number, number][] = [];
  for (let i = 0; i < points.length; i += step) out.push([+points[i].latitude.toFixed(5), +points[i].longitude.toFixed(5)]);
  const last = points[points.length - 1];
  if (last && (points.length - 1) % step) out.push([+last.latitude.toFixed(5), +last.longitude.toFixed(5)]);
  return out;
}

export async function saveTrail(rideId: string, points: LatLng[]) {
  if (points.length < 2) return;
  try {
    await AsyncStorage.setItem(KEY(rideId), JSON.stringify(simplify(points)));
    const ids: string[] = JSON.parse((await AsyncStorage.getItem(INDEX)) ?? '[]');
    const next = [rideId, ...ids.filter((x) => x !== rideId)];
    for (const old of next.slice(KEEP_RIDES)) await AsyncStorage.removeItem(KEY(old));
    await AsyncStorage.setItem(INDEX, JSON.stringify(next.slice(0, KEEP_RIDES)));
  } catch {
    // A missing thumbnail is fine; never break finishing a ride over it.
  }
}

export async function loadTrail(rideId: string): Promise<LatLng[] | null> {
  try {
    const raw = await AsyncStorage.getItem(KEY(rideId));
    if (!raw) return null;
    return (JSON.parse(raw) as [number, number][]).map(([latitude, longitude]) => ({ latitude, longitude }));
  } catch {
    return null;
  }
}

export async function loadTrails(rideIds: string[]): Promise<Record<string, LatLng[]>> {
  const out: Record<string, LatLng[]> = {};
  await Promise.all(
    rideIds.map(async (id) => {
      const t = await loadTrail(id);
      if (t) out[id] = t;
    }),
  );
  return out;
}

/** A feed item's server preview ([[lat, lng], ...]) as map points. */
export const previewTrail = (p: [number, number][] | null | undefined): LatLng[] | null =>
  p && p.length > 1 ? p.map(([latitude, longitude]) => ({ latitude, longitude })) : null;
