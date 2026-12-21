"""Drive the built LOOP website in headless Chrome against a fake Supabase backend.

Usage (from the repo root):
  cd mobile && CI=1 EXPO_PUBLIC_SUPABASE_URL=https://test-project.supabase.co \
     EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_testkey123 npm run build:web && cd ..
  node tools/browser-check/fixtures.mjs            # once: fake map data (neutral test city)
  node tools/browser-check/server.mjs mobile/dist & # serves the site on :8765
  python3 tools/browser-check/run.py [welcome invite onboarding map newrider ride]

Screenshots go to tools/browser-check/shots/. Console errors are printed at the end
(WebSocket errors are expected: the fake backend has no realtime).
"""
import base64, json, re, time, os, sys, shutil
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright

BASE = "http://localhost:8765"
SUPA = "https://test-project.supabase.co"
HERE = os.path.dirname(os.path.abspath(__file__))
SHOTS = os.path.join(HERE, "shots")
FX = json.load(open(os.path.join(HERE, "fixtures.json")))
ME = FX["ME"]
RIDERS = {r["id"]: r for r in FX["riders"]}
os.makedirs(SHOTS, exist_ok=True)
CHROME = os.environ.get("CHROME") or shutil.which("google-chrome") or shutil.which("chromium")
CENTER = {"latitude": 52.3676, "longitude": 4.9041}
# APPEARANCE=dark (or light) runs the checks in that theme; its screenshots get a -dark / -light suffix.
APPEARANCE = os.environ.get("APPEARANCE")


def jwt(sub):
    b = lambda d: base64.urlsafe_b64encode(json.dumps(d).encode()).decode().rstrip("=")
    return f'{b({"alg":"HS256","typ":"JWT"})}.{b({"sub":sub,"role":"authenticated","aud":"authenticated","exp":int(time.time())+3600,"email":"rider@example.com"})}.sig'


USER = {"id": ME, "aud": "authenticated", "role": "authenticated", "email": "rider@example.com",
        "app_metadata": {"provider": "email"}, "user_metadata": {}, "created_at": "2026-12-01T10:00:00Z"}
SESSION = {"access_token": jwt(ME), "refresh_token": "refresh-test", "expires_in": 3600,
           "expires_at": int(time.time()) + 3600, "token_type": "bearer", "user": USER}

CORS = {"Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "*",
        "Access-Control-Allow-Methods": "GET,POST,PATCH,DELETE,OPTIONS", "Access-Control-Expose-Headers": "*"}

STYLE = {"version": 8, "name": "Dark test", "sources": {}, "layers": [
    {"id": "bg", "type": "background", "paint": {"background-color": "#12151b"}}]}

errors = []


class Backend:
    def __init__(self, onboarded=True, my_hexes=60):
        self.birth_year = None
        self.safety = []
        self.profile = {"id": ME, "username": "you_rider" if onboarded else "rider_111111",
                        "color": "#C6F432", "onboarded": onboarded}
        self.my_hexes = my_hexes
        self.follows = []  # riders you followed in this run
        self.points_calls = 0
        self.calls = []

    def today_rows(self):
        counts = {}
        for h in FX["hexes"]:
            counts[h["owner"]] = counts.get(h["owner"], 0) + 1
        counts[ME] = self.my_hexes
        rows = sorted(counts.items(), key=lambda kv: -kv[1])
        pts = [100, 80, 65, 50, 40, 30, 25, 20, 15, 10]
        return [{"rank": i + 1, "user_id": uid, "username": RIDERS[uid]["username"], "color": RIDERS[uid]["color"],
                 "hexes": n, "points": pts[i] if i < 10 else 0, "riders": len(rows)} for i, (uid, n) in enumerate(rows)]

    def rpc(self, name, body):
        if name == "get_hexes":
            return [h for h in FX["hexes"] if self.my_hexes or h["owner"] != ME]
        if name == "get_my_today":
            rank = next((r["rank"] for r in self.today_rows() if r["user_id"] == ME), None)
            return [{"rank": rank if self.my_hexes else None, "hexes": self.my_hexes, "riders": 4}]
        if name == "get_today_leaderboard":
            return self.today_rows()
        if name in ("get_following_today",):
            return [{k: r[k] for k in ("rank", "user_id", "username", "color", "hexes", "riders")} for r in self.today_rows()]
        if name in ("get_season_leaderboard", "get_following_season"):
            data = [(ME, 1240, 14), ("22222222-2222-4222-8222-222222222222", 1185, 13),
                    ("33333333-3333-4333-8333-333333333333", 990, 12), ("44444444-4444-4444-8444-444444444444", 640, 9)]
            return [{"rank": i + 1, "user_id": u, "username": RIDERS[u]["username"], "color": RIDERS[u]["color"],
                     "points": p, "days_in_top10": d} for i, (u, p, d) in enumerate(data)]
        if name == "get_my_stats":
            return [{"season_points": 1240, "season_rank": 1, "season_distance_m": 642000, "season_hexes": 3918}]
        if name in ("get_feed", "get_activity"):
            lat, lng = CENTER["latitude"], CENTER["longitude"]
            loop = [[round(lat + 0.004 * __import__("math").sin(i / 12 * 6.283), 5), round(lng + 0.007 * (1 - __import__("math").cos(i / 12 * 6.283)), 5)] for i in range(13)]
            mate = "22222222-2222-4222-8222-222222222222"
            items = [
                {"id": "ride-123", "user_id": ME, "username": RIDERS[ME]["username"], "color": RIDERS[ME]["color"], "sport": "foot",
                 "started_at": "2026-12-14T07:10:00Z", "ended_at": "2026-12-14T07:52:00Z", "distance_m": 12400, "hexes_captured": 61,
                 "loops_closed": 2, "status": "finished", "source": "live", "preview": loop, "stolen": [{"username": RIDERS[mate]["username"], "count": 7}]},
                {"id": "ride-456", "user_id": mate, "username": RIDERS[mate]["username"], "color": RIDERS[mate]["color"], "sport": "foot",
                 "started_at": "2026-12-14T06:30:00Z", "ended_at": "2026-12-14T07:05:00Z", "distance_m": 5100, "hexes_captured": 140,
                 "loops_closed": 1, "status": "finished", "source": "live", "preview": loop[:9], "stolen": []},
            ]
            if name == "get_activity":
                return [next((i for i in items if i["id"] == body.get("p_ride")), dict(items[0], id=body.get("p_ride")))]
            return items
        mate = "22222222-2222-4222-8222-222222222222"
        if name == "get_rider":
            uid = body.get("p_user")
            if uid == ME:
                return [{"id": ME, "username": self.profile["username"], "color": "#C6F432", "is_private": True, "followers": 3, "following": 2,
                         "activities": 1, "my_status": "self", "their_status": "self", "can_see": True}]
            r = RIDERS.get(uid, RIDERS[mate])
            return [{"id": uid, "username": r["username"], "color": r["color"], "is_private": True, "followers": 12, "following": 8,
                     "activities": 1, "my_status": "accepted", "their_status": "accepted", "can_see": True}]
        if name == "get_rider_activities":
            return [i for i in self.rpc("get_feed", {}) if i["user_id"] == body.get("p_user")]
        if name == "get_follow_requests":
            return [{"id": "44444444-4444-4444-8444-444444444444", "username": RIDERS["44444444-4444-4444-8444-444444444444"]["username"],
                     "color": RIDERS["44444444-4444-4444-8444-444444444444"]["color"], "created_at": "2026-12-14T07:00:00Z"}]
        if name == "search_riders":
            q = (body.get("p_search") or "").lower()
            return [{"id": u, "username": r["username"], "color": r["color"], "is_private": False, "my_status": "none"}
                    for u, r in RIDERS.items() if u != ME and q in r["username"].lower()]
        if name == "follow_user":
            self.follows.append(body.get("p_user"))
            return "accepted"
        if name == "follow_preview":
            return [{"username": RIDERS[mate]["username"], "color": RIDERS[mate]["color"], "followers": 12}]
        if name == "follow_by_code":
            self.follows.append(mate)
            return [{"id": mate, "username": RIDERS[mate]["username"]}]
        if name == "get_my_follow_code":
            return "k7m2qx9p"
        if name == "set_birth_year":
            self.birth_year = body.get("p_year")
            return None
        if name in ("block_user", "report_user"):
            self.safety.append((name, body))
            return None
        return []

    def handle(self, route):
        req = route.request
        u = urlparse(req.url)
        if req.method == "OPTIONS":
            return route.fulfill(status=204, headers=CORS)
        if u.netloc == "tiles.openfreemap.org":
            return route.fulfill(status=200, headers={**CORS, "Content-Type": "application/json"}, body=json.dumps(STYLE))
        p = u.path
        body = {}
        try:
            body = json.loads(req.post_data or "{}")
        except Exception:
            pass
        self.calls.append((req.method, p))
        out, status = None, 200
        if p.startswith("/auth/v1/"):
            if p.endswith("/user"):
                out = USER
            elif p.endswith("/token") or p.endswith("/verify"):
                out = SESSION
            else:
                out = {}
        elif p.startswith("/rest/v1/rpc/"):
            out = self.rpc(p.rsplit("/", 1)[1], body)
        elif p.startswith("/rest/v1/profiles"):
            if req.method == "PATCH":
                self.profile.update(body)
                return route.fulfill(status=204, headers=CORS)
            accept = req.headers.get("accept", "")
            out = self.profile if "vnd.pgrst.object" in accept else [self.profile]
        elif p.startswith("/rest/v1/rides"):
            out = [{"id": "r1", "started_at": "2026-12-13T09:00:00Z", "ended_at": "2026-12-13T09:52:10Z", "distance_m": 18400,
                    "hexes_captured": 86, "loops_closed": 2, "source": "live", "status": "finished", "sport": "foot"},
                   {"id": "r2", "started_at": "2026-12-10T17:00:00Z", "ended_at": "2026-12-10T18:24:00Z", "distance_m": 32100,
                    "hexes_captured": 140, "loops_closed": 4, "source": "import", "status": "finished", "sport": "foot"}]
        elif p == "/functions/v1/ride":
            a = body.get("action")
            self.calls.append(("ACTION", a))
            if a == "start":
                out = {"rideId": "ride-123"}
            elif a == "points":
                self.points_calls += 1
                pts = body.get("points") or []
                start = pts[0] if pts else {"lat": CENTER["latitude"], "lng": CENTER["longitude"]}
                ev = []
                if self.points_calls == 2:
                    ev = [{"type": "captured", "hexes": 42, "stolen": [{"username": "marco_r", "count": 9}]}]
                out = {"accepted": len(pts), "distanceM": 1840, "hexesCaptured": 42 if self.points_calls >= 2 else 0,
                       "loopsClosed": 1 if self.points_calls >= 2 else 0,
                       "trailStart": {"lat": CENTER["latitude"] - 0.0012, "lng": CENTER["longitude"] - 0.002},
                       "openDistanceM": 650, "events": ev, "warning": None}
            elif a == "feedback":
                self.calls.append(("FEEDBACK", body.get("message", "") + " | " + json.dumps(body.get("context"))))
                out = {"ok": True, "filed": True}
            elif a == "finish":
                self.calls.append(("FINISH", ""))
                out = {"distance_m": 1840, "hexes_captured": 42, "loops_closed": 1}
        else:
            out = {}
        route.fulfill(status=status, headers={**CORS, "Content-Type": "application/json"}, body=json.dumps(out))


def new_page(browser, backend, signed_in=True, first_capture_done=True, location_ok=True):
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, has_touch=True,
                              geolocation=CENTER, permissions=["geolocation"])
    init = ""
    if signed_in:
        init += f"localStorage.setItem('sb-test-project-auth-token', {json.dumps(json.dumps(SESSION))});"
    if first_capture_done:
        init += "localStorage.setItem('loop.firstCaptureDone','1');"
    if location_ok:
        init += "localStorage.setItem('loop.locationOk','1');"
    if APPEARANCE:
        init += f"localStorage.setItem('loop.appearance',{json.dumps(APPEARANCE)});"
    ctx.add_init_script(init)
    ctx.route(f"{SUPA}/**", backend.handle)
    ctx.route("https://tiles.openfreemap.org/**", backend.handle)
    page = ctx.new_page()
    name = [None]

    def on_console(m):
        if m.type == "error":
            errors.append(f"[{name[0]}] console: {m.text[:300]}")
    page.on("console", on_console)
    page.on("pageerror", lambda e: errors.append(f"[{name[0]}] pageerror: {str(e)[:300]}"))
    page.on("dialog", lambda d: (print(f"  [{name[0]}] dialog: {d.message[:160]}"), d.accept()))
    return ctx, page, name


def shot(page, name, wait_text=None, settle=1.5):
    if wait_text:
        page.get_by_text(wait_text, exact=False).first.wait_for(timeout=20000)
    time.sleep(settle)
    try:
        page.screenshot(path=os.path.join(SHOTS, f"{name}{'-' + APPEARANCE if APPEARANCE else ''}.png"), animations="disabled", timeout=90000)
        print("shot", name)
    except Exception as e:
        print("shot skipped (slow renderer):", name, str(e)[:80])


def main():
    only = sys.argv[1:] or None
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=CHROME, headless=True,
                                    args=["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"])

        def want(k):
            return only is None or k in only

        if want("welcome"):
            b = Backend()
            ctx, page, name = new_page(browser, b, signed_in=False)
            name[0] = "welcome"
            page.goto(BASE + "/")
            shot(page, "01-welcome", "Continue with Google", settle=2.5)
            page.get_by_text("Use email instead").click()
            shot(page, "02-login", "Send code")
            ctx.close()

        if want("google"):
            # Google sign-in: the button leaves for Supabase/Google; coming back with ?code= signs the rider in.
            b = Backend(onboarded=False, my_hexes=0)
            ctx, page, name = new_page(browser, b, signed_in=False)
            name[0] = "google"
            page.goto(BASE + "/")
            page.get_by_role("button", name="Continue with Google").click()
            page.wait_for_url(re.compile(r"/auth/v1/authorize\?provider=google"), timeout=15000)
            print("  went to:", page.url.split("?")[0], "| redirect_to ok:", "redirect_to=http%3A%2F%2Flocalhost%3A8765%2F" in page.url)
            page.goto(BASE + "/?code=test-code-123")
            page.get_by_label("Your name").wait_for(timeout=20000)
            print("  code exchanged:", ("POST", "/auth/v1/token") in b.calls, "| url now:", page.url)
            shot(page, "02b-google-signed-in", settle=1)
            page.goto(BASE + "/?error=access_denied&error_description=The+user+cancelled")
            ctx.close()
            ctx, page, name = new_page(browser, Backend(), signed_in=False)
            name[0] = "google-cancel"
            page.goto(BASE + "/?error=access_denied&error_description=You+cancelled+sign-in")
            page.get_by_text("Continue with Google").wait_for(timeout=20000)
            time.sleep(1)
            print("  cancel url cleaned:", page.url)
            ctx.close()

        if want("invite"):
            b = Backend()
            ctx, page, name = new_page(browser, b, signed_in=False)
            name[0] = "invite"
            page.goto(BASE + "/join/k7m2qx9p")
            shot(page, "03-invite-welcome", "Invited by", settle=2)
            print("  url after invite:", page.url)
            ctx.close()

        if want("onboarding"):
            b = Backend(onboarded=False, my_hexes=0)
            ctx, page, name = new_page(browser, b, first_capture_done=False, location_ok=False)
            name[0] = "onboarding"
            page.add_init_script("localStorage.setItem('loop.pendingInvite','k7m2qx9p')")
            page.goto(BASE + "/")
            shot(page, "04-onb-name", "invited you")
            page.get_by_label("Your name").fill("anna_rides")
            page.get_by_label("Year you were born").fill("2016")
            page.get_by_text("Continue").click()
            page.get_by_text("LOOP is for people 13 and older.").nth(1).wait_for(timeout=5000)
            print("  under 13 refused:", b.birth_year is None)
            page.get_by_label("Year you were born").fill("1996")
            page.get_by_text("Continue").click()
            shot(page, "05-onb-capture", "you pass is yours")
            page.get_by_text("Next").click()
            shot(page, "06-onb-steal", "Take ground")
            page.get_by_text("Next").click()
            shot(page, "07-onb-score", "Hold it till midnight")
            page.get_by_text("Next").click()
            shot(page, "08-onb-setup", "Before you start")
            page.get_by_text("Next").click()
            shot(page, "09-onb-location", "Allow location")
            page.get_by_role("button", name="Allow location").click()
            # The invite link followed its owner and opened their profile.
            shot(page, "10-after-onboarding", "Follows you", settle=3)
            page.get_by_role("button", name="Back").click()  # (reloading would re-add the test's invite)
            page.get_by_role("tab", name="Home", exact=True).wait_for(timeout=20000)
            # Tab bar is for navigation only: four tabs, and Record is a separate button.
            for t in ("Home", "Map", "Ranks", "You"):
                assert page.get_by_role("tab", name=t, exact=True).count() == 1, t
            assert page.get_by_role("tab", name="Record").count() == 0
            assert page.get_by_role("button", name="Record", exact=True).count() >= 1
            print("  profile after onboarding:", b.profile, "followed from link:", b.follows, "birth year:", b.birth_year)
            assert b.follows, "the invite link follows its owner"
            print("  url after onboarding:", page.url)
            ctx.close()

        if want("map"):
            b = Backend(my_hexes=60)
            ctx, page, name = new_page(browser, b)
            name[0] = "map"
            page.goto(BASE + "/")
            shot(page, "10b-home-feed", "Took 7 hexes from", settle=3)
            page.get_by_text("hexes held").first.wait_for(timeout=10000)
            page.goto(BASE + "/activity/ride-456")
            shot(page, "10c-activity-followed", "The start and end are hidden", settle=6)
            page.goto(BASE + "/rider/22222222-2222-4222-8222-222222222222")
            shot(page, "10d-rider-profile", "Follows you", settle=2)
            page.goto(BASE + "/search")
            page.get_by_label("Search people").fill("lea")
            page.get_by_role("button", name=re.compile(r"^Follow ")).first.click()
            shot(page, "10e-search", "Following", settle=1)
            page.goto(BASE + "/map")
            shot(page, "11-map", "You hold", settle=5)
            page.goto(BASE + "/leaderboard")
            shot(page, "12-leaderboard-following", "You and who you follow", settle=2)
            page.get_by_text("Season").click()
            shot(page, "13-leaderboard-season", "days in the top 10", settle=1.5)
            page.goto(BASE + "/follows?tab=requests")
            shot(page, "13b-follow-requests", "Wants to follow you", settle=2)
            page.goto(BASE + "/profile")
            shot(page, "14-profile", "1 follow request", settle=2)
            page.mouse.wheel(0, 600)
            shot(page, "15-profile-scrolled", None, settle=1)
            ctx.close()

        if want("newrider"):
            b = Backend(my_hexes=0)
            ctx, page, name = new_page(browser, b, first_capture_done=False)
            name[0] = "newrider"
            page.goto(BASE + "/map")
            shot(page, "16-map-first-goal", "Take your first hexagons", settle=4)
            ctx.close()

        if want("ride"):
            b = Backend(my_hexes=0)
            ctx, page, name = new_page(browser, b, first_capture_done=False)
            name[0] = "ride"
            page.goto(BASE + "/map")
            # Record sits beside the tab bar (not in it); it opens the Record screen, then Start.
            page.get_by_role("button", name="Record", exact=True).last.wait_for(timeout=20000)
            time.sleep(2)
            page.get_by_role("button", name="Record", exact=True).last.click()
            page.get_by_role("button", name="Start Walk").click()
            page.get_by_text("Recording", exact=True).wait_for(timeout=20000)
            # ride a small loop: ~15 m steps every 1.2 s
            import math
            lat0, lng0 = CENTER["latitude"] - 0.0012, CENTER["longitude"] - 0.002
            # ~4.5 m per second ≈ 16 km/h, a fast run (walking is the only game for now; 20 km/h is the cap)
            seen_first = False
            for i in range(40):
                if not seen_first and page.get_by_text("You took your first").count():
                    seen_first = True
                    page.screenshot(path=os.path.join(SHOTS, "18-ride-first-hexes.png"))
                a = i / 48 * 2 * math.pi
                ctx.set_geolocation({"latitude": lat0 + 0.0011 * math.sin(a), "longitude": lng0 + 0.0018 * (1 - math.cos(a)), "accuracy": 8})
                time.sleep(2.0)
            shot(page, "17-ride", "from your start", settle=1)
            assert seen_first, "the first-hexes notice shows above the controls"
            page.on("requestfailed", lambda r: print("   reqfailed", r.url[:80], r.failure))
            page.on("request", lambda r: print("   req", r.method, r.url[-40:], (r.post_data or "")[:60]) if "functions" in r.url else None)
            page.on("console", lambda m: print("   console", m.type, m.text[:200]) if "WebSocket" not in m.text else None)
            print("   clicking finish")
            page.get_by_role("button", name="Finish walk").click()
            time.sleep(5)
            print("  location.href:", page.evaluate("location.href"), "history.length:", page.evaluate("history.length"))
            print("  url after finish:", page.url, "| actions:", [c[1] for c in b.calls if c[0] == "ACTION"])
            assert "/activity/" in page.url, "Finish opens the activity page"
            page.get_by_text("hexes taken").first.wait_for(timeout=15000)
            page.screenshot(path=os.path.join(SHOTS, "19-after-finish.png"))
            ctx.close()

        browser.close()
    print("\nERRORS:" if errors else "\nNo console errors.")
    for e in errors:
        print(" ", e)


main()
