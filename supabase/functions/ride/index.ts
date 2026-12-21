// `ride` edge function — the only thing allowed to change the map.
//
// POST { action: "start", sport?: "bike" | "foot" }  → { rideId }  (bike and on-foot are separate maps)
// POST { action: "points", rideId, points: [...] } → live ride update + captures
// POST { action: "finish", rideId }                → ride summary
// POST { action: "import", ... } → switched off (410): files can be faked. importRide() below is unused for now;
//      the file's own activity type wins over `sport`
//      (.gpx, .tcx, .fit, Garmin .zip, .gz; the older { gpx } body is still accepted)
// POST { action: "feedback", message, context }    → stores rider feedback, files a GitHub issue if configured

import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { mergeStolen, PRIVACY_TRIM_M, trailPreview, type Stolen } from "../_shared/feed.ts";
import { analyzeTrail, cellGeometry, cellsForLoop, cellsForPath, distM, isSport, pathTakes, RULES, type Loop, type Pt, type Sport, type Step } from "../_shared/capture.ts";
import { readTrackWithSport, thin, TrackError, type TrackFile } from "../_shared/tracks.ts";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};

const MAX_POINTS_PER_UPLOAD = 600;
const MAX_POINT_AGE_MS = 15 * 60 * 1000; // live points older than this are refused
const MAX_FILE_CHARS = 12_000_000; // ~9 MB of file after base64
const PAGE = 1000; // Supabase returns at most 1000 rows per request

class HttpError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

type Db = SupabaseClient;

type CaptureEvent =
  | { type: "captured"; hexes: number; stolen: { username: string; count: number }[] }
  | { type: "too_big"; areaKm2: number }
  | { type: "too_small" };

type Ride = {
  id: string;
  user_id: string;
  sport: Sport;
  status: string;
  banked_distance_m: number;
  hexes_captured: number;
  loops_closed: number;
  last_point_t: number | null;
  trail_from_seq: number | null;
  flagged: boolean;
  stolen: { username: string; count: number }[] | null;
};

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

const todayUtc = () => new Date().toISOString().slice(0, 10);

function chunks<T>(items: T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

// ---------------------------------------------------------------------------
// Captures
// ---------------------------------------------------------------------------

async function applyLoops(db: Db, userId: string, sport: Sport, loops: Loop[]) {
  const round = todayUtc();
  const events: CaptureEvent[] = [];
  let newHexes = 0;
  let captured = 0;

  for (const loop of loops) {
    if (loop.status === "too_big") {
      events.push({ type: "too_big", areaKm2: Math.round(loop.areaKm2 * 10) / 10 });
      continue;
    }
    if (loop.status === "too_small") {
      events.push({ type: "too_small" });
      continue;
    }

    const cells = cellsForLoop(loop.ring, sport);
    const previous = new Map<string, string>();
    for (const part of chunks(cells, 200)) {
      const { data, error } = await db
        .from("hex_ownership")
        .select("h3, owner")
        .eq("round_date", round)
        .eq("sport", sport)
        .in("h3", part);
      if (error) throw error;
      for (const row of data ?? []) previous.set(row.h3, row.owner);
    }

    let gained = 0;
    const stolenFrom = new Map<string, number>();
    for (const c of cells) {
      const owner = previous.get(c);
      if (owner === userId) continue;
      gained++;
      if (owner) stolenFrom.set(owner, (stolenFrom.get(owner) ?? 0) + 1);
    }

    const now = new Date().toISOString();
    const rows = cells.map((c) => {
      const g = cellGeometry(c);
      return { round_date: round, sport, h3: c, owner: userId, lat: g.lat, lng: g.lng, boundary: g.boundary, captured_at: now, hidden: false };
    });
    for (const part of chunks(rows, 500)) {
      const { error } = await db.from("hex_ownership").upsert(part);
      if (error) throw error;
    }

    let stolen: { username: string; count: number }[] = [];
    if (stolenFrom.size) {
      const { data } = await db.from("profiles").select("id, username").in("id", [...stolenFrom.keys()]);
      stolen = (data ?? [])
        .map((p: { id: string; username: string }) => ({ username: p.username, count: stolenFrom.get(p.id) ?? 0 }))
        .sort((a, b) => b.count - a.count);
    }

    newHexes += gained;
    captured++;
    events.push({ type: "captured", hexes: gained, stolen });
  }

  return { events, newHexes, captured };
}

/**
 * Path capture: every hexagon on the rider's believable steps (ending after `sinceT`) becomes theirs.
 * A rival's hexagon is taken only if they captured it before the rider passed, so re-checking an
 * old pass never undoes a rival's later capture. Returns how many hexagons were new to the rider.
 */
async function applyPath(db: Db, userId: string, sport: Sport, steps: Step[], sinceT: number) {
  const round = todayUtc();
  const passes = cellsForPath(steps, sport, sinceT);
  if (!passes.size) return 0;
  const cells = [...passes.keys()];
  const previous = new Map<string, { owner: string; at: number }>();
  for (const part of chunks(cells, 200)) {
    const { data, error } = await db
      .from("hex_ownership")
      .select("h3, owner, captured_at")
      .eq("round_date", round)
      .eq("sport", sport)
      .in("h3", part);
    if (error) throw error;
    for (const row of data ?? []) previous.set(row.h3, { owner: row.owner, at: Date.parse(row.captured_at) });
  }
  const now = Date.now();
  const rows = [];
  for (const [c, passT] of passes) {
    if (!pathTakes(previous.get(c), userId, passT)) continue;
    const g = cellGeometry(c);
    const at = new Date(Math.min(passT, now)).toISOString();
    rows.push({ round_date: round, sport, h3: c, owner: userId, lat: g.lat, lng: g.lng, boundary: g.boundary, captured_at: at, hidden: false });
  }
  for (const part of chunks(rows, 500)) {
    const { error } = await db.from("hex_ownership").upsert(part);
    if (error) throw error;
  }
  return rows.length;
}

// Path steps are re-checked a little before the last upload, so steps decided late (after a possible
// GPS spike at the end of the previous batch) still count.
const PATH_RECHECK_MS = 120_000;

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

async function startRide(db: Db, userId: string, body: { sport?: unknown }) {
  const sport: Sport = body.sport === undefined ? "bike" : isSport(body.sport) ? body.sport : badSport();
  await db
    .from("rides")
    .update({ status: "finished", ended_at: new Date().toISOString() })
    .eq("user_id", userId)
    .eq("status", "active");
  const { data, error } = await db.from("rides").insert({ user_id: userId, sport }).select("id").single();
  if (error) throw error;
  return { rideId: data.id as string };
}

async function loadRide(db: Db, userId: string, rideId: unknown): Promise<Ride> {
  if (typeof rideId !== "string") throw new HttpError(400, "rideId missing");
  const { data, error } = await db.from("rides").select("*").eq("id", rideId).eq("user_id", userId).maybeSingle();
  if (error) throw error;
  if (!data) throw new HttpError(404, "Ride not found");
  return data as Ride;
}

type IncomingPoint = { lat: number; lng: number; t: number; acc?: number | null; steps?: number | null; mocked?: boolean };

function cleanIncoming(raw: unknown, after: number): { points: IncomingPoint[]; mocked: boolean } {
  if (!Array.isArray(raw)) throw new HttpError(400, "points must be an array");
  if (raw.length > MAX_POINTS_PER_UPLOAD) throw new HttpError(400, "Too many points in one upload");
  const now = Date.now();
  let mocked = false;
  const points: IncomingPoint[] = [];
  for (const p of raw as IncomingPoint[]) {
    if (!p || typeof p !== "object") continue;
    const { lat, lng, t } = p;
    if (![lat, lng, t].every((v) => typeof v === "number" && Number.isFinite(v))) continue;
    if (Math.abs(lat) > 90 || Math.abs(lng) > 180) continue;
    if (p.mocked) {
      mocked = true; // spoofed location: never counts
      continue;
    }
    if (t > now + 60_000 || t < now - MAX_POINT_AGE_MS || t <= after) continue;
    const acc = typeof p.acc === "number" && Number.isFinite(p.acc) ? p.acc : null;
    const steps = typeof p.steps === "number" && Number.isInteger(p.steps) && p.steps >= 0 && p.steps <= 1_000_000 ? p.steps : null;
    points.push({ lat, lng, t, acc, steps });
  }
  points.sort((a, b) => a.t - b.t);
  return { points, mocked };
}

/**
 * The open trail, plus a few minutes of points before it as context: vehicle speed just before the
 * trail starts still stops the next minutes from counting. `from` is where the open trail starts.
 */
async function loadOpenTrail(db: Db, ride: Ride) {
  let fromT = -Infinity;
  if (ride.trail_from_seq != null) {
    const { data, error } = await db.from("ride_points").select("t").eq("ride_id", ride.id).eq("seq", ride.trail_from_seq).maybeSingle();
    if (error) throw error;
    if (data) fromT = data.t - RULES.vehicleCooldownMs - RULES.vehicleHoldMs;
  }
  const rows: { seq: number; lat: number; lng: number; t: number; accuracy: number | null; steps: number | null }[] = [];
  for (let from = 0; ; from += PAGE) {
    let q = db.from("ride_points").select("seq, lat, lng, t, accuracy, steps").eq("ride_id", ride.id);
    q = Number.isFinite(fromT) ? q.gte("t", fromT) : q.gte("seq", ride.trail_from_seq ?? 0);
    const { data, error } = await q.order("seq").range(from, from + PAGE - 1);
    if (error) throw error;
    rows.push(...(data ?? []));
    if (!data || data.length < PAGE || rows.length >= 6000) break;
  }
  const start = rows.findIndex((r) => r.seq >= (ride.trail_from_seq ?? 0));
  return { rows, from: start < 0 ? rows.length : start };
}

async function addPoints(db: Db, userId: string, body: { rideId?: unknown; points?: unknown }, final = false) {
  const ride = await loadRide(db, userId, body.rideId);
  if (ride.status !== "active") throw new HttpError(409, "This ride has already finished");

  const { points, mocked } = cleanIncoming(body.points, ride.last_point_t ?? 0);
  if (points.length) {
    for (const part of chunks(points, 500)) {
      const { error } = await db.from("ride_points").insert(
        // `steps` only when the phone sent it, so phones without a step counter work either way.
        part.map((p) => ({ ride_id: ride.id, lat: p.lat, lng: p.lng, t: p.t, accuracy: p.acc, ...(p.steps != null ? { steps: p.steps } : {}) })),
      );
      if (error) throw error;
    }
  }

  const { rows: trail, from } = await loadOpenTrail(db, ride);
  const lastT = points.length ? points[points.length - 1].t : (ride.last_point_t ?? 0);
  // The last minute is held back until it's clear the player wasn't getting into a vehicle.
  const analysis = analyzeTrail(trail.map((r) => ({ lat: r.lat, lng: r.lng, t: r.t, acc: r.accuracy, steps: r.steps })), ride.sport, {
    from,
    settledT: final ? Infinity : lastT - RULES.vehicleHoldMs,
  });
  const { events, newHexes: loopHexes, captured } = await applyLoops(db, userId, ride.sport, analysis.loops);
  const pathHexes = await applyPath(db, userId, ride.sport, analysis.steps, (ride.last_point_t ?? 0) - PATH_RECHECK_MS);
  const newHexes = loopHexes + pathHexes;

  const banked = ride.banked_distance_m + analysis.bankedDistanceM;
  const distance = banked + analysis.openDistanceM;
  const start = trail[analysis.restartIndex];
  const update = {
    banked_distance_m: banked,
    distance_m: distance,
    hexes_captured: ride.hexes_captured + newHexes,
    loops_closed: ride.loops_closed + captured,
    last_point_t: points.length ? points[points.length - 1].t : ride.last_point_t,
    trail_from_seq: start ? start.seq : ride.trail_from_seq,
    stolen: mergeStolen(ride.stolen as Stolen[] | null, events),
    ...(mocked && !ride.flagged ? { flagged: true, flag_reason: "mock location" } : {}),
  };
  const { error } = await db.from("rides").update(update).eq("id", ride.id);
  if (error) throw error;

  return {
    accepted: points.length,
    distanceM: Math.round(distance),
    hexesCaptured: update.hexes_captured,
    loopsClosed: update.loops_closed,
    trailStart: start ? { lat: start.lat, lng: start.lng } : null,
    openDistanceM: Math.round(analysis.openDistanceM),
    events,
    warning: mocked ? "Spoofed GPS detected — those points were ignored." : null,
    vehicleUntil: analysis.vehicleUntil && analysis.vehicleUntil > lastT ? analysis.vehicleUntil : null,
  };
}

/** The privacy-trimmed trail club-mates see on feed cards, from this ride's stored points. */
async function ridePoints(db: Db, rideId: string) {
  const pts: { lat: number; lng: number }[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db
      .from("ride_points")
      .select("lat, lng")
      .eq("ride_id", rideId)
      .order("seq")
      .range(from, from + 999);
    if (error) throw error;
    pts.push(...(data ?? []));
    if (!data || data.length < 1000 || pts.length >= 20000) break;
  }
  return pts;
}

/** The player's chosen distance to hide at the start and end of walks (metres, 0–5000). */
async function hideDistance(db: Db, userId: string) {
  const { data } = await db.from("profiles").select("hide_m").eq("id", userId).single();
  const m = Number(data?.hide_m ?? PRIVACY_TRIM_M);
  return Number.isFinite(m) ? Math.min(5000, Math.max(0, m)) : PRIVACY_TRIM_M;
}

/**
 * Hides the player's hexes near where the walk started and ended from everyone else (they keep them).
 * A hex counts as near when its centre is within hideM of either end.
 */
async function hideEnds(db: Db, userId: string, sport: Sport, pts: { lat: number; lng: number }[], hideM: number) {
  if (hideM <= 0 || pts.length < 2) return;
  const ends = [pts[0], pts[pts.length - 1]];
  const near: string[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db
      .from("hex_ownership")
      .select("h3, lat, lng")
      .eq("round_date", todayUtc())
      .eq("sport", sport)
      .eq("owner", userId)
      .eq("hidden", false)
      .range(from, from + 999);
    if (error) throw error;
    for (const h of data ?? []) if (ends.some((e) => distM(e, h) <= hideM)) near.push(h.h3);
    if (!data || data.length < 1000 || from >= 20000) break;
  }
  for (const part of chunks(near, 200)) {
    const { error } = await db
      .from("hex_ownership")
      .update({ hidden: true })
      .eq("round_date", todayUtc())
      .eq("sport", sport)
      .eq("owner", userId)
      .in("h3", part);
    if (error) throw error;
  }
}

async function finishRide(db: Db, userId: string, body: { rideId?: unknown }) {
  let ride = await loadRide(db, userId, body.rideId);
  if (ride.status === "active") {
    // Settle the last minute, which was held back while checking for vehicle speed.
    await addPoints(db, userId, { rideId: ride.id, points: [] }, true);
    ride = await loadRide(db, userId, body.rideId);
    const pts = await ridePoints(db, ride.id);
    const hideM = await hideDistance(db, userId);
    // Hide the ends before the walk stops counting as "in progress", so they never show.
    await hideEnds(db, userId, ride.sport, pts, hideM);
    const { error } = await db
      .from("rides")
      .update({ status: "finished", ended_at: new Date().toISOString(), preview: trailPreview(pts, hideM) })
      .eq("id", ride.id);
    if (error) throw error;
  }
  const { data } = await db
    .from("rides")
    .select("distance_m, hexes_captured, loops_closed, started_at, ended_at")
    .eq("id", ride.id)
    .single();
  return data;
}

// Unused while import is switched off (see the "import" case below).
async function _importRide(db: Db, userId: string, body: { gpx?: unknown; file?: unknown; sport?: unknown }) {
  if (body.sport !== undefined && !isSport(body.sport)) badSport();
  const f = (body.file ?? (typeof body.gpx === "string" ? { name: "ride.gpx", text: body.gpx } : null)) as TrackFile | null;
  if (!f || typeof f.name !== "string" || (typeof f.text !== "string" && typeof f.base64 !== "string")) {
    throw new HttpError(400, "No ride file received.");
  }
  if ((f.text ?? f.base64 ?? "").length > MAX_FILE_CHARS) throw new HttpError(413, "File too large");
  let parsed: Pt[];
  let fileSport: Sport | null;
  try {
    ({ points: parsed, sport: fileSport } = readTrackWithSport({ name: f.name.slice(0, 200), text: f.text, base64: f.base64 }));
  } catch (e) {
    throw new HttpError(400, e instanceof TrackError ? e.message : "That file couldn’t be read.");
  }

  const roundStart = Date.parse(todayUtc() + "T00:00:00Z");
  const now = Date.now();
  const all = thin(parsed);
  const points = all.filter((p) => p.t >= roundStart && p.t <= now + 60_000);
  if (points.length < 10) {
    throw new HttpError(
      400,
      all.length
        ? "This ride isn't from today's round. Imported rides only count on the day they happen (UTC)."
        : "No GPS points with times found in this file (indoor rides can’t capture territory).",
    );
  }

  // The file says what it is (ride, run, walk); otherwise the map the rider is on.
  const sport: Sport = fileSport ?? (isSport(body.sport) ? body.sport : "bike");
  const startedAt = new Date(points[0].t).toISOString();
  const { data: dup } = await db
    .from("rides")
    .select("id")
    .eq("user_id", userId)
    .eq("source", "import")
    .eq("started_at", startedAt)
    .maybeSingle();
  if (dup) throw new HttpError(409, "You've already imported this ride.");

  const { data: ride, error } = await db
    .from("rides")
    .insert({
      user_id: userId,
      source: "import",
      sport,
      status: "finished",
      started_at: startedAt,
      ended_at: new Date(points[points.length - 1].t).toISOString(),
      last_point_t: points[points.length - 1].t,
    })
    .select("id")
    .single();
  if (error) throw error;

  for (const part of chunks(points, 1000)) {
    const { error: e } = await db
      .from("ride_points")
      .insert(part.map((p: Pt) => ({ ride_id: ride.id, lat: p.lat, lng: p.lng, t: p.t, accuracy: null })));
    if (e) throw e;
  }

  const analysis = analyzeTrail(points, sport);
  const { events, newHexes: loopHexes, captured } = await applyLoops(db, userId, sport, analysis.loops);
  const newHexes = loopHexes + (await applyPath(db, userId, sport, analysis.steps, -Infinity));
  const distance = analysis.bankedDistanceM + analysis.openDistanceM;
  await db
    .from("rides")
    .update({
      distance_m: distance,
      banked_distance_m: distance,
      hexes_captured: newHexes,
      loops_closed: captured,
      preview: trailPreview(points),
      stolen: mergeStolen([], events),
    })
    .eq("id", ride.id);

  return { rideId: ride.id, sport, distanceM: Math.round(distance), hexesCaptured: newHexes, loopsClosed: captured, events };
}

function badSport(): never {
  throw new HttpError(400, "sport must be \"bike\" or \"foot\"");
}

// ---------------------------------------------------------------------------
// Feedback → database (private; read it in the Supabase dashboard)
// ---------------------------------------------------------------------------

const FEEDBACK_PER_DAY = 5;

async function submitFeedback(db: Db, userId: string, body: { message?: unknown; context?: unknown }) {
  const message = typeof body.message === "string" ? body.message.trim() : "";
  if (message.length < 3 || message.length > 2000) throw new HttpError(400, "Write between 3 and 2000 characters.");
  const raw = (body.context && typeof body.context === "object" ? body.context : {}) as Record<string, unknown>;
  // Keep only short, known, non-personal fields.
  const context: Record<string, string> = {};
  for (const k of ["screen", "platform", "appVersion", "userAgent", "kind"]) {
    if (typeof raw[k] === "string") context[k] = (raw[k] as string).slice(0, 200);
  }

  const since = new Date(Date.now() - 24 * 3600 * 1000).toISOString();
  const { count } = await db
    .from("feedback")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .gte("created_at", since);
  if ((count ?? 0) >= FEEDBACK_PER_DAY) throw new HttpError(429, "Thanks! You’ve sent a lot today — try again tomorrow.");

  const { error } = await db.from("feedback").insert({ user_id: userId, message, context });
  if (error) throw error;

  // Stays in the database only (owner reads it in the Supabase dashboard). It used to be filed
  // as a GitHub issue, but the repo is public, so players' words would have been public too.
  return { ok: true, filed: false };
}

// ---------------------------------------------------------------------------

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "Use POST" }, 405);

  const url = Deno.env.get("SUPABASE_URL");
  const key = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? Deno.env.get("SUPABASE_SECRET_KEY");
  if (!url || !key) return json({ error: "Server is missing SUPABASE_URL or the service key" }, 500);
  const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "");
  const { data: auth } = await db.auth.getUser(token);
  const user = auth?.user;
  if (!user) return json({ error: "Not signed in" }, 401);

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return json({ error: "Bad JSON" }, 400);
  }

  try {
    switch (body.action) {
      case "start":
        return json(await startRide(db, user.id, body));
      case "points":
        return json(await addPoints(db, user.id, body));
      case "finish":
        return json(await finishRide(db, user.id, body));
      case "import":
        // Switched off: an uploaded file can't prove someone walked it. (Kept in code in case it
        // comes back with checks, e.g. only from trusted services.)
        return json({ error: "Importing walks is switched off. Record them live in LOOP." }, 410);
      case "feedback":
        return json(await submitFeedback(db, user.id, body));
      default:
        return json({ error: "Unknown action" }, 400);
    }
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.message }, e.status);
    console.error(e);
    return json({ error: "Server error" }, 500);
  }
});
