# Roadmap

Ordered by priority within each area. The build loop takes one item per run, marks it `[x]` with the date,
and may add items (keep each small enough for one run). Items marked **(review)** touch protected areas and
go through a `needs-review` PR.

## Launch watch (first week)
- [ ] **(owner)** The live site runs in demo mode (`EXPO_PUBLIC_DEMO=1` in Vercel). Before real riders join: set up email sign-in, remove that variable, redeploy. Never add features that only make sense in demo mode without keeping the real mode working.
- [ ] Watch rider-feedback issues and fix anything that blocks signing in or recording.
- [ ] Add a visible app version in Profile so feedback can be matched to a release.

## Strava Connect (planned, owner decides when)
File import is hidden for now (the server code stays; restoring the button is one commit). Plan:
- [ ] **(owner)** Read Strava's current API agreement and brand rules; create a Strava API app (name, icon, callback domain); note the athlete limit and what review is needed to go past it.
- [ ] **(review)** "Connect Strava" in Profile: OAuth sign-in to Strava, store the rider's refresh token server-side only (never readable by clients), "Disconnect" removes it.
- [ ] **(review)** Webhook: Strava tells the `ride` function about new activities; it fetches the GPS stream and runs the same capture engine (path + loop bonus), today's round only, each activity once.
- [ ] **(review)** Privacy page + onboarding copy: what LOOP reads from Strava (GPS track, sport, time) and keeps.
- [ ] Test with a fake Strava server in `supabase/tests`; neutral Amsterdam coordinates only.

## Security & anti-cheat
- [ ] **(review)** Cap unpacked size of imported .zip/.gz files (bomb protection) and neutralise @mentions in feedback issues — PR #1, waiting for the owner.
- [ ] **(review)** Rate-limit `points` uploads per rider (e.g. max one call every 3 s) in the `ride` function.
- [ ] **(review)** Reject imported files whose points are all evenly spaced in time and distance (machine-made tracks).
- [ ] **(review)** Flag rides with long straight segments at constant speed for owner review.
- [ ] Add a privacy page: what is stored (territory, rides, email), who sees what, how to delete an account.
- [ ] **(review)** Account deletion from Profile (deletes profile, rides, points, memberships).

## Reliability
- [ ] Keep unsent GPS points in local storage so a reload mid-ride doesn't lose them.
- [ ] Error boundary with a friendly “Something went wrong — report it” screen that pre-fills feedback.
- [ ] Show a “map last updated” time when realtime disconnects; retry quietly.
- [ ] Browser-check scenario for GPX/TCX/FIT import with the fake backend.

## Usability & onboarding
- [ ] After a ride: share button on the activity summary.
- [x] Followers replace clubs: public/private profiles, follow requests, follow links, Following board.
- [ ] Map: avatars of riders you follow pinned to the middle of their territory (not live positions), and tiles at the bottom.
- [ ] Badges (hexagon achievements) on profiles.
- [ ] Explain “why didn't my loop count?” (too small, too big, GPS) in the ride toast.

## UI polish
- [ ] Map legend for colours; nicer user-position marker.
- [ ] Landscape/tablet layout check for all screens.
- [ ] App icon and social preview image for shared invite links.

## Later (needs the owner)
- [ ] Background tracking via a native app build (Apple developer account).
- [ ] Strava sync for up to 10 riders (owner's Strava API app; check Strava's current API policy first).
- [ ] Garmin Connect sync (needs a company and Garmin developer approval).
