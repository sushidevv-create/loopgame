// Demo mode: the whole game runs on the phone, with no sign-in and no server.
// Turned on with EXPO_PUBLIC_DEMO=1 at build time. Turn it OFF before real riders join:
// in demo mode a pretend ride (/ride?sim=1, used by the browser tests) can capture ground without riding.
export const DEMO = process.env.EXPO_PUBLIC_DEMO === '1';

/** The player's id in demo mode. */
export const DEMO_ME = 'demo-you';

/** Where the demo starts when the phone's location isn't available (neutral test location). */
export const DEMO_FALLBACK = { latitude: 52.3676, longitude: 4.9041 };

type Listener = () => void;
const listeners = new Set<Listener>();

/** Called whenever the demo map or standings change (your captures or a rival's). */
export function onDemoChange(fn: Listener): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

export function emitDemoChange() {
  listeners.forEach((fn) => fn());
}
