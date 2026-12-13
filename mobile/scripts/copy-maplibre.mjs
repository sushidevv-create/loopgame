// Copies MapLibre's browser files into public/vendor/maplibre so the website serves them.
// Runs automatically after `npm install` and before `npm run build:web`.
import { copyFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = join(root, "node_modules", "maplibre-gl", "dist");
const out = join(root, "public", "vendor", "maplibre");
if (!existsSync(src)) {
  console.warn("maplibre-gl not installed yet; skipping copy");
  process.exit(0);
}
mkdirSync(out, { recursive: true });
for (const f of ["maplibre-gl.mjs", "maplibre-gl-worker.mjs", "maplibre-gl.css"]) copyFileSync(join(src, f), join(out, f));
console.log("MapLibre copied to public/vendor/maplibre");
