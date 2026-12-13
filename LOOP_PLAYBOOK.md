# Loop playbook

Lessons the build loop has learned about this codebase. The loop adds to this file when something cost it
time or a check caught a mistake, and trims entries that stop being true. It never overrides the safety
and merge rules in the loop's prompt.

## Known pitfalls
- Supabase projects created after May 2026 don't expose tables or functions automatically: every new table
  or RPC needs an explicit `grant` (see the end of the migration) and a permission test in `sql.test.mjs`.
- React Native `Alert` is a no-op on the web; use `lib/dialog`.
- MapLibre v6 can't go through Metro (it uses `import.meta`); it is loaded at runtime from `/vendor/maplibre`
  (copied by `mobile/scripts/copy-maplibre.mjs`). Don't import `maplibre-gl` except as `import type`.
- MapLibre zoom levels use 512 px tiles: street level is ~14.5, not 15.5.
- In headless Chrome the map renders with software GL and takes ~10 s; wait before judging a blank map.
- Headless Chrome refuses the screen wake lock, so the ride screen's “screen may turn off” warning is expected there.
- On the web, leave the ride screen with `router.replace('/')`, not `router.back()`: back leaves the address on
  `/ride`, and a reload would start a new ride.
- `expo-location`'s web version doesn't request high accuracy; the app uses `lib/location.web.ts` instead.
- React Compiler lint: don't call setState synchronously inside effects or write refs during render.

## Useful commands
- Deno isn't preinstalled in the loop's container: `npm i -g deno` before `deno check`.
- Fake backend screen check: see the header of `tools/browser-check/run.py`.
