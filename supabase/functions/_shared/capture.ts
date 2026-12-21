// LOOP capture engine — pure functions, no database access.
// Runs inside the `ride` edge function (Deno) and in the Node tests.
//
// Model: two ways to capture.
// 1. Path: every hexagon the rider's GPS line passes through (on believable steps:
//    good accuracy, no speed spike or vehicle jump) becomes theirs as they go.
// 2. Loop bonus: a rider's "open trail" is every GPS point since their last closed loop.
//    When the trail comes back within CLOSE_DIST_M of an earlier point, after at
//    least MIN_LOOP_LEN_M of riding, the loop closes. Every hexagon inside the loop,
//    plus the hexagons along it, becomes the rider's. The trail then restarts there.

import { cellToBoundary, cellToLatLng, latLngToCell, polygonToCells } from "h3-js";

export const RULES = {
  /** Bike map: H3 resolution 10, hexagons about 130 m across (~0.015 km² each). See H3_RES for On foot. */
  h3Res: 10,
  /** Points with a worse GPS accuracy (metres) are ignored. */
  maxAccuracyM: 30,
  /** Faster than this (60 km/h) is not a bike: the point is a spike or the rider used a vehicle. */
  maxSpeedMps: 60 / 3.6,
  /** How close you must come back to an earlier point to close a loop. */
  closeDistM: 35,
  /** Minimum ride length inside a loop, so circling a lamppost doesn't count. */
  minLoopLenM: 400,
  /** Loops smaller than this capture nothing. */
  minAreaKm2: 0.01,
  /** Loops bigger than this capture nothing (stops huge countryside loops). */
  maxAreaKm2: 3,
  /** Movements shorter than this between points are treated as standing still (GPS jitter). */
  minStepM: 5,
  /** Sustained speed is measured over at least this long (straight line), so GPS noise can't fake it. */
  vehicleWindowS: 15,
  /** After vehicle speed, nothing counts until the player has been at walking pace this long. */
  vehicleCooldownMs: 180_000,
  /** Moves this long before vehicle speed don't count either (getting on a bus or into a car). */
  vehicleHoldMs: 60_000,
  /** Step check (phones that count steps): over this long, moving this far with too few steps is a vehicle. */
  stepWindowS: 60,
  stepMinDistM: 80,
  /** Fewer steps than this per metre is not walking (a walking stride gives about 1.3 per metre). */
  stepMinPerM: 0.25,
  /** After a vehicle, this long of real walking (steps at this rate or more) ends the wait early. */
  walkConfirmS: 15,
  walkStepsPerS: 1,
  /** Safety cap on the open trail. */
  maxTrailPoints: 4000,
};

/** A GPS point. `steps`: the phone's step count since the walk started, when the phone counts steps. */
export type Pt = { lat: number; lng: number; t: number; acc?: number | null; steps?: number | null };

/** Two separate games: cycling, and running/walking ("foot"). */
export type Sport = "bike" | "foot";
export const SPORTS: Sport[] = ["bike", "foot"];
export const isSport = (v: unknown): v is Sport => v === "bike" || v === "foot";

/** Fastest believable speed per sport. Faster points are spikes or vehicles (or a bike on the foot map). */
export const MAX_SPEED_MPS: Record<Sport, number> = { bike: 60 / 3.6, foot: 20 / 3.6 };

/**
 * Hexagon size per game. On foot covers less ground, so its map uses smaller cells:
 * resolution 11 is about 50 m across (~0.002 km² each), 7× smaller in area than bike's resolution 10.
 */
export const H3_RES: Record<Sport, number> = { bike: 10, foot: 11 };

export type LoopStatus = "captured" | "too_small" | "too_big";

export type Loop = {
  status: LoopStatus;
  areaKm2: number;
  /** The loop's points, first to last. */
  ring: Pt[];
};

export type Analysis = {
  loops: Loop[];
  /** Index (into the input array) where the open trail now starts. */
  restartIndex: number;
  /** Distance ridden on trails that are now finished (closed loops or broken by a jump). */
  bankedDistanceM: number;
  /** Distance ridden on the trail that is still open. */
  openDistanceM: number;
  /** Times the trail was cut because of an impossible jump (vehicle, teleport). */
  breaks: number;
  /** Every believable step of the trail, in order: the path whose hexagons the rider takes. */
  steps: Step[];
  /** Until when (ms) nothing counts because the player moved at vehicle speed; null if not in a vehicle. */
  vehicleUntil: number | null;
};

/**
 * When the player was in a vehicle. Two signs:
 * - speed: straight-line speed above the game's limit, sustained over RULES.vehicleWindowS
 *   (lone GPS spikes are dropped first, so one bad fix can't trigger it);
 * - steps (phones that count steps): moving RULES.stepMinDistM or more over RULES.stepWindowS
 *   with almost no steps: a slow bus or a car in traffic.
 * Each sign blocks from RULES.vehicleHoldMs before it until RULES.vehicleCooldownMs after it, or until
 * the phone counts real walking again (RULES.walkConfirmS of steady steps), whichever comes first.
 */
export function vehicleSpans(input: Pt[], sport: Sport): { start: number; end: number }[] {
  const max = MAX_SPEED_MPS[sport];
  const good = input.filter((p) => p.acc == null || p.acc <= RULES.maxAccuracyM);
  const clean: Pt[] = [];
  for (let k = 0; k < good.length; k++) {
    const p = good[k];
    const prev = clean[clean.length - 1];
    const next = good[k + 1];
    if (prev) {
      if (p.t <= prev.t) continue;
      const dt = (p.t - prev.t) / 1000;
      const fast = distM(prev, p) / dt > max;
      if (fast && !next) continue; // last point and too fast: spike or jump, decided on the next upload
      const dt2 = next ? (next.t - prev.t) / 1000 : 0;
      if (fast && next && dt2 > 0 && distM(prev, next) / dt2 <= max) continue; // lone spike
    }
    clean.push(p);
  }

  // Each sign: when it was seen (t) and how far back it blocks (from).
  const signs: { t: number; from: number }[] = [];
  // Speed.
  let j = 0;
  for (let k = 1; k < clean.length; k++) {
    while (j + 1 < k && (clean[k].t - clean[j + 1].t) / 1000 >= RULES.vehicleWindowS) j++;
    const dt = (clean[k].t - clean[j].t) / 1000;
    if (dt >= RULES.vehicleWindowS && distM(clean[j], clean[k]) / dt > max) signs.push({ t: clean[k].t, from: clean[k].t - RULES.vehicleHoldMs });
  }
  // Steps.
  const counted = clean.filter((p) => p.steps != null && Number.isFinite(p.steps));
  j = 0;
  for (let k = 1; k < counted.length; k++) {
    while (j + 1 < k && (counted[k].t - counted[j + 1].t) / 1000 >= RULES.stepWindowS) j++;
    const a = counted[j];
    const b = counted[k];
    const steps = (b.steps as number) - (a.steps as number);
    if ((b.t - a.t) / 1000 < RULES.stepWindowS || steps < 0) continue; // too short, or the counter restarted
    const d = distM(a, b);
    // The whole window wasn't walking: block from before its start.
    if (d >= RULES.stepMinDistM && steps < d * RULES.stepMinPerM) signs.push({ t: b.t, from: a.t - RULES.vehicleHoldMs });
  }
  signs.sort((x, y) => x.t - y.t);
  const events = signs.map((x) => x.t);

  // Real walking after an event ends its wait early.
  const walkedBy = (e: number): number | null => {
    for (let k = 0; k < counted.length; k++) {
      const a = counted[k];
      if (a.t < e) continue;
      for (let m = k + 1; m < counted.length; m++) {
        const b = counted[m];
        const dt = (b.t - a.t) / 1000;
        if (dt < RULES.walkConfirmS) continue;
        const steps = (b.steps as number) - (a.steps as number);
        const clear = !events.some((x) => x > a.t && x <= b.t);
        if (steps >= dt * RULES.walkStepsPerS && clear) return b.t;
        break;
      }
    }
    return null;
  };
  return signs.map(({ t, from }) => ({ start: from, end: Math.min(t + RULES.vehicleCooldownMs, walkedBy(t) ?? Infinity) }));
}

/** When each vehicle block ends (for tests and tools). */
export const vehicleTimes = (input: Pt[], sport: Sport) => vehicleSpans(input, sport).map((s) => s.end);

/** One believable move between two accepted GPS points. */
export type Step = { a: Pt; b: Pt };

const R = 6371008.8; // mean Earth radius, metres
const toRad = (d: number) => (d * Math.PI) / 180;

export function distM(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const s =
    Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}

/** Area of a ring in km², using a local flat projection (fine for loops of a few km). */
export function ringAreaKm2(ring: { lat: number; lng: number }[]): number {
  if (ring.length < 3) return 0;
  const lat0 = ring.reduce((s, p) => s + p.lat, 0) / ring.length;
  const kx = (Math.PI / 180) * R * Math.cos(toRad(lat0));
  const ky = (Math.PI / 180) * R;
  let sum = 0;
  for (let i = 0; i < ring.length; i++) {
    const a = ring[i];
    const b = ring[(i + 1) % ring.length];
    sum += a.lng * kx * (b.lat * ky) - b.lng * kx * (a.lat * ky);
  }
  return Math.abs(sum) / 2 / 1e6;
}

function makeLoop(ring: Pt[]): Loop {
  const areaKm2 = ringAreaKm2(ring);
  let status: LoopStatus = "captured";
  if (areaKm2 < RULES.minAreaKm2) status = "too_small";
  else if (areaKm2 > RULES.maxAreaKm2) status = "too_big";
  return { status, areaKm2, ring };
}

type IPt = Pt & { i: number };
const plain = ({ lat, lng, t, acc }: IPt): Pt => ({ lat, lng, t, acc });

/**
 * Walks the open trail and finds every loop that closes in it.
 * Stateless: the server re-runs it on the whole open trail after each upload,
 * so a point that can't be judged yet (a fast jump at the very end) is simply
 * judged next time, when the following point has arrived.
 */
export function analyzeTrail(
  input: Pt[],
  sport: Sport = "bike",
  opts: {
    /** Index where the open trail starts. Points before it are context: used only to spot vehicle speed. */
    from?: number;
    /** Points after this time are still being checked for vehicle speed: no loops or path from them yet. */
    settledT?: number;
  } = {},
): Analysis {
  const maxSpeed = MAX_SPEED_MPS[sport];
  const from = opts.from ?? 0;
  const settledT = opts.settledT ?? Infinity;
  const vehicles = vehicleSpans(input, sport);
  // In a vehicle: from a little before the sign until the wait after it has passed.
  const inVehicle = (t: number) => vehicles.some((v) => t >= v.start && t <= v.end);
  const pts: IPt[] = [];
  input.forEach((p, i) => {
    if (i >= from && (p.acc == null || p.acc <= RULES.maxAccuracyM)) pts.push({ ...p, i });
  });

  const loops: Loop[] = [];
  const steps: Step[] = [];
  let run: IPt[] = [];
  let cum: number[] = [];
  let restartIndex = from;
  let banked = 0;
  let breaks = 0;

  const restartAt = (p: IPt) => {
    banked += cum.length ? cum[cum.length - 1] : 0;
    run = [p];
    cum = [0];
    restartIndex = p.i;
  };

  for (let k = 0; k < pts.length; k++) {
    const p = pts[k];
    if (run.length === 0) {
      run = [p];
      cum = [0];
      restartIndex = p.i;
      continue;
    }
    const last = run[run.length - 1];
    const dt = (p.t - last.t) / 1000;
    if (dt <= 0) continue; // duplicate or out-of-order point
    if (inVehicle(p.t)) {
      // Bus, car, train: nothing counts, and no loop can run through it.
      restartAt(p);
      continue;
    }
    const d = distM(last, p);
    const settled = p.t <= settledT;

    if (d / dt > maxSpeed) {
      const next = pts[k + 1];
      if (!next) break; // can't tell spike from jump yet: decide on the next upload
      const dt2 = (next.t - last.t) / 1000;
      if (dt2 > 0 && distM(last, next) / dt2 <= maxSpeed) continue; // lone GPS spike: skip it
      breaks++;
      restartAt(p); // real jump: the trail can't be closed across it
      continue;
    }

    if (d < Math.max(RULES.minStepM, (p.acc ?? 0) / 2)) continue; // standing still, or GPS jitter

    if (settled) steps.push({ a: plain(last), b: plain(p) });
    run.push(p);
    cum.push(cum[cum.length - 1] + d);
    const n = run.length - 1;
    if (!settled) continue; // still being checked: counts toward distance, closes nothing yet

    // Loop check: earliest earlier point we've come back to, with enough riding in between.
    for (let j = 0; j < n; j++) {
      if (cum[n] - cum[j] < RULES.minLoopLenM) break; // cum grows with j, so later j are shorter
      if (distM(run[j], p) <= RULES.closeDistM) {
        loops.push(makeLoop(run.slice(j, n + 1)));
        restartAt(p);
        break;
      }
    }

    if (run.length > RULES.maxTrailPoints) restartAt(p);
  }

  return {
    loops,
    restartIndex,
    bankedDistanceM: banked,
    openDistanceM: cum.length ? cum[cum.length - 1] : 0,
    breaks,
    steps,
    vehicleUntil: vehicles.length ? Math.max(...vehicles.map((v) => v.end)) : null,
  };
}

/** Calls `add` for every hexagon on the straight line from a to b. */
function lineCells(a: { lat: number; lng: number }, b: { lat: number; lng: number }, sport: Sport, add: (cell: string) => void) {
  const res = H3_RES[sport];
  // Sample finer than a hexagon edge (~66 m at res 10, ~25 m at res 11) so no cell on the line is skipped.
  const stepM = sport === "foot" ? 10 : 25;
  const n = Math.max(1, Math.ceil(distM(a, b) / stepM));
  for (let s = 0; s <= n; s++) {
    const f = s / n;
    add(latLngToCell(a.lat + (b.lat - a.lat) * f, a.lng + (b.lng - a.lng) * f, res));
  }
}

/** Hexagons a captured loop takes on one game's map: everything inside it, plus every hexagon on its path. */
export function cellsForLoop(ring: Pt[], sport: Sport = "bike"): string[] {
  const cells = new Set<string>(polygonToCells([ring.map((p) => [p.lat, p.lng])], H3_RES[sport]));
  for (let i = 0; i < ring.length; i++) lineCells(ring[i], ring[(i + 1) % ring.length], sport, (c) => cells.add(c));
  return [...cells];
}

/**
 * Hexagons a path passes through, each with the time the rider was last there (ms).
 * Only steps ending after `sinceT` count, so re-analysing an open trail doesn't re-take old ground.
 */
export function cellsForPath(steps: Step[], sport: Sport = "bike", sinceT = -Infinity): Map<string, number> {
  const cells = new Map<string, number>();
  for (const { a, b } of steps) {
    if (b.t <= sinceT) continue;
    lineCells(a, b, sport, (c) => cells.set(c, Math.max(cells.get(c) ?? 0, b.t)));
  }
  return cells;
}

/**
 * Whether a path pass at time `passT` takes a hexagon: free hexagons always, a rival's only if
 * they captured it before you passed (so re-checking an old pass never undoes their later capture).
 */
export function pathTakes(prev: { owner: string; at: number } | undefined, me: string, passT: number): boolean {
  if (!prev) return true;
  if (prev.owner === me) return false;
  return prev.at < passT;
}

/** Centre and outline of a hexagon, stored so the app can draw it without H3. */
export function cellGeometry(cell: string): { lat: number; lng: number; boundary: [number, number][] } {
  const [lat, lng] = cellToLatLng(cell);
  const boundary = cellToBoundary(cell).map(
    ([la, ln]) => [Math.round(la * 1e6) / 1e6, Math.round(ln * 1e6) / 1e6] as [number, number],
  );
  return { lat, lng, boundary };
}
