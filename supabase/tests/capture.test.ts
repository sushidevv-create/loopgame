import { test } from "node:test";
import assert from "node:assert/strict";
import { cellToLatLng, getResolution, latLngToCell } from "h3-js";
import { analyzeTrail, cellGeometry, cellsForLoop, cellsForPath, distM, H3_RES, pathTakes, ringAreaKm2, RULES, vehicleTimes, type Pt } from "../functions/_shared/capture.ts";
import { parseGpx, parseTcx, readTrack, readTrackWithSport, sportFromLabel, thin } from "../functions/_shared/tracks.ts";
import { Encoder, Profile } from "@garmin/fitsdk";
import { gzipSync, zipSync } from "fflate";
import { at, rect, ride, square } from "./simulate.ts";

const captured = (pts: Pt[]) => analyzeTrail(pts).loops.filter((l) => l.status === "captured");

test("a 600 m square loop is captured, with a sensible number of hexagons", () => {
  const a = analyzeTrail(ride(square(600)));
  assert.equal(a.loops.length, 1);
  assert.equal(a.loops[0].status, "captured");
  assert.ok(Math.abs(a.loops[0].areaKm2 - 0.36) < 0.03, `area ${a.loops[0].areaKm2}`);
  const cells = cellsForLoop(a.loops[0].ring);
  // 0.36 km² / ~0.015 km² per hex ≈ 24 inside, plus the hexes along the 2.4 km path.
  assert.ok(cells.length >= 25 && cells.length <= 90, `cells ${cells.length}`);
  // Every cell inside the square's middle is included.
  const centre = at(300, 300);
  assert.ok(cells.includes(latLngToCell(centre.lat, centre.lng, RULES.h3Res)));
});

test("distance is counted once and matches the route length", () => {
  const a = analyzeTrail(ride(square(600)));
  const total = a.bankedDistanceM + a.openDistanceM;
  assert.ok(Math.abs(total - 2400) < 60, `distance ${total}`);
});

test("riding the same square twice closes two loops", () => {
  const route = [...square(500), ...square(500).slice(1)];
  assert.equal(captured(ride(route)).length, 2);
});

test("a loop shorter than the minimum ride length closes nothing", () => {
  const a = analyzeTrail(ride(square(80))); // 320 m of riding
  assert.equal(a.loops.length, 0);
});

test("a thin loop with too little area captures nothing", () => {
  const a = analyzeTrail(ride(rect(250, 10)));
  assert.equal(a.loops.length, 1);
  assert.equal(a.loops[0].status, "too_small");
});

test("a loop bigger than 3 km² captures nothing", () => {
  const a = analyzeTrail(ride(square(2500), { speed: 8 }));
  assert.equal(a.loops.length, 1);
  assert.equal(a.loops[0].status, "too_big");
});

test("a vehicle jump cuts the trail, so no loop can be closed across it", () => {
  const out = ride([[0, 0], [400, 0]]);
  const last = out[out.length - 1];
  // 2 km in 6 seconds, then ride a loop that comes back to the start of the first leg.
  const after = ride([[2400, 0], [2400, 400], [0, 400], [0, 0]], { t0: last.t + 6000 });
  const a = analyzeTrail([...out, ...after]);
  assert.ok(a.vehicleUntil, "the jump counts as vehicle speed");
  assert.equal(captured([...out, ...after]).length, 0);
});

test("a single GPS spike is ignored and the loop still closes", () => {
  const pts = ride(square(600));
  const k = 40;
  pts[k] = { ...pts[k], ...at(3000, 3000) }; // one wild point
  const a = analyzeTrail(pts);
  assert.equal(a.breaks, 0);
  assert.equal(a.loops.filter((l) => l.status === "captured").length, 1);
});

test("points with poor GPS accuracy are ignored", () => {
  const pts = ride(square(600), { acc: 80 });
  assert.equal(analyzeTrail(pts).loops.length, 0);
});

test("a fast point at the very end is left for the next upload to decide", () => {
  const pts = ride([[0, 0], [300, 0]]);
  const last = pts[pts.length - 1];
  pts.push({ ...at(1500, 0), t: last.t + 3000, acc: 5 });
  const a = analyzeTrail(pts);
  assert.equal(a.breaks, 0);
  assert.ok(Math.abs(a.openDistanceM - 300) < 25);
});

test("uploading in small batches gives the same result as one big upload (server replay)", () => {
  const route = [...square(500), ...square(500).slice(1), [200, -300], [200, 0]] as [number, number][];
  const pts = ride(route);
  const oneShot = analyzeTrail(pts);

  // Replay the way the edge function works: re-analyse the open trail after every batch.
  let trailStart = 0;
  let loops = 0;
  let banked = 0;
  let open = 0;
  for (let end = 7; end <= pts.length + 7; end += 7) {
    const trail = pts.slice(trailStart, Math.min(end, pts.length));
    const a = analyzeTrail(trail);
    loops += a.loops.filter((l) => l.status === "captured").length;
    banked += a.bankedDistanceM;
    open = a.openDistanceM;
    trailStart += a.restartIndex;
  }
  assert.equal(loops, oneShot.loops.filter((l) => l.status === "captured").length);
  assert.ok(Math.abs(banked + open - (oneShot.bankedDistanceM + oneShot.openDistanceM)) < 1);
});

test("standing still doesn't add distance", () => {
  const pts = ride([[0, 0], [200, 0]]);
  const last = pts[pts.length - 1];
  for (let i = 1; i <= 50; i++) pts.push({ ...last, lat: last.lat + 0.000005 * (i % 2), t: last.t + i * 3000 });
  const a = analyzeTrail(pts);
  assert.ok(a.openDistanceM < 230, `distance ${a.openDistanceM}`);
});

test("ring area of a 1 km square is 1 km²", () => {
  assert.ok(Math.abs(ringAreaKm2(square(1000).slice(0, 4).map(([x, y]) => at(x, y))) - 1) < 0.01);
});

test("cell geometry gives 6 boundary points around the centre", () => {
  const p = at(0, 0);
  const cell = latLngToCell(p.lat, p.lng, RULES.h3Res);
  const g = cellGeometry(cell);
  assert.equal(g.boundary.length, 6);
  const [lat, lng] = cellToLatLng(cell);
  assert.ok(Math.abs(g.lat - lat) < 1e-9 && Math.abs(g.lng - lng) < 1e-9);
});

test("GPX files are parsed, sorted and thinned", () => {
  const pts = ride(square(600), { every: 1 });
  const gpx =
    `<?xml version="1.0"?><gpx version="1.1" creator="test"><trk><name>Morning Ride</name><trkseg>` +
    pts
      .map((p) => `<trkpt lat="${p.lat.toFixed(7)}" lon="${p.lng.toFixed(7)}"><ele>3.2</ele><time>${new Date(p.t).toISOString()}</time></trkpt>`)
      .join("\n") +
    `<trkpt lat="1" lon="1"/></trkseg></trk></gpx>`;
  const parsed = parseGpx(gpx);
  assert.equal(parsed.length, pts.length); // the point without a time is dropped
  const thinned = thin(parsed);
  assert.ok(thinned.length < parsed.length / 1.5);
  assert.equal(captured(thinned).length, 1);
});

// ---- Strava / Garmin file formats -------------------------------------------------

const loopPts = () => ride(square(600), { every: 1 });
const toB64 = (u8: Uint8Array) => Buffer.from(u8).toString("base64");

function makeTcx(pts: Pt[]) {
  return `<?xml version="1.0"?><TrainingCenterDatabase><Activities><Activity Sport="Biking"><Lap><Track>` +
    pts.map((p) => `<Trackpoint><Time>${new Date(p.t).toISOString()}</Time><Position><LatitudeDegrees>${p.lat}</LatitudeDegrees><LongitudeDegrees>${p.lng}</LongitudeDegrees></Position></Trackpoint>`).join("") +
    `<Trackpoint><Time>2026-12-12T09:00:00Z</Time><HeartRateBpm><Value>120</Value></HeartRateBpm></Trackpoint>` +
    `</Track></Lap></Activity></Activities></TrainingCenterDatabase>`;
}

function makeFit(pts: Pt[]) {
  const enc = new Encoder();
  enc.onMesg(Profile.MesgNum.FILE_ID, { manufacturer: "development", product: 0, timeCreated: new Date(pts[0].t), type: "activity" });
  const semi = 2 ** 31 / 180;
  for (const p of pts) {
    enc.onMesg(Profile.MesgNum.RECORD, { timestamp: new Date(p.t), positionLat: Math.round(p.lat * semi), positionLong: Math.round(p.lng * semi) });
  }
  return enc.close() as Uint8Array;
}

test("TCX files (Garmin Connect / Strava) are read and capture a loop", () => {
  const pts = parseTcx(makeTcx(loopPts()));
  assert.ok(pts.length > 100);
  assert.equal(captured(thin(pts)).length, 1);
});

test("FIT files (bike computers) are read and capture a loop", () => {
  const src = loopPts();
  const pts = readTrack({ name: "Morning_Ride.fit", base64: toB64(makeFit(src)) });
  // FIT stores whole seconds and ~1 cm positions
  assert.ok(Math.abs(pts.length - src.length) <= 1, `${pts.length} vs ${src.length}`);
  assert.ok(Math.abs(pts[10].lat - src[10].lat) < 1e-6);
  assert.equal(captured(thin(pts)).length, 1);
});

test("Garmin 'Export Original' zip and gzipped files are unpacked", () => {
  const fit = makeFit(loopPts());
  const zipped = zipSync({ "123456789_ACTIVITY.fit": fit, "readme.txt": new TextEncoder().encode("hi") });
  assert.equal(captured(thin(readTrack({ name: "activity_123456789.zip", base64: toB64(zipped) }))).length, 1);
  assert.equal(captured(thin(readTrack({ name: "ride.fit.gz", base64: toB64(gzipSync(fit)) }))).length, 1);
  const gpxText = `<gpx><trk><trkseg>${loopPts().map((p) => `<trkpt lat="${p.lat}" lon="${p.lng}"><time>${new Date(p.t).toISOString()}</time></trkpt>`).join("")}</trkseg></trk></gpx>`;
  assert.equal(captured(thin(readTrack({ name: "ride.gpx.gz", base64: toB64(gzipSync(new TextEncoder().encode(gpxText))) }))).length, 1);
});

test("bad or unsupported files give a clear error", () => {
  assert.throws(() => readTrack({ name: "notes.txt", text: "hello" }), /Unsupported file/);
  assert.throws(() => readTrack({ name: "broken.fit", base64: toB64(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14])) }), /couldn’t be read/);
  assert.throws(() => readTrack({ name: "empty.zip", base64: toB64(zipSync({ "a.txt": new Uint8Array([1]) })) }), /no .fit/);
});

test("on foot: a running loop captures, but bike speed on the foot map does not", () => {
  const run = ride(square(400), { speed: 3.3 }); // ~12 km/h
  assert.equal(analyzeTrail(run, "foot").loops.filter((l) => l.status === "captured").length, 1);
  const bike = ride(square(600), { speed: 8 }); // ~29 km/h: too fast for the foot map
  assert.equal(analyzeTrail(bike, "foot").loops.filter((l) => l.status === "captured").length, 0);
  assert.equal(analyzeTrail(bike, "bike").loops.filter((l) => l.status === "captured").length, 1);
});

test("the sport is read from Strava / Garmin activity labels", () => {
  for (const v of ["cycling", "Biking", "road_biking", "Ride", "1", "e_biking", "mountain_biking"]) assert.equal(sportFromLabel(v), "bike", v);
  for (const v of ["running", "Running", "trail_running", "walking", "hiking", "Run", "9", "10"]) assert.equal(sportFromLabel(v), "foot", v);
  for (const v of ["", "Other", "swimming", undefined]) assert.equal(sportFromLabel(v), null, String(v));
});

test("files carry their sport: GPX <type>, TCX Sport, FIT session", () => {
  const pts = loopPts();
  const gpx = (type: string) =>
    `<gpx><trk><name>Run</name><type>${type}</type><trkseg>${pts.map((p) => `<trkpt lat="${p.lat}" lon="${p.lng}"><time>${new Date(p.t).toISOString()}</time></trkpt>`).join("")}</trkseg></trk></gpx>`;
  assert.equal(readTrackWithSport({ name: "a.gpx", text: gpx("running") }).sport, "foot");
  assert.equal(readTrackWithSport({ name: "a.gpx", text: gpx("cycling") }).sport, "bike");
  assert.equal(readTrackWithSport({ name: "a.gpx", text: gpx("").replace("<type></type>", "") }).sport, null);
  assert.equal(readTrackWithSport({ name: "a.tcx", text: makeTcx(pts) }).sport, "bike");
  assert.equal(readTrackWithSport({ name: "a.tcx", text: makeTcx(pts).replace('Sport="Biking"', 'Sport="Running"') }).sport, "foot");
  const enc = new Encoder();
  enc.onMesg(Profile.MesgNum.FILE_ID, { manufacturer: "development", product: 0, timeCreated: new Date(pts[0].t), type: "activity" });
  const semi = 2 ** 31 / 180;
  for (const p of pts) enc.onMesg(Profile.MesgNum.RECORD, { timestamp: new Date(p.t), positionLat: Math.round(p.lat * semi), positionLong: Math.round(p.lng * semi) });
  enc.onMesg(Profile.MesgNum.SESSION, { timestamp: new Date(pts[pts.length - 1].t), sport: "walking" });
  assert.equal(readTrackWithSport({ name: "walk.fit", base64: toB64(enc.close() as Uint8Array) }).sport, "foot");
  assert.equal(readTrackWithSport({ name: "ride.fit", base64: toB64(makeFit(pts)) }).sport, null);
});

test("on foot uses smaller hexagons (~50 m): the same loop takes about 7× as many", () => {
  const ring = analyzeTrail(ride(square(600))).loops[0].ring;
  const bike = cellsForLoop(ring, "bike");
  const foot = cellsForLoop(ring, "foot");
  assert.equal(H3_RES.bike, 10);
  assert.equal(H3_RES.foot, 11);
  assert.ok(bike.every((c) => getResolution(c) === 10));
  assert.ok(foot.every((c) => getResolution(c) === 11));
  // 0.36 km² / ~0.00215 km² ≈ 167 inside, plus the cells along the path.
  assert.ok(foot.length >= 160 && foot.length <= 420, `foot cells ${foot.length}`);
  assert.ok(foot.length > bike.length * 4, `bike ${bike.length}, foot ${foot.length}`);
  const centre = at(300, 300);
  assert.ok(foot.includes(latLngToCell(centre.lat, centre.lng, 11)));
});

test("on foot: the smallest allowed walking loop still takes a handful of hexagons", () => {
  const loops = analyzeTrail(ride(square(110), { speed: 2.5 }), "foot").loops;
  assert.equal(loops[0]?.status, "captured");
  const n = cellsForLoop(loops[0].ring, "foot").length;
  assert.ok(n >= 6, `cells ${n}`);
});

// ---- path capture -------------------------------------------------------

test("path: a straight 2 km ride takes the hexagons it passes through, with no loop", () => {
  const a = analyzeTrail(ride([[0, 0], [2000, 0]]));
  assert.equal(a.loops.length, 0);
  const cells = cellsForPath(a.steps);
  // ~130 m hexagons along a 2 km line: roughly 15–35 cells.
  assert.ok(cells.size >= 12 && cells.size <= 40, `cells ${cells.size}`);
  const mid = at(1000, 0);
  assert.ok(cells.has(latLngToCell(mid.lat, mid.lng, 10)));
});

test("path: on foot the same walk takes more, smaller hexagons", () => {
  const steps = analyzeTrail(ride([[0, 0], [1000, 0]], { speed: 1.5 }), "foot").steps;
  const bike = cellsForPath(steps, "bike").size;
  const foot = cellsForPath(steps, "foot").size;
  assert.ok(foot > bike * 2, `bike ${bike}, foot ${foot}`);
});

test("path: a vehicle jump earns nothing between the two points", () => {
  const leg1 = ride([[0, 0], [300, 0]]);
  const last = leg1[leg1.length - 1];
  // 4.7 km in 10 s, then 3 minutes waiting nearby, then a ride that counts again.
  const leg2 = ride([[5000, 0], [5100, 0]], { t0: last.t + 10_000, speed: 1 });
  const leg3 = ride([[5100, 0], [5600, 0]], { t0: last.t + 10_000 + RULES.vehicleCooldownMs + 10_000 });
  const cells = cellsForPath(analyzeTrail([...leg1, ...leg2, ...leg3]).steps);
  const between = at(2500, 0);
  assert.ok(!cells.has(latLngToCell(between.lat, between.lng, 10)), "no hexes along the jump");
  const right = at(5050, 0);
  assert.ok(!cells.has(latLngToCell(right.lat, right.lng, 10)), "nothing right after the jump");
  const end = at(5500, 0);
  assert.ok(cells.has(latLngToCell(end.lat, end.lng, 10)), "riding counts again after the cooldown");
});

test("path: riding at car speed on the foot map earns nothing", () => {
  const steps = analyzeTrail(ride([[0, 0], [2000, 0]], { speed: 12 }), "foot").steps;
  assert.equal(cellsForPath(steps, "foot").size, 0);
});

test("path: re-checking an open trail only looks at new steps", () => {
  const pts = ride([[0, 0], [2000, 0]]);
  const a = analyzeTrail(pts);
  const half = pts[Math.floor(pts.length / 2)].t;
  const recent = cellsForPath(a.steps, "bike", half);
  const all = cellsForPath(a.steps, "bike");
  assert.ok(recent.size > 0 && recent.size < all.size, `recent ${recent.size}, all ${all.size}`);
  const start = at(0, 0);
  assert.ok(!recent.has(latLngToCell(start.lat, start.lng, 10)));
});

test("path: free hexes are taken; a rival's only if they took it before you passed", () => {
  assert.equal(pathTakes(undefined, "me", 1000), true);
  assert.equal(pathTakes({ owner: "me", at: 500 }, "me", 1000), false);
  assert.equal(pathTakes({ owner: "rival", at: 500 }, "me", 1000), true); // you rode through after them: steal
  assert.equal(pathTakes({ owner: "rival", at: 1500 }, "me", 1000), false); // they took it after your pass
});

test("path and loop: closing a loop still captures everything inside", () => {
  const a = analyzeTrail(ride(square(600)));
  assert.equal(a.loops[0].status, "captured");
  const path = cellsForPath(a.steps);
  const loop = new Set(cellsForLoop(a.loops[0].ring));
  // The path is (about) the loop's edge; the loop adds the inside on top.
  assert.ok(loop.size > path.size, `loop ${loop.size}, path ${path.size}`);
  const centre = at(300, 300);
  assert.ok(!path.has(latLngToCell(centre.lat, centre.lng, 10)) && loop.has(latLngToCell(centre.lat, centre.lng, 10)));
});

// ---- feed preview ---------------------------------------------------------

test("feed preview: cuts 200 m off both ends, so the start and finish aren't shared", async () => {
  const { trailPreview, PRIVACY_TRIM_M } = await import("../functions/_shared/feed.ts");
  const pts = ride([[0, 0], [1500, 0]]).map(({ lat, lng }) => ({ lat, lng }));
  const prev = trailPreview(pts)!;
  assert.ok(prev && prev.length >= 2 && prev.length <= 201);
  const start = at(0, 0), end = at(1500, 0);
  const d = (a: { lat: number; lng: number }, p: [number, number]) => {
    const dx = (p[1] - a.lng) * 111320 * Math.cos((a.lat * Math.PI) / 180), dy = (p[0] - a.lat) * 110540;
    return Math.hypot(dx, dy);
  };
  assert.ok(Math.min(...prev.map((p) => d(start, p))) >= PRIVACY_TRIM_M - 5, "nothing near the start");
  assert.ok(Math.min(...prev.map((p) => d(end, p))) >= PRIVACY_TRIM_M - 5, "nothing near the finish");
  // Too short to share anything once trimmed.
  assert.equal(trailPreview(ride([[0, 0], [400, 0]]).map(({ lat, lng }) => ({ lat, lng }))), null);
});

test("feed steals: adds up across batches and keeps the top 5", async () => {
  const { mergeStolen } = await import("../functions/_shared/feed.ts");
  const a = mergeStolen([{ username: "mila", count: 2 }], [{ type: "captured", stolen: [{ username: "mila", count: 3 }, { username: "tom", count: 1 }] }]);
  assert.deepEqual(a, [{ username: "mila", count: 5 }, { username: "tom", count: 1 }]);
  const many = mergeStolen([], [{ type: "captured", stolen: "abcdefg".split("").map((u, i) => ({ username: u, count: i + 1 })) }]);
  assert.equal(many.length, 5);
  assert.equal(many[0].username, "g");
});

// ---------------------------------------------------------------------------
// Vehicles: nobody on a bus, in a car or on a train takes hexes.
// ---------------------------------------------------------------------------

const cellAt = (x: number, y: number) => {
  const p = at(x, y);
  return latLngToCell(p.lat, p.lng, H3_RES.foot);
};

/** A city bus: pulls away slowly, speeds up between stops, waits at stops. 1 fix per second. */
function busRide(x0: number, t0: number): Pt[] {
  const out: Pt[] = [];
  let x = x0;
  let t = t0;
  for (let stop = 0; stop < 4; stop++) {
    for (let s = 0; s < 20; s++) out.push({ ...at((x += 2.5), 0), t: (t += 1000), acc: 8 }); // pulling away, 9 km/h
    for (let s = 0; s < 40; s++) out.push({ ...at((x += 9), 0), t: (t += 1000), acc: 8 }); // 32 km/h between stops
    for (let s = 0; s < 25; s++) out.push({ ...at(x, 0), t: (t += 1000), acc: 8 }); // at the stop
  }
  return out;
}

test("vehicle: a bus ride between two walks takes nothing, and the walk after counts again after 3 minutes", () => {
  const walk1 = ride([[-800, 0], [0, 0]], { speed: 1.4, every: 1 }); // 10 minutes on foot
  const bus = busRide(0, walk1[walk1.length - 1].t + 60_000); // waits a minute at the stop
  const busEnd = bus[bus.length - 1];
  const endX = (busEnd.lng - at(0, 0).lng) * 111_320 * Math.cos((52.3676 * Math.PI) / 180);
  const walk2 = ride([[endX, 0], [endX, 900]], { speed: 1.4, every: 1, t0: busEnd.t + 1000 });
  const a = analyzeTrail([...walk1, ...bus, ...walk2], "foot");
  const cells = cellsForPath(a.steps, "foot");
  assert.ok(cells.has(cellAt(-600, 0)), "the walk to the bus stop counts");
  for (const x of [100, 400, 900, endX - 50]) assert.ok(!cells.has(cellAt(x, 0)), `no hex on the bus route at ${x} m`);
  assert.ok(!cells.has(cellAt(endX, 100)), "nothing in the first minutes off the bus");
  assert.ok(cells.has(cellAt(endX, 800)), "walking counts again after the cooldown");
});

test("vehicle: the slow minute before the bus speeds up doesn't count either", () => {
  const bus = busRide(0, Date.UTC(2026, 11, 12, 9, 0, 0));
  const a = analyzeTrail(bus, "foot");
  assert.equal(cellsForPath(a.steps, "foot").size, 0);
});

test("vehicle: GPS noise while walking is never mistaken for a vehicle", () => {
  const walk = ride([[0, 0], [1500, 0], [1500, 600]], { speed: 1.4, every: 1, acc: 25 });
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5) * 2;
  const noisy = walk.map((p) => ({ ...p, lat: p.lat + (rnd() * 20) / 111_320, lng: p.lng + (rnd() * 20) / 68_000 }));
  assert.deepEqual(vehicleTimes(noisy, "foot"), []);
  assert.ok(cellsForPath(analyzeTrail(noisy, "foot").steps, "foot").size > 20);
});

test("vehicle: a running pace (14 km/h) is fine", () => {
  const run = ride(square(500), { speed: 3.9, every: 1 });
  assert.deepEqual(vehicleTimes(run, "foot"), []);
  assert.equal(analyzeTrail(run, "foot").loops.filter((l) => l.status === "captured").length, 1);
});

test("vehicle: the last minute waits; batch uploads (with context) match one run at the end", () => {
  const walk1 = ride(square(300, -800, -150), { speed: 1.4, every: 1 });
  const bus = busRide(0, walk1[walk1.length - 1].t + 180_000);
  const busEnd = bus[bus.length - 1];
  // Off the bus: 4 minutes north on foot, then a loop.
  const walk2 = ride([[1640, 0], [1640, 340], ...square(300, 1640, 340).slice(1)], { speed: 1.4, every: 1, t0: busEnd.t + 1000 });
  const pts = [...walk1, ...bus, ...walk2];
  const whole = analyzeTrail(pts, "foot");
  const wholeCells = cellsForPath(whole.steps, "foot");

  // Server replay: open trail plus context, settled up to a minute ago, re-checked from 2 minutes back.
  let fromIdx = 0;
  let prevLast = 0;
  const cells = new Set<string>();
  let loops = 0;
  const run = (upTo: number, final: boolean) => {
    const startT = pts[fromIdx].t - RULES.vehicleCooldownMs - RULES.vehicleHoldMs;
    const ctx = pts.findIndex((p) => p.t >= startT);
    const slice = pts.slice(ctx, upTo);
    const lastT = slice[slice.length - 1].t;
    const a = analyzeTrail(slice, "foot", { from: fromIdx - ctx, settledT: final ? Infinity : lastT - RULES.vehicleHoldMs });
    loops += a.loops.filter((l) => l.status === "captured").length;
    for (const c of cellsForPath(a.steps, "foot", prevLast - 120_000).keys()) cells.add(c);
    fromIdx = ctx + a.restartIndex;
    prevLast = lastT;
  };
  for (let end = 8; end < pts.length; end += 8) run(end, false);
  run(pts.length, true);
  assert.equal(loops, whole.loops.filter((l) => l.status === "captured").length);
  assert.ok(loops >= 1);
  assert.deepEqual([...cells].sort(), [...wholeCells.keys()].sort());
});

// ---------------------------------------------------------------------------
// Step check (iPhone): moving without steps is a vehicle; real walking ends the wait early.
// ---------------------------------------------------------------------------

/**
 * Adds the phone's step count the way the app sends it: on one point every `every` seconds,
 * `perMetre` steps per metre moved, reported `lagS` seconds late.
 */
function withSteps(pts: Pt[], perMetre: (i: number) => number, every = 8, lagS = 0): Pt[] {
  const cum: number[] = [0];
  for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + distM(pts[i - 1], pts[i]) * perMetre(i));
  let lastSent = -Infinity;
  return pts.map((p, i) => {
    if (p.t - lastSent < every * 1000) return p;
    lastSent = p.t;
    let k = i;
    while (k > 0 && pts[k].t > p.t - lagS * 1000) k--;
    return { ...p, steps: Math.round(cum[k]) };
  });
}

test("steps: a bus that never goes faster than 13 km/h takes nothing when the phone counts no steps", () => {
  const crawl = ride([[0, 0], [1500, 0]], { speed: 3.6, every: 1 }); // 13 km/h: speed alone can't tell
  assert.deepEqual(vehicleTimes(crawl, "foot"), [], "speed alone sees a runner");
  const bus = withSteps(crawl, () => 0.05); // a few bumps counted as steps
  assert.equal(cellsForPath(analyzeTrail(bus, "foot").steps, "foot").size, 0);
});

test("steps: walking with steps reported every 8 s, 10 s late, is never taken for a vehicle", () => {
  const walk = withSteps(ride([[0, 0], [1200, 0], [1200, 500]], { speed: 1.4, every: 1 }), () => 1.3, 8, 10);
  assert.deepEqual(vehicleTimes(walk, "foot"), []);
  assert.ok(cellsForPath(analyzeTrail(walk, "foot").steps, "foot").size > 30);
});

test("steps: after a bus, 15 seconds of real walking is enough to count again", () => {
  const bus = busRide(0, Date.UTC(2026, 11, 12, 9, 0, 0));
  const end = bus[bus.length - 1];
  const walk = ride([[1640, 0], [1640, 400]], { speed: 1.4, every: 1, t0: end.t + 1000 });
  const pts = withSteps([...bus, ...walk], (i) => (i > bus.length ? 1.3 : 0.02));
  const cells = cellsForPath(analyzeTrail(pts, "foot").steps, "foot");
  assert.ok(!cells.has(cellAt(800, 0)), "nothing on the bus");
  assert.ok(cells.has(cellAt(1640, 120)), "counts again after about 30 s on foot, not 3 minutes");
  // The same trip on a phone without step counting waits the full 3 minutes.
  const noSteps = cellsForPath(analyzeTrail([...bus, ...walk], "foot").steps, "foot");
  assert.ok(!noSteps.has(cellAt(1640, 120)));
});
