// Demo backend: the same game as the server, played entirely on this phone.
// Uses the real capture engine (supabase/functions/_shared/capture.ts), so loops, hexes
// and steals follow exactly the same rules as the live game. Computer rivals ride loops
// near you while the app is open. Everything is saved in this browser only.
import AsyncStorage from '@react-native-async-storage/async-storage';
import type { Loop, Pt, Step } from '../../../../supabase/functions/_shared/capture.ts';
import type {
  CaptureEvent,
  Club,
  ClubMember,
  FeedbackContext,
  FeedItem,
  Hex,
  ImportResponse,
  JoinRequest,
  LeaderRow,
  MyStats,
  MyToday,
  PointsResponse,
  Profile,
  PublicClub,
  RideFile,
  RideRow,
  SeasonRow,
  Sport,
  UploadPoint,
} from '../api.types';
import { DEMO_ME, emitDemoChange } from './flag';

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
type DemoRide = RideRow & { trail: Pt[]; banked: number; lastT: number };
type DemoClub = {
  id: string;
  name: string;
  code: string;
  createdBy: string | null;
  members: { id: string; role: 'owner' | 'member'; at: number }[];
  isPublic?: boolean;
  /** Riders waiting to join (id, when they asked). */
  requests?: { id: string; at: number }[];
};
type Rider = { id: string; username: string; color: string; sport?: Sport };
type DemoActivity = Omit<FeedItem, 'username' | 'color'>;
type PerSport<T> = Record<Sport, T>;

type State = {
  v: 2;
  me: Profile;
  rivals: Rider[];
  anchor: { lat: number; lng: number } | null;
  round: string;
  hexes: PerSport<Record<string, Owned>>;
  /** Hexes held by each rider at the end of each finished day, per game. */
  history: PerSport<Record<string, Record<string, number>>>;
  rides: DemoRide[];
  clubs: DemoClub[];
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
  return { v: 2, me, rivals, anchor: null, round: today(), hexes: { bike: {}, foot: {} }, history, rides: [], clubs: [], feedback: [], lastTick: Date.now() };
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
  if (!s.anchor || Math.random() < 0.3) return false;
  const sport = pick(SPORTS);
  const counts = holdings(s, sport);
  const active = rivalsOf(s, sport).filter((r) => (counts.get(r.id) ?? 0) < RIVAL_MAX_HEXES[sport]);
  if (!active.length) return false;
  const r = pick(active);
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

const riders = (s: State): Rider[] => [{ id: s.me.id, username: s.me.username, color: s.me.color }, ...s.rivals];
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
  return s.rides.slice(0, 10).map(({ trail: _t, banked: _b, lastT: _l, ...r }) => r);
}

/** Riders who share a club with you (computer riders included). */
function clubMates(s: State) {
  const ids = new Set<string>();
  for (const c of s.clubs) if (c.members.some((m) => m.id === DEMO_ME)) for (const m of c.members) ids.add(m.id);
  return ids;
}

function feedOf(s: State): FeedItem[] {
  const mine: FeedItem[] = s.rides.map(({ trail, banked: _b, lastT: _l, ...r }) => ({
    ...r,
    user_id: DEMO_ME,
    username: s.me.username,
    color: s.me.color,
    preview: trail.length > 1 ? trail.map((p) => [p.lat, p.lng] as [number, number]) : null,
    stolen: [],
  }));
  const mates = clubMates(s);
  const theirs: FeedItem[] = (s.feed ?? [])
    .filter((a) => mates.has(a.user_id))
    .flatMap((a) => {
      const who = riderOf(s, a.user_id);
      return who ? [{ ...a, username: who.username, color: who.color }] : [];
    });
  return [...mine, ...theirs].sort((a, b) => b.started_at.localeCompare(a.started_at));
}

export async function getFeed(limit = 30): Promise<FeedItem[]> {
  return feedOf(await load()).slice(0, limit);
}

export async function getActivity(rideId: string): Promise<FeedItem | null> {
  return feedOf(await load()).find((a) => a.id === rideId) ?? null;
}

// ---------------------------------------------------------------------------
// Clubs (local only: invite links work on this phone)
// ---------------------------------------------------------------------------

const DEMO_CLUB = 'Weekend Riders';
// Public clubs run by computer riders, so the 'Join a club' list has something in it.
const CPU_CLUBS = ['Sunday Spinners', 'Canal Runners', 'Early Birds'];
// Computer club owners answer a request after this long.
const CPU_ANSWER_MS = 15_000;

function ensureCpuClubs(s: State) {
  for (const name of CPU_CLUBS) {
    if (s.clubs.some((c) => c.name === name && c.createdBy !== DEMO_ME)) continue;
    const pool = name === 'Canal Runners' ? rivalsOf(s, 'foot') : name === 'Sunday Spinners' ? rivalsOf(s, 'bike') : s.rivals;
    const members = pool.slice(0, 4);
    if (!members.length) continue;
    s.clubs.push({
      id: rid(),
      name,
      code: newCode(),
      createdBy: members[0].id,
      isPublic: true,
      requests: [],
      members: members.map((m, i) => ({ id: m.id, role: i === 0 ? ('owner' as const) : ('member' as const), at: i })),
    });
  }
}

/** Computer-run clubs accept your request after a short wait; your own clubs get a rival asking to join. */
function settleRequests(s: State) {
  const now = Date.now();
  let moved = false;
  for (const c of s.clubs) {
    if (c.createdBy === DEMO_ME) continue;
    const mine = c.requests?.find((r) => r.id === DEMO_ME);
    if (mine && now - mine.at > CPU_ANSWER_MS) {
      c.requests = c.requests!.filter((r) => r.id !== DEMO_ME);
      if (!c.members.some((m) => m.id === DEMO_ME)) c.members.push({ id: DEMO_ME, role: 'member', at: now });
      moved = true;
    }
  }
  if (moved) changed();
}

export async function getMyClubs(): Promise<Club[]> {
  const s = await load();
  settleRequests(s);
  return s.clubs
    .filter((c) => c.members.some((m) => m.id === DEMO_ME))
    .map((c) => {
      const role = c.members.find((m) => m.id === DEMO_ME)!.role;
      return {
        id: c.id,
        name: c.name,
        code: c.code,
        role,
        members: c.members.length,
        is_public: !!c.isPublic,
        requests: role === 'owner' ? (c.requests?.length ?? 0) : 0,
      };
    });
}

export async function listPublicClubs(search?: string): Promise<PublicClub[]> {
  const s = await load();
  ensureCpuClubs(s);
  settleRequests(s);
  const q = search?.trim().toLowerCase() ?? '';
  return s.clubs
    .filter((c) => c.isPublic && !c.members.some((m) => m.id === DEMO_ME) && (!q || c.name.toLowerCase().includes(q)))
    .sort((a, b) => b.members.length - a.members.length || a.name.localeCompare(b.name))
    .map((c) => ({ id: c.id, name: c.name, members: c.members.length, requested: !!c.requests?.some((r) => r.id === DEMO_ME) }));
}

function club(s: State, id: string) {
  const c = s.clubs.find((x) => x.id === id);
  if (!c) throw new Error('That club no longer exists.');
  return c;
}

function owned(s: State, id: string) {
  const c = club(s, id);
  if (!c.members.some((m) => m.id === DEMO_ME && m.role === 'owner')) throw new Error('Only the club owner can do that.');
  return c;
}

export async function requestJoinClub(clubId: string) {
  const s = await load();
  const c = club(s, clubId);
  if (!c.isPublic) throw new Error('That club isn’t taking requests.');
  if (c.members.some((m) => m.id === DEMO_ME)) return;
  c.requests = [...(c.requests ?? []).filter((r) => r.id !== DEMO_ME), { id: DEMO_ME, at: Date.now() }];
  changed();
}

export async function cancelJoinRequest(clubId: string) {
  const s = await load();
  const c = club(s, clubId);
  c.requests = (c.requests ?? []).filter((r) => r.id !== DEMO_ME);
  changed();
}

export async function getJoinRequests(clubId: string): Promise<JoinRequest[]> {
  const s = await load();
  const c = owned(s, clubId);
  return (c.requests ?? []).flatMap((r) => {
    const who = riderOf(s, r.id);
    return who ? [{ user_id: r.id, username: who.username, color: who.color, created_at: new Date(r.at).toISOString() }] : [];
  });
}

export async function answerJoinRequest(clubId: string, userId: string, accept: boolean) {
  const s = await load();
  const c = owned(s, clubId);
  if (!c.requests?.some((r) => r.id === userId)) throw new Error('That request is no longer waiting.');
  c.requests = c.requests.filter((r) => r.id !== userId);
  if (accept && !c.members.some((m) => m.id === userId)) c.members.push({ id: userId, role: 'member', at: Date.now() });
  changed();
}

export async function getClubMembers(clubId: string): Promise<ClubMember[]> {
  const s = await load();
  const c = club(s, clubId);
  if (!c.members.some((m) => m.id === DEMO_ME)) return [];
  return [...c.members]
    .sort((a, b) => (a.role === b.role ? a.at - b.at : a.role === 'owner' ? -1 : 1))
    .flatMap((m) => {
      const who = riderOf(s, m.id);
      return who ? [{ user_id: m.id, username: who.username, color: who.color, role: m.role, joined_at: new Date(m.at).toISOString() }] : [];
    });
}

export async function setClubPublic(clubId: string, isPublic: boolean) {
  const s = await load();
  const c = owned(s, clubId);
  c.isPublic = isPublic;
  if (!isPublic) c.requests = [];
  else if (!c.requests?.length) {
    // Someone notices your club straight away, so there's a request to answer.
    const asker = s.rivals.find((r) => !c.members.some((m) => m.id === r.id));
    if (asker) c.requests = [{ id: asker.id, at: Date.now() }];
  }
  changed();
}

export async function renameClub(clubId: string, name: string) {
  const s = await load();
  const n = name.trim();
  if (n.length < 3 || n.length > 40) throw new Error('Club names are 3–40 characters.');
  owned(s, clubId).name = n;
  changed();
}

export async function resetClubCode(clubId: string) {
  const s = await load();
  const c = owned(s, clubId);
  c.code = newCode();
  changed();
  return c.code;
}

export async function removeClubMember(clubId: string, userId: string) {
  const s = await load();
  const c = owned(s, clubId);
  if (userId === DEMO_ME) throw new Error('You can’t remove yourself. Leave the club instead.');
  c.members = c.members.filter((m) => m.id !== userId || m.role === 'owner');
  changed();
}

export async function clubPreview(code: string) {
  const s = await load();
  const c = s.clubs.find((x) => x.code === code.trim().toLowerCase());
  return c ? { name: c.name, members: c.members.length } : { name: DEMO_CLUB, members: s.rivals.length };
}

export async function createClub(name: string) {
  const s = await load();
  const n = name.trim();
  if (n.length < 3 || n.length > 40) throw new Error('Club names are 3–40 characters.');
  if (s.clubs.filter((c) => c.createdBy === DEMO_ME).length >= 3) throw new Error('You can create up to 3 clubs.');
  // A cyclist and a runner join straight away, so both club boards have someone to race.
  const friends = SPORTS.map((sp) => pick(rivalsOf(s, sp)));
  const club: DemoClub = {
    id: rid(),
    name: n,
    code: newCode(),
    createdBy: DEMO_ME,
    members: [{ id: DEMO_ME, role: 'owner', at: Date.now() }, ...friends.map((f, i) => ({ id: f.id, role: 'member' as const, at: Date.now() + i + 1 }))],
  };
  s.clubs.push(club);
  changed();
  return { id: club.id, name: club.name, code: club.code };
}

export async function joinClub(code: string) {
  const s = await load();
  let c = s.clubs.find((x) => x.code === code.trim().toLowerCase());
  if (!c) {
    // Any other code joins the demo club of computer riders.
    c = s.clubs.find((x) => x.name === DEMO_CLUB && x.createdBy === null);
    if (!c) {
      c = { id: rid(), name: DEMO_CLUB, code: newCode(), createdBy: null, members: s.rivals.map((r, i) => ({ id: r.id, role: 'member' as const, at: i })) };
      s.clubs.push(c);
    }
  }
  if (!c.members.some((m) => m.id === DEMO_ME)) c.members.push({ id: DEMO_ME, role: 'member', at: Date.now() });
  c.requests = (c.requests ?? []).filter((r) => r.id !== DEMO_ME);
  changed();
  return { id: c.id, name: c.name };
}

export async function leaveClub(clubId: string) {
  const s = await load();
  const c = s.clubs.find((x) => x.id === clubId);
  if (c) c.members = c.members.filter((m) => m.id !== DEMO_ME);
  changed();
}

function clubMembers(s: State, clubId: string): Set<string> | null {
  const c = s.clubs.find((x) => x.id === clubId);
  if (!c || !c.members.some((m) => m.id === DEMO_ME)) return null;
  return new Set(c.members.map((m) => m.id));
}

export async function getClubToday(clubId: string, sport: Sport): Promise<LeaderRow[]> {
  const s = await load();
  const ids = clubMembers(s, clubId);
  if (!ids) return [];
  const counts = holdings(s, sport);
  // Members who play this game (you always show).
  const list = [...ids]
    .map((id) => ({ id, hexes: counts.get(id) ?? 0, who: riderOf(s, id)! }))
    .filter((x) => x.who && (x.id === DEMO_ME || (x.who.sport ?? 'bike') === sport));
  list.sort((a, b) => b.hexes - a.hexes || a.who.username.localeCompare(b.who.username));
  return list.map((x, i) => ({ rank: i + 1, user_id: x.id, username: x.who.username, color: x.who.color, hexes: x.hexes, points: 0, riders: list.length }));
}

export async function getClubSeason(clubId: string, sport: Sport): Promise<SeasonRow[]> {
  const s = await load();
  const all = clubMembers(s, clubId);
  if (!all) return [];
  const ids = new Set([...all].filter((id) => id === DEMO_ME || (riderOf(s, id)?.sport ?? 'bike') === sport));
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
  ride.trail.push(...fresh.map((p) => ({ lat: p.lat, lng: p.lng, t: p.t, acc: p.acc })));
  if (fresh.length) ride.lastT = fresh[fresh.length - 1].t;

  const analysis = E.analyzeTrail(ride.trail, ride.sport);
  const { events, newHexes: loopHexes, captured } = applyLoops(s, ride.sport, analysis.loops);
  const newHexes = loopHexes + takePath(s, ride.sport, DEMO_ME, analysis.steps, prevT - 120_000);
  ride.banked += analysis.bankedDistanceM;
  ride.trail = ride.trail.slice(analysis.restartIndex);
  ride.distance_m = Math.round(ride.banked + analysis.openDistanceM);
  ride.hexes_captured += newHexes;
  ride.loops_closed += captured;
  changed();

  const start = ride.trail[0];
  return {
    accepted: fresh.length,
    distanceM: ride.distance_m,
    hexesCaptured: ride.hexes_captured,
    loopsClosed: ride.loops_closed,
    trailStart: start ? { lat: start.lat, lng: start.lng } : null,
    openDistanceM: Math.round(analysis.openDistanceM),
    events,
    warning: mocked ? 'Spoofed GPS detected — those points were ignored.' : null,
  };
}

export async function finishRide(rideId: string): Promise<RideRow> {
  const s = await load();
  const ride = s.rides.find((r) => r.id === rideId);
  if (!ride) throw new Error('Ride not found');
  if (ride.status === 'active') Object.assign(ride, { status: 'finished', ended_at: new Date().toISOString(), trail: [] });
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
