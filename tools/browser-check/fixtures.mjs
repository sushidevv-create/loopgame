// Fake map data around a neutral test city (Amsterdam), using the real H3 grid.
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path from "node:path";
const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(path.join(here, "../../supabase/tests/package.json"));
const { polygonToCells, cellToBoundary } = require("h3-js");
import fs from "node:fs";
const ME = "11111111-1111-4111-8111-111111111111";
const riders = [
  { id: ME, username: "you_rider", color: "#C6F432" },
  { id: "22222222-2222-4222-8222-222222222222", username: "marco_r", color: "#FF8A4C" },
  { id: "33333333-3333-4333-8333-333333333333", username: "lea_m", color: "#5AA9FF" },
  { id: "44444444-4444-4444-8444-444444444444", username: "sami_k", color: "#A78BFA" },
];
const blob = (lat, lng, r) => { const pts = []; for (let i = 0; i < 24; i++) { const a = (i / 24) * 2 * Math.PI; pts.push([lat + r * Math.sin(a) * (1 + 0.25 * Math.sin(3 * a)), lng + r * 1.6 * Math.cos(a)]); } return pts; };
const zones = [
  [0, 52.3676, 4.9041, 0.0045], [1, 52.3735, 4.915, 0.004], [2, 52.362, 4.892, 0.0035], [3, 52.371, 4.888, 0.003],
];
const hexes = []; const seen = new Set();
for (const [ri, lat, lng, r] of zones) for (const h of polygonToCells([blob(lat, lng, r)], 10)) {
  if (seen.has(h)) continue; seen.add(h);
  hexes.push({ h3: h, owner: riders[ri].id, color: riders[ri].color, boundary: cellToBoundary(h).map(([a, b]) => [+a.toFixed(6), +b.toFixed(6)]) });
}
fs.writeFileSync(path.join(here, "fixtures.json"), JSON.stringify({ ME, riders, hexes }));
console.log(hexes.length, "hexes", riders.map(r => hexes.filter(h => h.owner === r.id).length));
