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

## 2026-12-13 09:25 UTC — build
- Type: build
- Focus: security
- Task: audit the `ride` function's input handling and fix the top finding.
- Why: first build run after launch; rotation starts at security. CI, function deploy and live site all green; no rider issues yet.
- Findings: (1) imported .gz had no unpacked-size limit and .zip only a per-entry one → zip/gzip bombs could exhaust the
  function's memory; (2) feedback context values went into GitHub issues as plain markdown → @mention spam via the repo token.
  Grants/RLS in the init migration re-read: no gaps found. `npm audit` (mobile, prod): 6 moderate in build tooling
  (css-what via react-native-svg, minimatch via expo fingerprint); fixes need breaking downgrades — no action.
- What changed: PR #1 (needs-review, touches supabase/functions): 32 MB total unpacked cap for .gz/.zip, inline-code
  context values in feedback issues, bomb tests. Created labels needs-review, rider-feedback, idea, loop-proposal.
- Checks: supabase/tests 27/27, deno check, mobile tsc + lint. Web build/browser check not needed (no app changes).
- Duration: ~10 min. Diff: +39/−4 in PR; docs on main.
- Next: owner reviews PR #1. Next build focus: UI design (screenshot main screens, fix the weakest spot).
