// Location on iPhone/Android (expo-location). The browser version is location.web.ts.
//
// iPhone: with "Always" location permission, rides record through a background location task,
// so recording carries on with the screen locked. Without it (or on Android for now), rides use a
// foreground watch, which stops when the screen turns off.
import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import { Platform } from 'react-native';

export type Fix = { lat: number; lng: number; t: number; acc: number | null; speed: number | null; mocked?: boolean };
export type Permission = 'granted' | 'denied' | 'undetermined';
/** 'background': keeps recording with the screen off. 'foreground': only while the app is on screen. */
export type RecordingMode = 'background' | 'foreground';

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

const RIDE_TASK = 'loop-ride-location';
const taskListeners = new Set<(f: Fix) => void>();

// Must be defined at the top level of a module loaded at start-up (app/_layout.tsx imports this file),
// so iOS can deliver locations while the app is in the background.
TaskManager.defineTask<{ locations: Location.LocationObject[] }>(RIDE_TASK, async ({ data, error }) => {
  if (error || !data?.locations) return;
  for (const l of data.locations) {
    const f = toFix(l);
    taskListeners.forEach((fn) => fn(f));
  }
});

async function stopRideTask() {
  try {
    if (await Location.hasStartedLocationUpdatesAsync(RIDE_TASK)) await Location.stopLocationUpdatesAsync(RIDE_TASK);
  } catch {
    // Not running: nothing to stop.
  }
}

/** Asks for "Always" location on iPhone, needed to keep recording with the screen off. */
async function backgroundAllowed(): Promise<boolean> {
  if (Platform.OS !== 'ios') return false;
  try {
    const now = await Location.getBackgroundPermissionsAsync();
    if (now.status === 'granted') return true;
    if (!now.canAskAgain) return false;
    return (await Location.requestBackgroundPermissionsAsync()).status === 'granted';
  } catch {
    return false;
  }
}

/**
 * Streams GPS fixes while riding. Returns a function that stops it.
 * `onMode` says whether recording will continue with the screen off.
 */
export function watchPosition(
  onFix: (f: Fix) => void,
  onError?: (message: string, fatal: boolean) => void,
  onMode?: (mode: RecordingMode) => void,
): () => void {
  let stopped = false;
  let stopForeground: (() => void) | null = null;
  const listener = (f: Fix) => {
    if (!stopped) onFix(f);
  };
  (async () => {
    if (await backgroundAllowed()) {
      if (stopped) return;
      taskListeners.add(listener);
      await stopRideTask(); // a task left over from a ride that ended badly
      await Location.startLocationUpdatesAsync(RIDE_TASK, {
        accuracy: Location.Accuracy.BestForNavigation,
        activityType: Location.ActivityType.Fitness,
        timeInterval: 2000,
        distanceInterval: 5,
        pausesUpdatesAutomatically: false,
        showsBackgroundLocationIndicator: true,
      });
      if (stopped) {
        stopRideTask();
        return;
      }
      onMode?.('background');
    } else {
      if (stopped) return;
      stopForeground = foregroundWatch(listener, onError);
      onMode?.('foreground');
    }
  })().catch((e) => {
    if (!stopped) onError?.(e instanceof Error ? e.message : String(e), true);
  });
  return () => {
    stopped = true;
    taskListeners.delete(listener);
    stopForeground?.();
    if (taskListeners.size === 0) stopRideTask();
  };
}

function foregroundWatch(onFix: (f: Fix) => void, onError?: (message: string, fatal: boolean) => void): () => void {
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
