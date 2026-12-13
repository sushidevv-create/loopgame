# Working on LOOP

Read README.md (product, rules, layout) and mobile/AGENTS.md (Expo: check versioned docs, never trust memory).
The scheduled build loop's rules come from its prompt; LOOP_PLAYBOOK.md holds its accumulated lessons.

## Checks (all must pass before merging)

```bash
cd mobile && npm ci && npx tsc --noEmit && npx expo lint
CI=1 EXPO_PUBLIC_SUPABASE_URL=https://test-project.supabase.co EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_testkey123 npm run build:web
cd ../supabase/tests && npm ci && npm test            # engine + file formats + database permissions
cd ../functions/ride && deno check --config deno.json index.ts
# Changed screens: see tools/browser-check/run.py (headless Chrome, fake backend, 390×844 screenshots)
# Demo mode (EXPO_PUBLIC_DEMO=1): build with it and run tools/browser-check/demo.py
```

## Conventions

- Platform-specific code uses `.web.ts(x)` files (GameMap, location, dialog, files, useScreenAwake). Keep the native and web versions' exports identical.
- Never use React Native `Alert` directly: use `lib/dialog` (Alert does nothing on the web).
- Map writes only through the `ride` function; the client only reads. (Demo mode is the exception: it
  runs the same engine on the phone, in `mobile/src/lib/demo/`, and never talks to the server.)
- Every function in `mobile/src/lib/api.ts` has a demo-mode twin in `lib/demo/backend.ts`; keep them in step.
- New tables/functions need explicit `grant`s in the migration (Supabase no longer exposes them automatically) and a case in `supabase/tests/sql.test.mjs`.
- Test data uses neutral coordinates (Amsterdam). Never a real rider's or the owner's location.
- Copy: short, plain English, curly apostrophes (’) in JSX text.
- Touch targets ≥ 44 px, text contrast ≥ 4.5:1, icon buttons have `accessibilityLabel`.

## Database changes

The migration is a single file run by hand in the Supabase SQL editor. For changes after launch, add a new
file `supabase/migrations/<timestamp>_<name>.sql` that is safe to run once on the live database, and say in the
PR exactly what the owner must run.
