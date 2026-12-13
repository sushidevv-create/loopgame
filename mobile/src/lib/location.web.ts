// Location in the browser. Uses the phone's GPS through the standard Geolocation API,
// always in high-accuracy mode (expo-location's web version doesn't turn that on).
// Works only while the page is open and the screen is on.

export type Fix = { lat: number; lng: number; t: number; acc: number | null; speed: number | null; mocked?: boolean };
export type Permission = 'granted' | 'denied' | 'undetermined';
/** 'background': keeps recording with the screen off. 'foreground': only while the app is on screen. */
export type RecordingMode = 'background' | 'foreground';

const toFix = (p: GeolocationPosition): Fix => ({
  lat: p.coords.latitude,
  lng: p.coords.longitude,
  t: p.timestamp || Date.now(),
  acc: Number.isFinite(p.coords.accuracy) ? p.coords.accuracy : null,
  speed: p.coords.speed,
});

const hasGeo = () => typeof navigator !== 'undefined' && 'geolocation' in navigator;

export async function permissionState(): Promise<Permission> {
  if (!hasGeo()) return 'denied';
  try {
    const s = await navigator.permissions.query({ name: 'geolocation' as PermissionName });
    return s.state === 'granted' ? 'granted' : s.state === 'denied' ? 'denied' : 'undetermined';
  } catch {
    return 'undetermined';
  }
}

/** Shows the browser's location prompt (if it hasn't been answered yet). */
export function requestPermission(): Promise<Permission> {
  if (!hasGeo()) return Promise.resolve('denied');
  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      () => resolve('granted'),
      (err) => resolve(err.code === err.PERMISSION_DENIED ? 'denied' : 'granted'),
      { enableHighAccuracy: true, timeout: 15_000, maximumAge: 60_000 },
    );
  });
}

export function currentPosition(): Promise<Fix | null> {
  if (!hasGeo()) return Promise.resolve(null);
  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (p) => resolve(toFix(p)),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: 10_000, maximumAge: 30_000 },
    );
  });
}

/** Streams GPS fixes while riding. Browsers only record while the page is on screen (`onMode` says so). */
export function watchPosition(
  onFix: (f: Fix) => void,
  onError?: (message: string, fatal: boolean) => void,
  onMode?: (mode: RecordingMode) => void,
): () => void {
  onMode?.('foreground');
  if (!hasGeo()) {
    onError?.('This browser has no location support.', true);
    return () => {};
  }
  const id = navigator.geolocation.watchPosition(
    (p) => onFix(toFix(p)),
    (err) => {
      if (err.code === err.PERMISSION_DENIED) onError?.('Location is blocked for this site. Allow it in your browser settings.', true);
      else onError?.('Weak GPS signal', false);
    },
    { enableHighAccuracy: true, maximumAge: 0, timeout: 20_000 },
  );
  return () => navigator.geolocation.clearWatch(id);
}
