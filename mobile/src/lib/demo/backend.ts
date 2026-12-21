// Demo backend: the same game as the server, played entirely on this phone.
// Uses the real capture engine (supabase/functions/_shared/capture.ts), so loops, hexes
// and steals follow exactly the same rules as the live game. Computer rivals ride loops
// near you while the app is open. Everything is saved in this browser only.
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Loop, Pt, Step } from '../../../../supabase/functions/_shared/capture.ts';
import type {
  CaptureEvent,
  FeedbackContext,
  FeedItem,
  Hex,
  ImportResponse,
  FollowRequest,
  FollowStatus,
  LeaderRow,
  MyStats,
  MyToday,
  PointsResponse,
  Profile,
  Rider,
  RiderRow,
  RideFile,
  RideRow,
  SeasonRow,
  Sport,
  UploadPoint,
} from '../api.types';
import { DEMO_ME, emitDemoChange } from './flag';
import { SPORTS as OPEN } from '../sport';

// The capture engine (with the H3 hexagon maths, ~220 KB) is loaded on demand, the same way the ride
// screen's live preview loads it, so it stays out of the start-up download. Every state change goes
// through load(), which waits for it.
type Engine = typeof import('../../../../supabase/functions/_shared/capture.ts');
let E!: Engine;
const engineReady = import('../../../../supabase/functions/_shared/capture.ts').then((m) => {
  E = m;
});
const KEY = 'loop.demo.v5'; // v5: back to the dark/lime colours; On foot uses 50 m hexagons
const SPORTS: Sport[] = ['bike', 'foot'];
const OPEN_SPORTS: Sport[] = OPEN;
const POINTS = [100, 80, 65, 50, 40, 30, 25, 20, 15, 10];
// Rival colours: the rider palette without Lime, which is your default, plus yellow so seven rivals stay distinct.
const PALETTE = ['#FF8A4C', '#5AA9FF', '#A78BFA', '#F472B6', '#2DD4BF', '#FACC15', '#FB7185'];
const RIVALS: { id: string; username: string; sport: Sport }[] = [
  { id: 'rival-1', username: 'mila_rides', sport: 'bike' },
  { id: 'rival-2', username: 'kees.cycles', sport: 'bike' },
  { id: 'rival-3', username: 'ana_spins', sport: 'bike' },
  { id: 'rival-4', username: 'tom_vdb', sport: 'bike' },
  { id: 'rival-5', username: 'lotte_loops', sport: 'bike' },
  { id: 'rival-6', username: 'ravi.rolls', sport: 'bike' },
  { id: 'rival-7', username: 'jess_runs', sport: 'foot' },
  { id: 'rival-8', username: 'pieter.paces', sport: 'foot' },
  { id: 'rival-9', username: 'noor_walks', sport: 'foot' },
  { id: 'rival-10', username: 'sam_strides', sport: 'foot' },
  { id: 'rival-11', username: 'yuki.jogs', sport: 'foot' },
];
/** Loop sizes (radius in metres) and how far from you rivals roam, per game. */
const SCALE: Record<Sport, { r: [number, number]; roam: number }> = {
  bike: { r: [170, 380], roam: 2200 },
  foot: { r: [90, 200], roam: 1200 },
};
const RIVAL_TICK_MS = 20_000;
/** Rivals stop growing past this, so the map stays playable. */
const RIVAL_MAX_HEXES: Record<Sport, number> = { bike: 260, foot: 800 }; // foot cells are ~7× smaller

/** `at`: when the owner took it (ms), so a later re-check of an old path pass never steals it back. */
type Owned = { owner: string; lat: number; lng: number; boundary: [number, number][]; at?: number };
/** trail holds a few minutes of context before the open trail; `from` is where the open trail starts. */
type DemoRide = RideRow & { trail: Pt[]; banked: number; lastT: number; from?: number };
type Follow = { from: string; to: string; status: 'pending' | 'accepted'; at: number };
type DemoRider = { id: string; username: string; color: string; sport?: Sport };
type DemoActivity = Omit<FeedItem, 'username' | 'color'>;
type PerSport<T> = Record<Sport, T>;

type State = {
  v: 2;
  me: Profile;
  rivals: DemoRider[];
  anchor: { lat: number; lng: number } | null;
  round: string;
  hexes: PerSport<Record<string, Owned>>;
  /** Hexes held by each rider at the end of each finished day, per game. */
  history: PerSport<Record<string, Record<string, number>>>;
  rides: DemoRide[];
  follows?: Follow[];
  /** Your profile is private unless you switch it off. */
  myPrivate?: boolean;
  followCode?: string;
  /** Players you blocked. */
  blocks?: string[];
  reports?: { id: string; reason: string; note: string; at: string }[];
  birthYear?: number;
  hideM?: number;
  /** Your photo, as a data URL (demo mode keeps it on this device). */
  avatar?: string | null;
  /** Computer riders' recent activities, for the Home feed. */
  feed?: DemoActivity[];
  feedback: { message: string; context: FeedbackContext; at: string }[];
  lastTick: number;
};

const today = () => new Date().toISOString().slice(0, 10);
const monthStart = () => today().slice(0, 8) + '01';
const rid = () => Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
const rand = (a: number, b: number) => a + Math.random() * (b - a);
const pick = <T>(xs: T[]): T => xs[Math.floor(Math.random() * xs.length)];

function newCode() {
  const abc = 'abcdefghjkmnpqrstuvwxyz23456789';
  return Array.from({ length: 8 }, () => abc[Math.floor(Math.random() * abc.length)]).join('');
}

function fresh(): State {
  const me: Profile = { id: DEMO_ME, username: 'rider_' + Math.random().toString(36).slice(2, 8), color: '#C6F432', onboarded: false };
  const rivals = RIVALS.map((r, i) => ({ ...r, color: PALETTE[i % PALETTE.length] }));
  // A season so far: rivals' results on each earlier day this month.
  const history: PerSport<Record<string, Record<string, number>>> = { bike: {}, foot: {} };
  const start = new Date(monthStart() + 'T00:00:00Z');
  for (let d = new Date(start); d.toISOString().slice(0, 10) < today(); d.setUTCDate(d.getUTCDate() + 1)) {
    for (const sport of SPORTS) {
      const day: Record<string, number> = {};
      rivals.forEach((r) => {
        if (r.sport === sport && Math.random() < 0.8) day[r.id] = Math.round(sport === 'bike' ? rand(8, 140) : rand(4, 60));
      });
      history[sport][d.toISOString().slice(0, 10)] = day;
    }
  }
  return { v: 2, me, rivals, anchor: null, round: today(), hexes: { bike: {}, foot: {} }, history, rides: [], feedback: [], lastTick: Date.now() };
}

// ---------------------------------------------------------------------------
// Loading, saving, the rival clock
// ---------------------------------------------------------------------------

let state: State | null = null;
let loading: Promise<State> | null = null;
let saveTimer: ReturnType<typeof setTimeout> | null = null;
let ticker: ReturnType<typeof setInterval> | null = null;

function save() {
  if (saveTimer) return;
  saveTimer = setTimeout(() => {
    saveTimer = null;
    if (state) AsyncStorage.setItem(KEY, JSON.stringify(state)).catch(() => {});
  }, 400);
}

function changed() {
  save();
  emitDemoChange();
}

/** Saves right away (no 0.4 s wait), for changes that must survive the app closing straight after. */
async function saveNow() {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = null;
  if (state) await AsyncStorage.setItem(KEY, JSON.stringify(state)).catch(() => {});
  emitDemoChange();
}

async function load(): Promise<State> {
  await engineReady;
  if (state) return state;
  if (!loading) {
    loading = (async () => {
      let s: State | null = null;
      try {
        const raw = await AsyncStorage.getItem(KEY);
        if (raw) s = JSON.parse(raw) as State;
      } catch {
        s = null;
      }
      state = s?.v === 2 ? s : fresh();
      rollDay(state);
      catchUp(state);
      save();
      if (!ticker) {
        ticker = setInterval(() => {
          if (!state) return;
          if (rollDay(state)) changed();
          if (rivalMove(state)) changed();
          state.lastTick = Date.now();
        }, RIVAL_TICK_MS);
      }
      return state;
    })();
  }
  return loading;
}

/** Starts the demo over: new name, new rivals, empty map. */
export async function resetDemo() {
  state = fresh();
  await AsyncStorage.setItem(KEY, JSON.stringify(state));
  emitDemoChange();
}

/** At midnight UTC the round closes: today's holdings go into the season, the map empties. */
function rollDay(s: State): boolean {
  if (s.round === today()) return false;
  for (const sport of SPORTS) {
    const counts: Record<string, number> = {};
    Object.values(s.hexes[sport]).forEach((h) => (counts[h.owner] = (counts[h.owner] ?? 0) + 1));
    if (s.round >= monthStart()) s.history[sport][s.round] = counts;
    // Keep only this month's history.
    Object.keys(s.history[sport]).forEach((d) => {
      if (d < monthStart()) delete s.history[sport][d];
    });
  }
  s.hexes = { bike: {}, foot: {} };
  s.round = today();
  s.rides.forEach((r) => {
    if (r.status === 'active') Object.assign(r, { status: 'finished', ended_at: new Date().toISOString(), trail: [] });
  });
  if (s.anchor) seedRivals(s, s.anchor, 1);
  return true;
}

/** Rivals keep riding while the app is closed (a few loops' worth, not a whole day). */
function catchUp(s: State) {
  const missed = Math.min(12, Math.floor((Date.now() - s.lastTick) / (RIVAL_TICK_MS * 3)));
  for (let i = 0; i < missed; i++) rivalMove(s);
  s.lastTick = Date.now();
}

// ---------------------------------------------------------------------------
// Territory
// ---------------------------------------------------------------------------

const M_PER_DEG = 111_320;

/** A rough circle of points around `c`, `r` metres across, as a closed loop. */
function ringAround(c: { lat: number; lng: number }, r: number, n = 8): Pt[] {
  const cos = Math.cos((c.lat * Math.PI) / 180);
  const start = Math.random() * Math.PI * 2;
  const ring: Pt[] = [];
  for (let i = 0; i < n; i++) {
    const a = start + (i / n) * Math.PI * 2;
    const rr = r * rand(0.8, 1.15);
    ring.push({ lat: c.lat + (Math.sin(a) * rr) / M_PER_DEG, lng: c.lng + (Math.cos(a) * rr) / (M_PER_DEG * cos), t: 0 });
  }
  return ring;
}

function offset(c: { lat: number; lng: number }, maxM: number) {
  const a = Math.random() * Math.PI * 2;
  const d = Math.sqrt(Math.random()) * maxM;
  const cos = Math.cos((c.lat * Math.PI) / 180);
  return { lat: c.lat + (Math.sin(a) * d) / M_PER_DEG, lng: c.lng + (Math.cos(a) * d) / (M_PER_DEG * cos) };
}

/** Gives `owner` every hexagon of a loop on one game's map. Returns how many were new to them and whom they came from. */
function take(s: State, sport: Sport, owner: string, ring: Pt[]) {
  const map = s.hexes[sport];
  let gained = 0;
  const from = new Map<string, number>();
  for (const c of E.cellsForLoop(ring, sport)) {
    const prev = map[c]?.owner;
    if (prev === owner) continue;
    gained++;
    if (prev) from.set(prev, (from.get(prev) ?? 0) + 1);
    const g = E.cellGeometry(c);
    map[c] = { owner, lat: g.lat, lng: g.lng, boundary: g.boundary, at: Date.now() };
  }
  return { gained, from };
}

/** Path capture: hexagons on `steps` (ending after `sinceT`) that `owner` takes. Same rule as the server. */
function takePath(s: State, sport: Sport, owner: string, steps: Step[], sinceT = -Infinity) {
  const map = s.hexes[sport];
  let gained = 0;
  for (const [c, passT] of E.cellsForPath(steps, sport, sinceT)) {
    if (!E.pathTakes(map[c] && { owner: map[c].owner, at: map[c].at ?? 0 }, owner, passT)) continue;
    const g = E.cellGeometry(c);
    map[c] = { owner, lat: g.lat, lng: g.lng, boundary: g.boundary, at: Math.min(passT, Date.now()) };
    gained++;
  }
  return gained;
}

/** A rival's ride that doesn't close: a few straight legs from `c`, `lenM` long in total. */
function pathFrom(c: { lat: number; lng: number }, lenM: number): Step[] {
  const cos = Math.cos((c.lat * Math.PI) / 180);
  const legs = 3;
  let heading = Math.random() * Math.PI * 2;
  let p: Pt = { lat: c.lat, lng: c.lng, t: Date.now() - 60_000 };
  const steps: Step[] = [];
  for (let k = 0; k < legs; k++) {
    heading += rand(-0.9, 0.9);
    const d = lenM / legs;
    const q: Pt = {
      lat: p.lat + (Math.sin(heading) * d) / M_PER_DEG,
      lng: p.lng + (Math.cos(heading) * d) / (M_PER_DEG * cos),
      t: p.t + 20_000,
    };
    steps.push({ a: p, b: q });
    p = q;
  }
  return steps;
}

function holdings(s: State, sport: Sport) {
  const counts = new Map<string, number>();
  Object.values(s.hexes[sport]).forEach((h) => counts.set(h.owner, (counts.get(h.owner) ?? 0) + 1));
  return counts;
}

const rivalsOf = (s: State, sport: Sport) => s.rivals.filter((r) => (r.sport ?? 'bike') === sport);

function seedRivals(s: State, at: { lat: number; lng: number }, loopsEach: number) {
  for (const sport of SPORTS) {
    const { r: [a, b], roam } = SCALE[sport];
    rivalsOf(s, sport).forEach((r) => {
      for (let i = 0; i < loopsEach; i++) take(s, sport, r.id, ringAround(offset(at, roam), rand(a, b)));
    });
  }
}

/** Moves the demo to where the player is, giving the rivals ground nearby. */
function setAnchor(s: State, at: { lat: number; lng: number }) {
  const far = !s.anchor || Math.abs(s.anchor.lat - at.lat) + Math.abs(s.anchor.lng - at.lng) > 0.08;
  if (!far) return false;
  s.anchor = at;
  seedRivals(s, at, 2);
  return true;
}

/** One rival rides (or runs) a loop — sometimes right through your territory. */
function rivalMove(s: State): boolean {
  if (!s.anchor) return false;
  const sport = pick(OPEN_SPORTS); // only games open in the app
  const counts = holdings(s, sport);
  // Riders you follow ride more (and a bit past the cap), so your Home feed keeps moving.
  const followed = followees(s);
  const cap = (id: string) => RIVAL_MAX_HEXES[sport] * (followed.has(id) ? 1.5 : 1);
  const active = rivalsOf(s, sport).filter((r) => (counts.get(r.id) ?? 0) < cap(r.id));
  if (!active.length) return false;
  const yours = active.filter((r) => followed.has(r.id));
  // Until someone you follow has walked, they go first, so Home never stays empty for long.
  const quiet = yours.length > 0 && !(s.feed ?? []).some((a) => followed.has(a.user_id));
  if (!quiet && Math.random() < 0.3) return false;
  const r = yours.length && (quiet || Math.random() < 0.5) ? pick(yours) : pick(active);
  const { r: [a, b], roam } = SCALE[sport];
  const mine = Object.values(s.hexes[sport]).filter((h) => h.owner === DEMO_ME);
  const centre = mine.length && Math.random() < 0.45 ? offset(pick(mine), a) : offset(s.anchor, roam);
  // Rivals play both ways: about half their rides close a loop, the rest are paths.
  let pts: { lat: number; lng: number }[];
  let gained: number;
  let stolen: { username: string; count: number }[] = [];
  let loop = false;
  if (Math.random() < 0.5) {
    const ring = ringAround(centre, rand(a, b));
    const res = take(s, sport, r.id, ring);
    gained = res.gained;
    const fromMe = res.from.get(DEMO_ME);
    if (fromMe) stolen = [{ username: s.me.username, count: fromMe }];
    pts = [...ring, ring[0]];
    loop = true;
  } else {
    const steps = pathFrom(centre, rand(a, b) * 6);
    gained = takePath(s, sport, r.id, steps);
    pts = [steps[0].a, ...steps.map((st) => st.b)];
  }
  // Their activity for the Home feed (the demo's riders have no home to hide, so no trimming).
  let dist = 0;
  for (let i = 1; i < pts.length; i++) dist += E.distM(pts[i - 1], pts[i]);
  const now = Date.now();
  const dur = (dist / (sport === 'bike' ? 6 : 2.5)) * 1000;
  s.feed = [
    {
      id: rid(),
      user_id: r.id,
      sport,
      status: 'finished' as const,
      source: 'live' as const,
      started_at: new Date(now - dur).toISOString(),
      ended_at: new Date(now).toISOString(),
      distance_m: dist,
      hexes_captured: gained,
      loops_closed: loop ? 1 : 0,
      preview: pts.map((p) => [+p.lat.toFixed(5), +p.lng.toFixed(5)] as [number, number]),
      stolen,
    },
    ...(s.feed ?? []),
  ].slice(0, 40);
  return true;
}

// ---------------------------------------------------------------------------
// Reads
// ---------------------------------------------------------------------------

const riders = (s: State): DemoRider[] => [{ id: s.me.id, username: s.me.username, color: s.me.color }, ...s.rivals];
const riderOf = (s: State, id: string) => riders(s).find((r) => r.id === id);

export async function getHexes(b: { minLat: number; minLng: number; maxLat: number; maxLng: number }, sport: Sport): Promise<Hex[]> {
  const s = await load();
  if (b.maxLat - b.minLat < 0.25 && setAnchor(s, { lat: (b.minLat + b.maxLat) / 2, lng: (b.minLng + b.maxLng) / 2 })) changed();
  const out: Hex[] = [];
  for (const [h3, h] of Object.entries(s.hexes[sport])) {
    if (h.lat < b.minLat || h.lat > b.maxLat || h.lng < b.minLng || h.lng > b.maxLng) continue;
    out.push({ h3, owner: h.owner, color: riderOf(s, h.owner)?.color ?? '#9BA3AF', boundary: h.boundary });
    if (out.length >= 4000) break;
  }
  return out;
}

function ranked(s: State, counts: Map<string, number>, ids?: Set<string>) {
  const list = [...counts.entries()].filter(([id, n]) => n > 0 && (!ids || ids.has(id)));
  list.sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  return list.map(([id, hexes], i) => ({ id, hexes, rank: i + 1 }));
}

export async function getTodayLeaderboard(near: { lat: number; lng: number } | undefined, sport: Sport): Promise<LeaderRow[]> {
  const s = await load();
  const rows = ranked(s, holdings(s, sport));
  return rows.slice(0, 50).map((r) => {
    const who = riderOf(s, r.id)!;
    return { rank: r.rank, user_id: r.id, username: who.username, color: who.color, hexes: r.hexes, points: near ? 0 : (POINTS[r.rank - 1] ?? 0), riders: rows.length };
  });
}

/** Points per rider for this month's finished days, optionally ranked inside a group. */
function season(s: State, sport: Sport, ids?: Set<string>) {
  const pts = new Map<string, { points: number; days: number }>();
  for (const [day, counts] of Object.entries(s.history[sport])) {
    if (day < monthStart() || day >= today()) continue;
    ranked(s, new Map(Object.entries(counts)), ids).forEach((r) => {
      if (r.rank > 10) return;
      const p = pts.get(r.id) ?? { points: 0, days: 0 };
      pts.set(r.id, { points: p.points + POINTS[r.rank - 1], days: p.days + 1 });
    });
  }
  return pts;
}

function toSeasonRows(s: State, pts: Map<string, { points: number; days: number }>, ids?: Set<string>): SeasonRow[] {
  const all = ids ? [...ids].map((id) => [id, pts.get(id) ?? { points: 0, days: 0 }] as const) : [...pts.entries()];
  return all
    .map(([id, p]) => ({ id, ...p, who: riderOf(s, id) }))
    .filter((x) => x.who)
    .sort((a, b) => b.points - a.points || a.who!.username.localeCompare(b.who!.username))
    .map((x, i) => ({ rank: i + 1, user_id: x.id, username: x.who!.username, color: x.who!.color, points: x.points, days_in_top10: x.days }));
}

export async function getSeasonLeaderboard(sport: Sport): Promise<SeasonRow[]> {
  const s = await load();
  return toSeasonRows(s, season(s, sport)).slice(0, 50);
}

export async function getMyToday(sport: Sport): Promise<MyToday> {
  const s = await load();
  const rows = ranked(s, holdings(s, sport));
  const mine = rows.find((r) => r.id === DEMO_ME);
  return { rank: mine?.rank ?? null, hexes: mine?.hexes ?? 0, riders: rows.length };
}

export async function getMyStats(sport: Sport): Promise<MyStats> {
  const s = await load();
  const rows = toSeasonRows(s, season(s, sport));
  const mine = rows.find((r) => r.user_id === DEMO_ME);
  const rides = s.rides.filter((r) => r.sport === sport && r.started_at.slice(0, 10) >= monthStart());
  return {
    season_points: mine?.points ?? 0,
    season_rank: mine?.rank ?? null,
    season_distance_m: rides.reduce((t, r) => t + r.distance_m, 0),
    season_hexes: rides.reduce((t, r) => t + r.hexes_captured, 0),
  };
}

export async function getProfile(id: string): Promise<Profile | null> {
  const s = await load();
  return id === DEMO_ME ? { ...s.me } : null;
}

export async function updateProfile(_id: string, patch: Partial<Pick<Profile, 'username' | 'color' | 'onboarded'>>) {
  const s = await load();
  if (patch.username !== undefined) {
    const name = patch.username.trim();
    if (!/^[A-Za-z0-9_.-]{3,20}$/.test(name)) throw new Error('Names are 3–20 letters, numbers, dots, dashes or underscores.');
    if (s.rivals.some((r) => r.username.toLowerCase() === name.toLowerCase())) throw new Error('That name is taken.');
    s.me.username = name;
  }
  if (patch.color !== undefined) s.me.color = patch.color;
  if (patch.onboarded !== undefined) s.me.onboarded = patch.onboarded;
  changed();
}

export async function getRecentRides(): Promise<RideRow[]> {
  const s = await load();
  return s.rides.slice(0, 30).map(({ trail: _t, banked: _b, lastT: _l, ...r }) => r);
}

/** Riders you follow (accepted). */
function followees(s: State) {
  return new Set(follows(s).filter((f) => f.from === DEMO_ME && f.status === 'accepted').map((f) => f.to));
}

function feedOf(s: State, only?: string): FeedItem[] {
  const mine: FeedItem[] = s.rides.map(({ trail, banked: _b, lastT: _l, ...r }) => ({
    ...r,
    user_id: DEMO_ME,
    username: s.me.username,
    color: s.me.color,
    preview: trail.length > 1 ? trail.map((p) => [p.lat, p.lng] as [number, number]) : null,
    stolen: [],
  }));
  const shown = only ? new Set([only]) : followees(s);
  const theirs: FeedItem[] = (s.feed ?? [])
    .filter((a) => shown.has(a.user_id))
    .flatMap((a) => {
      const who = riderOf(s, a.user_id);
      return who ? [{ ...a, username: who.username, color: who.color }] : [];
    });
  const all = only && only !== DEMO_ME ? theirs : only === DEMO_ME ? mine : [...mine, ...theirs];
  return all.sort((a, b) => b.started_at.localeCompare(a.started_at));
}

export async function getFeed(limit = 30): Promise<FeedItem[]> {
  return feedOf(await load()).slice(0, limit);
}

export async function getActivity(rideId: string): Promise<FeedItem | null> {
  const s = await load();
  const a = [...feedOf(s, DEMO_ME), ...(s.feed ?? []).map((x) => feedOf(s, x.user_id)).flat()].find((x) => x.id === rideId);
  return a && canSee(s, a.user_id) ? a : null;
}

// ---------------------------------------------------------------------------
// Followers (computer riders: every third one is private and answers requests after a moment)
// ---------------------------------------------------------------------------

const CPU_ANSWER_MS = 15_000;
const rivalPrivate = (id: string) => Number(id.split('-')[1]) % 3 === 0;

function follows(s: State): Follow[] {
  if (!s.follows) {
    const now = Date.now();
    // You start out following two walkers; two follow you and one asks to.
    s.follows = [
      { from: DEMO_ME, to: 'rival-7', status: 'accepted', at: now },
      { from: DEMO_ME, to: 'rival-10', status: 'accepted', at: now },
      { from: 'rival-8', to: DEMO_ME, status: 'accepted', at: now },
      { from: 'rival-11', to: DEMO_ME, status: 'accepted', at: now },
      { from: 'rival-9', to: DEMO_ME, status: 'pending', at: now },
    ];
  }
  // Private computer riders accept your request after a short wait.
  const now = Date.now();
  for (const f of s.follows) if (f.from === DEMO_ME && f.status === 'pending' && now - f.at > CPU_ANSWER_MS) f.status = 'accepted';
  return s.follows;
}

const isPrivate = (s: State, id: string) => (id === DEMO_ME ? s.myPrivate !== false : rivalPrivate(id));

function statusOf(s: State, from: string, to: string): FollowStatus {
  if (from === to) return 'self';
  return follows(s).find((f) => f.from === from && f.to === to)?.status ?? 'none';
}

function canSee(s: State, id: string) {
  if (blocked(s, id)) return false;
  return id === DEMO_ME || !isPrivate(s, id) || statusOf(s, DEMO_ME, id) === 'accepted';
}

function row(s: State, id: string): RiderRow | null {
  const who = riderOf(s, id);
  return who ? { id, username: who.username, color: who.color, my_status: statusOf(s, DEMO_ME, id), is_private: isPrivate(s, id) } : null;
}

const blocked = (s: State, id: string) => (s.blocks ?? []).includes(id);

export async function getRider(id: string): Promise<Rider | null> {
  const s = await load();
  const who = riderOf(s, id);
  if (!who || blocked(s, id)) return null;
  const fs = follows(s);
  return {
    id,
    username: who.username,
    color: who.color,
    is_private: isPrivate(s, id),
    followers: fs.filter((f) => f.to === id && f.status === 'accepted').length,
    following: fs.filter((f) => f.from === id && f.status === 'accepted').length,
    activities: id === DEMO_ME ? s.rides.filter((r) => r.status === 'finished').length : (s.feed ?? []).filter((a) => a.user_id === id).length,
    my_status: statusOf(s, DEMO_ME, id),
    their_status: statusOf(s, id, DEMO_ME),
    can_see: canSee(s, id),
  };
}

export async function getRiderActivities(id: string): Promise<FeedItem[]> {
  const s = await load();
  return canSee(s, id) ? feedOf(s, id).slice(0, 30) : [];
}

export async function searchRiders(q: string): Promise<RiderRow[]> {
  const s = await load();
  const t = q.trim().toLowerCase();
  if (t.length < 2) return [];
  return s.rivals
    .filter((r) => r.username.toLowerCase().includes(t) && !blocked(s, r.id))
    .slice(0, 20)
    .flatMap((r) => row(s, r.id) ?? []);
}

export async function getFollows(id: string, kind: 'followers' | 'following'): Promise<RiderRow[]> {
  const s = await load();
  if (!canSee(s, id)) return [];
  return follows(s)
    .filter((f) => f.status === 'accepted' && (kind === 'followers' ? f.to === id : f.from === id))
    .flatMap((f) => row(s, kind === 'followers' ? f.from : f.to) ?? [])
    .sort((a, b) => a.username.localeCompare(b.username));
}

export async function getFollowRequests(): Promise<FollowRequest[]> {
  const s = await load();
  return follows(s)
    .filter((f) => f.to === DEMO_ME && f.status === 'pending')
    .flatMap((f) => {
      const who = riderOf(s, f.from);
      return who ? [{ id: f.from, username: who.username, color: who.color, created_at: new Date(f.at).toISOString() }] : [];
    });
}

export async function followRider(id: string): Promise<FollowStatus> {
  const s = await load();
  if (id === DEMO_ME) throw new Error('You can’t follow yourself.');
  if (!riderOf(s, id) || blocked(s, id)) throw new Error('Player not found.');
  const fs = follows(s);
  if (!fs.some((f) => f.from === DEMO_ME && f.to === id)) {
    fs.push({ from: DEMO_ME, to: id, status: isPrivate(s, id) ? 'pending' : 'accepted', at: Date.now() });
    changed();
  }
  return statusOf(s, DEMO_ME, id);
}

export async function unfollowRider(id: string) {
  const s = await load();
  s.follows = follows(s).filter((f) => !(f.from === DEMO_ME && f.to === id));
  changed();
}

export async function answerFollowRequest(id: string, accept: boolean) {
  const s = await load();
  const fs = follows(s);
  const f = fs.find((x) => x.from === id && x.to === DEMO_ME && x.status === 'pending');
  if (!f) return;
  if (accept) f.status = 'accepted';
  else s.follows = fs.filter((x) => x !== f);
  changed();
}

export async function removeFollower(id: string) {
  const s = await load();
  s.follows = follows(s).filter((f) => !(f.from === id && f.to === DEMO_ME));
  changed();
}

export async function setPrivate(p: boolean) {
  const s = await load();
  s.myPrivate = p;
  if (!p) for (const f of follows(s)) if (f.to === DEMO_ME) f.status = 'accepted';
  changed();
}

export async function getMyFollowCode() {
  const s = await load();
  if (!s.followCode) {
    s.followCode = newCode();
    changed();
  }
  return s.followCode;
}

export async function resetFollowCode() {
  const s = await load();
  s.followCode = newCode();
  changed();
  return s.followCode;
}

/** Demo links all lead to the same computer rider (or to you, for your own link). */
const LINK_RIDER = 'rival-2';

export async function followPreview(code: string) {
  const s = await load();
  const id = code.trim().toLowerCase() === s.followCode ? DEMO_ME : LINK_RIDER;
  const who = riderOf(s, id);
  if (!who) return null;
  return { username: who.username, color: who.color, followers: follows(s).filter((f) => f.to === id && f.status === 'accepted').length };
}

export async function followByCode(code: string) {
  const s = await load();
  const id = code.trim().toLowerCase() === s.followCode ? DEMO_ME : LINK_RIDER;
  if (id !== DEMO_ME) {
    const fs = follows(s);
    const f = fs.find((x) => x.from === DEMO_ME && x.to === id);
    if (f) f.status = 'accepted';
    else fs.push({ from: DEMO_ME, to: id, status: 'accepted', at: Date.now() });
    changed();
  }
  return { id, username: riderOf(s, id)!.username };
}

// ---------------------------------------------------------------------------
// Safety
// ---------------------------------------------------------------------------

export async function setBirthYear(year: number) {
  const now = new Date().getFullYear();
  if (!Number.isInteger(year) || year < 1900 || year > now) throw new Error('Enter the year you were born.');
  if (now - year < 13) throw new Error('LOOP is for people 13 and older.');
  const s = await load();
  s.birthYear = year;
  await saveNow();
}

export async function blockRider(id: string) {
  const s = await load();
  if (id === DEMO_ME) throw new Error('You can’t block yourself.');
  if (!riderOf(s, id)) throw new Error('Player not found.');
  if (!blocked(s, id)) s.blocks = [id, ...(s.blocks ?? [])];
  s.follows = follows(s).filter((f) => !((f.from === DEMO_ME && f.to === id) || (f.from === id && f.to === DEMO_ME)));
  await saveNow();
}

export async function unblockRider(id: string) {
  const s = await load();
  s.blocks = (s.blocks ?? []).filter((b) => b !== id);
  await saveNow();
}

export async function getBlocks() {
  const s = await load();
  return (s.blocks ?? []).flatMap((id) => {
    const who = riderOf(s, id);
    return who ? [{ id, username: who.username, color: who.color }] : [];
  });
}

export async function reportRider(id: string, reason: string, note: string, alsoBlock: boolean) {
  const s = await load();
  if (!riderOf(s, id)) throw new Error('Player not found.');
  s.reports = [{ id, reason, note, at: new Date().toISOString() }, ...(s.reports ?? [])].slice(0, 50);
  await saveNow();
  if (alsoBlock) await blockRider(id);
}

export async function getMySettings() {
  const s = await load();
  return { hide_m: s.hideM ?? 200, avatar_path: s.avatar ?? null };
}

export async function setHideDistance(m: number) {
  if (!Number.isFinite(m) || m < 0 || m > 5000) throw new Error('Pick between 0 and 5 km.');
  const s = await load();
  s.hideM = Math.round(m);
  await saveNow();
}

export async function uploadAvatar(base64: string) {
  const s = await load();
  s.avatar = `data:image/jpeg;base64,${base64}`;
  await saveNow();
  return s.avatar;
}

export async function removeAvatar() {
  const s = await load();
  s.avatar = null;
  await saveNow();
}

export async function getAvatars(ids: string[]) {
  const s = await load();
  return Object.fromEntries(ids.map((id) => [id, id === DEMO_ME ? (s.avatar ?? null) : null]));
}

/** Demo: "deleting" your account starts the demo over on this phone. */
export async function deleteMyAccount() {
  await resetDemo();
}

/** You plus riders you follow who play this game. */
function followingIds(s: State, sport: Sport) {
  return new Set([DEMO_ME, ...[...followees(s)].filter((id) => (riderOf(s, id)?.sport ?? 'bike') === sport)]);
}

export async function getFollowingToday(sport: Sport): Promise<LeaderRow[]> {
  const s = await load();
  const counts = holdings(s, sport);
  const list = [...followingIds(s, sport)]
    .map((id) => ({ id, hexes: counts.get(id) ?? 0, who: riderOf(s, id)! }))
    .filter((x) => x.who);
  list.sort((a, b) => b.hexes - a.hexes || a.who.username.localeCompare(b.who.username));
  return list.map((x, i) => ({ rank: i + 1, user_id: x.id, username: x.who.username, color: x.who.color, hexes: x.hexes, points: 0, riders: list.length }));
}

export async function getFollowingSeason(sport: Sport): Promise<SeasonRow[]> {
  const s = await load();
  const ids = followingIds(s, sport);
  return toSeasonRows(s, season(s, sport, ids), ids);
}

// ---------------------------------------------------------------------------
// Rides
// ---------------------------------------------------------------------------

function applyLoops(s: State, sport: Sport, loops: Loop[]) {
  const events: CaptureEvent[] = [];
  let newHexes = 0;
  let captured = 0;
  for (const loop of loops) {
    if (loop.status === 'too_big') {
      events.push({ type: 'too_big', areaKm2: Math.round(loop.areaKm2 * 10) / 10 });
      continue;
    }
    if (loop.status === 'too_small') {
      events.push({ type: 'too_small' });
      continue;
    }
    const { gained, from } = take(s, sport, DEMO_ME, loop.ring);
    const stolen = [...from.entries()]
      .map(([id, count]) => ({ username: riderOf(s, id)?.username ?? 'a rider', count }))
      .sort((a, b) => b.count - a.count);
    newHexes += gained;
    captured++;
    events.push({ type: 'captured', hexes: gained, stolen });
  }
  return { events, newHexes, captured };
}

const publicRide = ({ trail: _t, banked: _b, lastT: _l, ...r }: DemoRide): RideRow => r;

export async function startRide(sport: Sport): Promise<{ rideId: string }> {
  const s = await load();
  s.rides.forEach((r) => {
    if (r.status === 'active') Object.assign(r, { status: 'finished', ended_at: new Date().toISOString(), trail: [] });
  });
  const ride: DemoRide = {
    id: rid(),
    started_at: new Date().toISOString(),
    ended_at: null,
    distance_m: 0,
    hexes_captured: 0,
    loops_closed: 0,
    source: 'live',
    status: 'active',
    sport,
    trail: [],
    banked: 0,
    lastT: 0,
  };
  s.rides.unshift(ride);
  s.rides = s.rides.slice(0, 30);
  await saveNow();
  return { rideId: ride.id };
}

export async function sendPoints(rideId: string, points: UploadPoint[]): Promise<PointsResponse> {
  const s = await load();
  const ride = s.rides.find((r) => r.id === rideId);
  if (!ride) throw new Error('Ride not found');
  if (ride.status !== 'active') throw new Error('This ride has already finished');

  const prevT = ride.lastT;
  const mocked = points.some((p) => p.mocked);
  const fresh = points
    .filter((p) => !p.mocked && Number.isFinite(p.lat) && Number.isFinite(p.lng) && p.t > ride.lastT)
    .sort((a, b) => a.t - b.t);
  if (fresh.length && setAnchor(s, { lat: fresh[0].lat, lng: fresh[0].lng })) changed();
  ride.trail.push(...fresh.map((p) => ({ lat: p.lat, lng: p.lng, t: p.t, acc: p.acc, steps: p.steps ?? null })));
  if (fresh.length) ride.lastT = fresh[fresh.length - 1].t;

  return settleRide(s, ride, prevT, fresh.length, mocked, false);
}

/** Same rules as the server: the last minute is held back until it's clear it wasn't in a vehicle. */
function settleRide(s: State, ride: DemoRide, prevT: number, accepted: number, mocked: boolean, final: boolean): PointsResponse {
  const analysis = E.analyzeTrail(ride.trail, ride.sport, { from: ride.from ?? 0, settledT: final ? Infinity : ride.lastT - E.RULES.vehicleHoldMs });
  const { events, newHexes: loopHexes, captured } = applyLoops(s, ride.sport, analysis.loops);
  const newHexes = loopHexes + takePath(s, ride.sport, DEMO_ME, analysis.steps, prevT - 120_000);
  ride.banked += analysis.bankedDistanceM;
  // Keep a few minutes before the open trail as context for vehicle checks.
  const startT = ride.trail[analysis.restartIndex]?.t ?? ride.lastT;
  const keepFrom = Math.max(0, ride.trail.findIndex((p) => p.t >= startT - E.RULES.vehicleCooldownMs - E.RULES.vehicleHoldMs));
  ride.trail = ride.trail.slice(Math.min(keepFrom, analysis.restartIndex));
  ride.from = analysis.restartIndex - Math.min(keepFrom, analysis.restartIndex);
  ride.distance_m = Math.round(ride.banked + analysis.openDistanceM);
  ride.hexes_captured += newHexes;
  ride.loops_closed += captured;
  changed();

  const start = ride.trail[ride.from ?? 0];
  return {
    accepted,
    distanceM: ride.distance_m,
    hexesCaptured: ride.hexes_captured,
    loopsClosed: ride.loops_closed,
    trailStart: start ? { lat: start.lat, lng: start.lng } : null,
    openDistanceM: Math.round(analysis.openDistanceM),
    events,
    warning: mocked ? 'Spoofed GPS detected — those points were ignored.' : null,
    vehicleUntil: analysis.vehicleUntil && analysis.vehicleUntil > ride.lastT ? analysis.vehicleUntil : null,
  };
}

export async function finishRide(rideId: string): Promise<RideRow> {
  const s = await load();
  const ride = s.rides.find((r) => r.id === rideId);
  if (!ride) throw new Error('Ride not found');
  if (ride.status === 'active') {
    settleRide(s, ride, ride.lastT, 0, false, true);
    Object.assign(ride, { status: 'finished', ended_at: new Date().toISOString(), trail: [], from: 0 });
  }
  await saveNow();
  return publicRide(ride);
}

export async function importRide(file: RideFile, chosen: Sport): Promise<ImportResponse> {
  const s = await load();
  const { readTrackWithSport, thin } = await import('../../../../supabase/functions/_shared/tracks.ts');
  let points: Pt[];
  let sport: Sport = chosen;
  try {
    const track = readTrackWithSport(file);
    points = thin(track.points);
    sport = track.sport ?? chosen;
  } catch (e) {
    throw new Error(e instanceof Error ? e.message : 'That file couldn’t be read.');
  }
  if (points.length < 2) throw new Error('No GPS points found in that file.');
  // Demo: any day's ride counts, as if you rode it just now.
  const shift = Date.now() - points[points.length - 1].t;
  points = points.map((p) => ({ ...p, t: p.t + shift }));
  if (setAnchor(s, { lat: points[0].lat, lng: points[0].lng })) changed();

  const analysis = E.analyzeTrail(points, sport);
  const { events, newHexes: loopHexes, captured } = applyLoops(s, sport, analysis.loops);
  const newHexes = loopHexes + takePath(s, sport, DEMO_ME, analysis.steps);
  const distance = Math.round(analysis.bankedDistanceM + analysis.openDistanceM);
  const ride: DemoRide = {
    id: rid(),
    started_at: new Date(points[0].t).toISOString(),
    ended_at: new Date(points[points.length - 1].t).toISOString(),
    distance_m: distance,
    hexes_captured: newHexes,
    loops_closed: captured,
    source: 'import',
    status: 'finished',
    sport,
    trail: [],
    banked: 0,
    lastT: 0,
  };
  s.rides.unshift(ride);
  changed();
  return { rideId: ride.id, sport, distanceM: distance, hexesCaptured: newHexes, loopsClosed: captured, events };
}

export async function sendFeedback(message: string, context: FeedbackContext) {
  const s = await load();
  s.feedback.push({ message, context, at: new Date().toISOString() });
  changed();
  return { ok: true, filed: false };
}

// ---------------------------------------------------------------------------
// For the demo ride simulator
// ---------------------------------------------------------------------------

/** The nearest hexagon held by a rival, so demo loops can go and steal it. */
export async function nearestRivalHex(p: { lat: number; lng: number }, sport: Sport): Promise<{ lat: number; lng: number } | null> {
  const s = await load();
  let best: Owned | null = null;
  let bestD = Infinity;
  for (const h of Object.values(s.hexes[sport])) {
    if (h.owner === DEMO_ME) continue;
    const d = (h.lat - p.lat) ** 2 + ((h.lng - p.lng) * Math.cos((p.lat * Math.PI) / 180)) ** 2;
    if (d < bestD) {
      bestD = d;
      best = h;
    }
  }
  return best ? { lat: best.lat, lng: best.lng } : null;
}
