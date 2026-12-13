// Location on iPhone/Android (expo-location). The browser version is location.web.ts.
import * as Location from 'expo-location';

export type Fix = { lat: number; lng: number; t: number; acc: number | null; speed: number | null; mocked?: boolean };
export type Permission = 'granted' | 'denied' | 'undetermined';

const toFix = (l: Location.LocationObject): Fix => ({
  lat: l.coords.latitude,
  lng: l.coords.longitude,
  t: l.timestamp,
  acc: l.coords.accuracy,
  speed: l.coords.speed,
  mocked: l.mocked,
});

export async function permissionState(): Promise<Permission> {
  const { status } = await Location.getForegroundPermissionsAsync();
  return status === 'granted' ? 'granted' : status === 'denied' ? 'denied' : 'undetermined';
}

export async function requestPermission(): Promise<Permission> {
  const { status } = await Location.requestForegroundPermissionsAsync();
  return status === 'granted' ? 'granted' : status === 'denied' ? 'denied' : 'undetermined';
}

export async function currentPosition(): Promise<Fix | null> {
  try {
    const last = await Location.getLastKnownPositionAsync({ maxAge: 60_000 });
    if (last) return toFix(last);
    return toFix(await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.Balanced }));
  } catch {
    return null;
  }
}

/** Streams GPS fixes while riding. Returns a function that stops it. */
export function watchPosition(onFix: (f: Fix) => void, onError?: (message: string, fatal: boolean) => void): () => void {
  let sub: Location.LocationSubscription | null = null;
  let stopped = false;
  Location.watchPositionAsync(
    { accuracy: Location.Accuracy.BestForNavigation, timeInterval: 2000, distanceInterval: 5 },
    (l) => onFix(toFix(l)),
    (reason) => onError?.(reason, false),
  )
    .then((s) => {
      if (stopped) s.remove();
      else sub = s;
    })
    .catch((e) => onError?.(e instanceof Error ? e.message : String(e), true));
  return () => {
    stopped = true;
    sub?.remove();
  };
}
