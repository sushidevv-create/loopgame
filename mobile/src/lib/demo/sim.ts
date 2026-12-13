// Demo loop: a pretend bike ride, so the game can be tried without going outside.
// Feeds the ride screen GPS fixes along random loops (often through a rival's ground),
// at about 29 km/h on the bike or 11 km/h on foot, played back 8× faster than real time.
import type { Sport } from '../api.types';
import type { Fix } from '../location';

type P = { lat: number; lng: number };

const M_PER_DEG = 111_320;
const STEP_MS = 2000; // time between fixes, as the game sees it
/** Metres per fix (speed × 2 s), loop radius and hop length, per game. */
const PACE: Record<Sport, { step: number; r: [number, number]; hop: [number, number] }> = {
  bike: { step: 16, r: [200, 360], hop: [60, 250] }, // 8 m/s ≈ 29 km/h
  foot: { step: 6, r: [110, 200], hop: [30, 120] }, // 3 m/s ≈ 11 km/h
};
const TICK_MS = 250; // time between fixes on screen (8× faster)

let lastT = 0;

const rand = (a: number, b: number) => a + Math.random() * (b - a);

function move(p: P, bearing: number, m: number): P {
  const cos = Math.cos((p.lat * Math.PI) / 180);
  return { lat: p.lat + (Math.sin(bearing) * m) / M_PER_DEG, lng: p.lng + (Math.cos(bearing) * m) / (M_PER_DEG * cos) };
}

function distM(a: P, b: P) {
  const cos = Math.cos((a.lat * Math.PI) / 180);
  return Math.hypot((b.lat - a.lat) * M_PER_DEG, (b.lng - a.lng) * M_PER_DEG * cos);
}

function bearing(a: P, b: P) {
  const cos = Math.cos((a.lat * Math.PI) / 180);
  return Math.atan2(b.lat - a.lat, (b.lng - a.lng) * cos);
}

/** Points every `step` metres along a path. */
function densify(path: P[], step: number): P[] {
  const out: P[] = [];
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i];
    const b = path[i + 1];
    const n = Math.max(1, Math.round(distM(a, b) / step));
    for (let k = 0; k < n; k++) out.push({ lat: a.lat + ((b.lat - a.lat) * k) / n, lng: a.lng + ((b.lng - a.lng) * k) / n });
  }
  out.push(path[path.length - 1]);
  return out;
}

/** A loop that starts and ends at `from`, heading towards `towards` if given. */
function loopFrom(from: P, towards: P | null, sport: Sport): P[] {
  const { step, r: [a, b] } = PACE[sport];
  const r = rand(a, b);
  const dir = towards && distM(from, towards) < 2500 ? bearing(from, towards) : Math.random() * Math.PI * 2;
  const centre = move(from, dir, r);
  const startAngle = bearing(centre, from);
  const n = 9;
  const turn = Math.random() < 0.5 ? 1 : -1;
  const path: P[] = [from];
  for (let i = 1; i < n; i++) path.push(move(centre, startAngle + (turn * i * 2 * Math.PI) / n, r * rand(0.82, 1.15)));
  path.push(from);
  return densify(path, step);
}

/**
 * Starts the pretend ride at `start`. Calls `onFix` like the phone's GPS would.
 * `target` suggests where the next loop should go (e.g. a rival's nearest hexagon).
 * Returns a function that stops it.
 */
export function simulateRide(start: P, sport: Sport, onFix: (f: Fix) => void, target: (p: P) => Promise<P | null>): () => void {
  const { step, hop: [h1, h2] } = PACE[sport];
  let queue: P[] = [];
  let pos = start;
  let busy = false;
  let stopped = false;

  const plan = async () => {
    busy = true;
    // A short ride to somewhere new, then a loop from there.
    const hop = Math.random() < 0.6 ? densify([pos, move(pos, Math.random() * Math.PI * 2, rand(h1, h2))], step) : [pos];
    const from = hop[hop.length - 1];
    const towards = Math.random() < 0.55 ? await target(from) : null;
    queue = [...hop.slice(1), ...loopFrom(from, towards, sport).slice(1)];
    busy = false;
  };

  const id = setInterval(() => {
    if (stopped || busy) return;
    if (!queue.length) {
      plan();
      return;
    }
    const p = queue.shift()!;
    pos = p;
    lastT = Math.max(Date.now(), lastT + STEP_MS);
    const jitter = () => (Math.random() - 0.5) * 3e-5; // ~2 m of GPS wobble
    onFix({ lat: p.lat + jitter(), lng: p.lng + jitter(), t: lastT, acc: 5, speed: step / (STEP_MS / 1000) });
  }, TICK_MS);

  return () => {
    stopped = true;
    clearInterval(id);
  };
}
