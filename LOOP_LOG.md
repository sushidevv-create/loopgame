# Loop log

Newest entry last. Each run appends: date, task, why, what changed, checks run, duration, diff size, Next.

## 2026-12-13 — initial launch build (by hand, with the owner)
- Task: first production version for one cycling club, as a website.
- What changed: Expo app (web + native) with onboarding, clubs and invite links, live map, ride recording,
  Strava/Garmin file import (.gpx, .tcx, .fit, .zip, .gz), rider feedback → GitHub issues; Supabase schema with
  explicit grants; `ride` server function; CI and function deploy workflows.
- Checks: tsc, expo lint, web build, 26 engine/format/database tests, deno check, headless-Chrome run of
  welcome, invite, onboarding, map, leaderboard, profile, feedback and ride screens.
- Not yet verified against a live Supabase project — expect first-deploy fixes.
- Next: watch the first riders' feedback issues; then ROADMAP “Launch watch”.
