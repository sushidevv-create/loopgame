# LOOP — territory game for walking (and, later, cycling)

Every hexagon you walk through becomes yours for the day, and closing a loop takes
everything inside it too.
For now only **On foot** (walking and running) is open: `SPORTS` in `mobile/src/lib/sport.tsx`. **Bike**
is a separate game the server and data still support; add `'bike'` back to `SPORTS` to reopen it. Each game has its own
map, leaderboards and season points. Ride through or loop around a rival's
ground to take it. The map resets at midnight UTC; the daily top 10 earn points toward a monthly
season. Follow other riders to see their rides on Home and race them on the Following board.
Profiles are private by default (you approve each follower) or public. Everyone has a "follow me"
link. Points only — no money. (Clubs were replaced by followers in Dec 2026: club tables are kept but
unused, and old club invite links follow the club's creator.)

Runs in the phone's browser (no app store). Rides are recorded live with the phone's GPS.
File import (Strava / Garmin .gpx, .tcx, .fit, .zip) still works on the server but its button is hidden
for now; Strava Connect is planned instead (see ROADMAP.md).

```
mobile/                 Expo app (React Native + web). Deployed to Vercel as the website.
supabase/migrations/    Database: tables, permissions, leaderboards, followers, daily points job
supabase/functions/     `ride` server function: live walks and feedback (file import is switched off)
supabase/tests/         Capture engine, file formats and database permission tests
tools/browser-check/    Headless-Chrome screen checks against a fake backend
.github/workflows/      CI on every PR; one-click server-function deploy
LOOP_LOG.md, ROADMAP.md, LOOP_PLAYBOOK.md   Working files of the scheduled build loop
```

## Demo mode (no sign-in, no server)

Set `EXPO_PUBLIC_DEMO=1` when building and the whole game runs on the phone: no sign-in, computer
rivals that ride loops near you (and steal your ground), local leaderboards and computer riders to follow.
The browser test drives a pretend ride at 8× speed through `/ride?sim=1` (demo builds only; there is no button). It uses the same capture engine as the
server (`supabase/functions/_shared/capture.ts`). Progress is saved in that browser only.

**Turn it off before real riders join:** remove `EXPO_PUBLIC_DEMO` in Vercel → Settings →
Environment Variables and redeploy. In demo mode nothing is checked by a server, so anyone can fake territory.

Check it: `cd mobile && CI=1 EXPO_PUBLIC_DEMO=1 npm run build:web && cd .. && node tools/browser-check/server.mjs mobile/dist & python3 tools/browser-check/demo.py`

## Launch setup (about 45 minutes, once)

Everything here happens in your own accounts. Keep passwords and tokens out of chats and out of the repo.

### 1. Supabase (database + sign-in)

1. Create a project at supabase.com with the default settings.
2. **SQL Editor** → paste all of `supabase/migrations/20261212000000_init.sql` → **Run**. It should finish with no errors.
3. **Email sender** (required: Supabase's built-in sender only sends 2 emails an hour, and only to your own team):
   - In your Google account turn on 2-Step Verification, then create an **App password** called LOOP.
   - Supabase → **Authentication → Emails → SMTP Settings** → enable custom SMTP:
     host `smtp.gmail.com`, port `587`, username = your Gmail address, password = the app password,
     sender email = your Gmail address, sender name `LOOP`. Save.
   - **Authentication → Rate Limits** → emails per hour: `100`.
4. **Sign-in code in the email**: **Authentication → Emails → Templates**. In both **Confirm signup** and
   **Magic link**, make the body include the code, e.g.
   `<h2>Your LOOP code</h2><p style="font-size:28px"><b>{{ .Token }}</b></p><p>Expires in 1 hour.</p>`
   The app signs in with this 6-digit code.
5. **Project Settings → API keys**: copy the **Project URL** and the **publishable key** (`sb_publishable_…`). These two are safe to use in the website.

### 2. Server function (one click from GitHub)

1. Supabase → your avatar → **Account → Access Tokens** → generate a token named `github-deploy`.
2. GitHub → this repo → **Settings → Secrets and variables → Actions** → add:
   - `SUPABASE_ACCESS_TOKEN` = that token
   - `SUPABASE_PROJECT_REF` = the id in your project URL (`https://<this part>.supabase.co`)
3. GitHub → **Actions → Deploy server function → Run workflow**. It goes green in about a minute.
   From then on it redeploys automatically whenever function code is merged to `main`.

### 3. Website (Vercel)

1. vercel.com → **Add New → Project** → import `loop`.
2. **Root Directory: `mobile`** (the rest is read from `mobile/vercel.json`).
3. **Environment Variables**: `EXPO_PUBLIC_SUPABASE_URL` and `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` from step 1.5.
4. **Deploy.** Every merge to `main` redeploys the site automatically.
5. Back in Supabase → **Authentication → URL Configuration** → Site URL = your Vercel address.

### 4. Player feedback

Feedback from the app is stored only in the `feedback` table: read it in Supabase → **Table editor → feedback**.
It is never posted to GitHub (the repo is public). If an old `GITHUB_TOKEN` secret is still set in
Supabase → Edge Functions → Secrets, delete it: nothing uses it any more.

### 5. Check it on your phone

Open the Vercel address → **Get started** → sign in with the emailed code → pick a name → allow location →
**You → Share profile** and send the link to your riding chat (whoever opens it follows you). Ride a loop (≥400 m, back
to your start) and the inside fills with your colour.

## Safety and App Store basics

- **Age:** onboarding asks for the year you were born; under 13 can't continue (checked again by `set_birth_year` on the server).
- **Block and report:** the “…” on any profile. Blocking ends follows both ways and hides each player from the other (profile, search, feed, open leaderboards). Reports go to the `reports` table; read them in the Supabase dashboard (Table editor → reports).
- **Delete account:** You → Stats → Delete account. `delete_my_account()` removes the sign-in and everything that hangs off it.
- **Privacy policy:** `/privacy` (works signed out). Use `https://loopgame-public.vercel.app/privacy` in App Store Connect.
- **Sign in with Apple:** iPhone app only (`lib/appleSignIn.tsx`). Needs the Apple provider switched on in Supabase with the bundle ID `com.loopgame.app` as a client ID.
- **Colour:** picked on the Start screen and remembered; all your hexes use your current colour.
- **Profile photo:** tap your picture on the You tab. The app crops it, shrinks it to 512 px and re-saves it as JPEG (which drops any location inside the photo), then uploads it to the public `avatars` storage bucket under your user id. `components/Avatar.tsx` shows photos everywhere, falling back to your first letter.
- **Hide the start and end of walks:** You → Stats, 0–5 km (200 m by default, `profiles.hide_m`, private). When a walk ends, the `ride` function trims the shared walk shape by that much and marks your hexes near the start and end `hidden`, so other players don't see them (they still count for you and can be taken by walking there).
- **Appearance:** You → Stats → Automatic / Light / Dark (`lib/theme.ts`, `lib/appearance.ts`). Colours are fixed when the app starts: the website reloads to switch, the iPhone app switches the next time it's opened.

## Game rules

| Rule | Value | Code |
|---|---|---|
| Hexagon | Bike ~130 m across (H3 res 10); On foot ~50 m (res 11) | `RULES` in `supabase/functions/_shared/capture.ts` |
| Path | every hexagon on believable steps is yours; a rival's only if they took it before you passed | `cellsForPath()`, `pathTakes()` |
| Close a loop (bonus) | back within 35 m of an earlier point after ≥400 m: everything inside is yours too | `closeDistM`, `minLoopLenM` |
| Loop size | 0.01–3 km² | `minAreaKm2`, `maxAreaKm2` |
| Two games | `bike` and `foot` never share territory or boards | `sport` column; `Sport` in `capture.ts` |
| Anti-cheat | GPS worse than 30 m ignored; faster than 60 km/h (bike) or 20 km/h (foot) cuts the trail; mock GPS rejected (native) | `maxAccuracyM`, `MAX_SPEED_MPS` |
| Round | 00:00–24:00 UTC | `today_utc()` |
| Points | top 10: 100, 80, 65, 50, 40, 30, 25, 20, 15, 10 | `close_round()`, Following season, `POINTS` in the app |
| Imports | today's round only, each file once; the file's own activity type picks the map | `importRide()` in `supabase/functions/ride/index.ts`, `sportFromLabel()` |

## Development

```bash
cd mobile && npm install && cp .env.example .env   # fill in the two Supabase values
npm run web                                        # website on http://localhost:8081
npx tsc --noEmit && npx expo lint                  # checks
cd ../supabase/tests && npm install && npm test    # engine, file formats, database permissions
```

## Known limits

- Browser recording works only with the page open and the screen on. If the browser refuses to keep the
  screen awake, the ride screen says so; riders can set Auto-Lock to Never.
- One global round in UTC.
- No Strava / Garmin import in the app for now (button hidden). Strava Connect is planned: check Strava's
  current API terms and athlete limits before building it.
