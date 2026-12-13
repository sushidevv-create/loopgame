// Makes a GPX file of a fake 700 m square loop ridden "just now", so you can try
// the "Import a ride (GPX)" button without going outside.
//
//   node tools/make-test-gpx.mjs <lat> <lng> [sideMetres]
//
// Use any coordinates you like (for example a park you'd ride around).
// Output: test-loop.gpx in the current folder.

import { writeFileSync } from "node:fs";

const [lat0, lng0, sideArg] = process.argv.slice(2).map(Number);
if (!Number.isFinite(lat0) || !Number.isFinite(lng0)) {
  console.error("Usage: node tools/make-test-gpx.mjs <lat> <lng> [sideMetres]");
  process.exit(1);
}
const side = Number.isFinite(sideArg) ? sideArg : 700;
const mLat = 111_320;
const mLng = 111_320 * Math.cos((lat0 * Math.PI) / 180);
const corners = [[0, 0], [side, 0], [side, side], [0, side], [0, 0]];
const speed = 6; // m/s ≈ 22 km/h
const every = 3; // seconds between points

const pts = [];
let t = Date.now() - 20 * 60 * 1000; // started 20 minutes ago
for (let i = 1; i < corners.length; i++) {
  const [x0, y0] = corners[i - 1];
  const [x1, y1] = corners[i];
  const len = Math.hypot(x1 - x0, y1 - y0);
  for (let s = 0; s < len; s += speed * every) {
    const x = x0 + ((x1 - x0) * s) / len;
    const y = y0 + ((y1 - y0) * s) / len;
    pts.push({ lat: lat0 + y / mLat, lng: lng0 + x / mLng, t });
    t += every * 1000;
  }
}
pts.push({ lat: lat0, lng: lng0, t });

const gpx = `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="LOOP test" xmlns="http://www.topografix.com/GPX/1/1">
<trk><name>Test loop</name><trkseg>
${pts.map((p) => `<trkpt lat="${p.lat.toFixed(7)}" lon="${p.lng.toFixed(7)}"><time>${new Date(p.t).toISOString()}</time></trkpt>`).join("\n")}
</trkseg></trk></gpx>
`;
writeFileSync("test-loop.gpx", gpx);
console.log(`Wrote test-loop.gpx: ${pts.length} points, ${(side * 4) / 1000} km square loop.`);
