"""Play the demo build end to end in headless Chrome: no backend at all.

Usage (from the repo root):
  cd mobile && CI=1 EXPO_PUBLIC_DEMO=1 npm run build:web && cd ..
  node tools/browser-check/server.mjs mobile/dist &   # serves the site on :8765
  python3 tools/browser-check/demo.py

Checks: onboarding, rivals on the map, a demo loop that captures hexes, leaderboards,
a club, the profile, and that the site makes no calls to any backend.
"""
import json, os, re, shutil, sys, time
from urllib.parse import urlparse
from playwright.sync_api import sync_playwright

BASE = os.environ.get("BASE", "http://localhost:8765")
HERE = os.path.dirname(os.path.abspath(__file__))
SHOTS = os.path.join(HERE, "shots")
os.makedirs(SHOTS, exist_ok=True)
CHROME = os.environ.get("CHROME") or shutil.which("google-chrome") or shutil.which("chromium")
CENTER = {"latitude": 52.3676, "longitude": 4.9041}  # neutral test location
STYLE = {"version": 8, "name": "Dark test", "sources": {}, "layers": [
    {"id": "bg", "type": "background", "paint": {"background-color": "#12151b"}}]}

errors, outside = [], []


def shot(page, name, settle=1.5):
    time.sleep(settle)
    try:
        # Software-rendered maps can be slow to settle; freeze animations and allow extra time.
        page.screenshot(path=os.path.join(SHOTS, f"{name}.png"), animations="disabled", timeout=90000)
        print("shot", name)
    except Exception as e:
        print("shot skipped (slow renderer):", name, str(e)[:80])


def start_sim(page, sport):
    """The pretend ride has no button; demo builds accept it by address (tests only)."""
    page.goto(f"{BASE}/ride?sport={sport}&sim=1&lat={CENTER['latitude']}&lng={CENTER['longitude']}")


IPHONE_UA = ("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 "
             "(KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1")


def check_install(browser):
    """Add to Home Screen: manifest is served, and an iPhone gets the 2-step tip (which can be hidden)."""
    ctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, has_touch=True,
                              user_agent=IPHONE_UA, geolocation=CENTER, permissions=["geolocation"])
    ctx.route("https://tiles.openfreemap.org/**", lambda r: r.fulfill(status=200, headers={"Content-Type": "application/json"}, body=json.dumps(STYLE)))
    ctx.add_init_script("localStorage.setItem('loop.locationOk','1'); localStorage.setItem('loop.firstCaptureDone','1');")
    page = ctx.new_page()
    page.on("dialog", lambda d: d.accept())
    manifest = page.request.get(BASE + "/manifest.json").json()
    print("manifest:", manifest["short_name"], manifest["display"], len(manifest["icons"]), "icons")
    page.goto(BASE + "/")
    page.get_by_text("Continue").first.wait_for(timeout=30000)
    print("manifest linked:", page.locator('link[rel="manifest"]').count() == 1,
          "| apple icon:", page.locator('link[rel="apple-touch-icon"]').count() == 1)
    page.get_by_role("textbox").first.fill("ios_rider")
    page.get_by_label("Year you were born").fill("1996")
    page.get_by_text("Continue").click()
    for _ in range(4):
        page.get_by_text("Next").first.click()
    page.get_by_role("button", name="Allow location").click()
    page.get_by_text("Record your first walk").wait_for(timeout=30000)
    page.goto(BASE + "/map")
    page.get_by_text("Add LOOP to your home screen").wait_for(timeout=30000)
    print("iPhone tip shown:", page.get_by_text("Add to Home Screen", exact=True).count() >= 1)
    shot(page, "demo-11-install-tip-iphone", settle=2)
    page.get_by_role("button", name="Hide this tip").click()
    time.sleep(1)
    print("tip hidden on map:", page.get_by_text("Add LOOP to your home screen").count() == 0
          or not page.get_by_text("Add LOOP to your home screen").first.is_visible())
    ctx.close()


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch(executable_path=CHROME, headless=True,
                                    args=["--use-angle=swiftshader", "--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"])
        ctx = browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, has_touch=True,
                                  geolocation=CENTER, permissions=["geolocation"])

        def route(r):
            u = urlparse(r.request.url)
            if u.netloc == "tiles.openfreemap.org":
                return r.fulfill(status=200, headers={"Content-Type": "application/json"}, body=json.dumps(STYLE))
            if u.netloc not in (urlparse(BASE).netloc,) and not u.netloc.startswith("fonts."):
                outside.append(r.request.url)
            return r.continue_()
        ctx.route("**/*", route)
        page = ctx.new_page()
        page.on("console", lambda m: errors.append(f"console: {m.text[:300]}") if m.type == "error" else None)
        page.on("pageerror", lambda e: errors.append(f"pageerror: {str(e)[:300]}"))
        page.on("dialog", lambda d: (print("dialog:", d.message[:160].replace("\n", " | ")), d.accept()))

        # 1. Straight into onboarding: no sign-in.
        page.goto(BASE + "/")
        page.get_by_text("Continue").first.wait_for(timeout=30000)
        shot(page, "demo-1-onboarding")
        name = page.get_by_role("textbox").first
        name.fill("test_rider")
        page.get_by_label("Year you were born").fill("1996")
        page.get_by_text("Continue").click()
        for _ in range(4):
            page.get_by_text("Next").first.wait_for(timeout=10000)
            page.get_by_text("Next").first.click()
        page.get_by_role("button", name="Allow location").click()

        # 2. Home is the first tab now; the map with computer rivals is the Map tab.
        page.get_by_text("Record your first walk").wait_for(timeout=30000)
        shot(page, "demo-1b-home-empty", settle=1)
        page.goto(BASE + "/map")
        page.get_by_text("Your rank today").first.wait_for(timeout=30000)
        time.sleep(14)  # rivals seed + software-rendered map
        shot(page, "demo-2-map", settle=1)

        # 3. Demo walk until the first capture (walking is the only game for now).
        start_sim(page, "foot")
        page.get_by_text("Demo, Walk").wait_for(timeout=20000)
        # Live preview: before the loop closes, the screen counts what closing now would capture.
        page.get_by_text(re.compile(r"\+\d+ hexes if you close now")).wait_for(timeout=150000)
        print("live preview:", page.get_by_text(re.compile(r"if you close now")).first.inner_text())
        shot(page, "demo-2b-live-preview", settle=0)
        try:
            page.get_by_text("Your first territory").wait_for(timeout=150000)
        except Exception:
            shot(page, "demo-FAIL-no-capture", settle=0)
            print(page.locator("body").inner_text()[:600])
            raise
        shot(page, "demo-3-first-capture", settle=0.5)
        page.get_by_role("button", name="Keep going").click()
        time.sleep(25)
        shot(page, "demo-4-walking", settle=0.5)
        hexes = page.get_by_text(re.compile(r"^\+\d+$")).first.inner_text()
        print("walk so far:", hexes)
        page.get_by_role("button", name="Finish walk").click()
        # Finishing opens the activity page: title, stats and the trail map.
        page.get_by_text(re.compile(r"^(Morning|Lunch|Afternoon|Evening|Night) walk$")).first.wait_for(timeout=20000)
        page.get_by_text("Loops closed").wait_for(timeout=10000)
        assert page.get_by_label("Map of this walk").count() >= 1
        time.sleep(10)
        shot(page, "demo-5-activity", settle=1)
        page.goto(BASE + "/map")
        page.get_by_text("Your rank today").first.wait_for(timeout=20000)
        time.sleep(8)
        shot(page, "demo-5-map-after", settle=1)
        assert page.locator("[role=tab][aria-label=\"Bike map\"]").count() == 0, "no Bike game for now"
        print("map card:", page.get_by_text("Your rank today").first.inner_text())

        # 3c. Home feed with both activities, and the Record screen.
        page.goto(BASE + "/")
        page.get_by_label(re.compile(r"walk, [\d.]+ km")).first.wait_for(timeout=20000)
        shot(page, "demo-5d-home-feed", settle=1)
        page.get_by_role("button", name="Record", exact=True).last.click()
        page.get_by_role("button", name="Start Walk").wait_for(timeout=20000)
        page.get_by_role("radio", name="Orange").click()
        page.locator('[aria-checked="true"][aria-label="Orange"]').wait_for(timeout=10000)
        shot(page, "demo-5e-record", settle=2)
        page.get_by_role("radio", name="Lime").click()
        print("colour picker on Start works")

        # 4. Leaderboards: Following is the default board.
        page.goto(BASE + "/leaderboard")
        page.get_by_role("button", name="Following", exact=True).wait_for(timeout=20000)
        time.sleep(2)
        shot(page, "demo-6-leaders-today")
        page.get_by_text("Season").click()
        shot(page, "demo-7-leaders-season")
        assert page.get_by_text("Send feedback").count() == 0 and page.get_by_text("Start demo over").count() == 0

        # 5. Find riders: a public rider is followed straight away, a private one gets a request.
        page.goto(BASE + "/search")
        page.get_by_label("Search people").fill("kees")
        page.get_by_role("button", name="Follow kees.cycles").click()
        page.get_by_role("button", name="Following kees.cycles").wait_for(timeout=10000)
        page.get_by_label("Search people").fill("ana")
        page.get_by_role("button", name="Follow ana_spins").click()
        page.get_by_role("button", name="Requested ana_spins").wait_for(timeout=10000)
        shot(page, "demo-8-search", settle=1)
        page.get_by_role("button", name="Open ana_spins’s profile").click()
        page.get_by_text("This profile is private").wait_for(timeout=10000)
        shot(page, "demo-8b-private-profile", settle=2)
        time.sleep(17)  # the computer rider accepts
        page.reload()
        page.get_by_role("button", name="Following", exact=True).wait_for(timeout=20000)
        assert page.get_by_text("This profile is private").count() == 0
        print("followers: public followed at once; private accepted the request")
        shot(page, "demo-8c-rider-profile", settle=2)

        # 5b. Your follow requests: accept the one waiting.
        page.goto(BASE + "/profile")
        page.get_by_text("1 follow request").click()
        page.get_by_role("button", name=re.compile(r"^Accept ")).first.click()
        page.get_by_text("No requests waiting.").wait_for(timeout=10000)
        page.get_by_role("tab", name="Followers").click()
        page.get_by_role("button", name=re.compile(r"^Remove ")).first.wait_for(timeout=10000)
        shot(page, "demo-9-followers", settle=1)

        # 5c. Home feed includes riders you follow.
        titles = re.compile(r"^(Morning|Lunch|Afternoon|Evening|Night) (walk|ride)$")
        cards = 0
        for _ in range(10):
            page.goto(BASE + "/")
            page.get_by_text(titles).first.wait_for(timeout=20000)
            cards = page.get_by_text(titles).count()
            if cards > 2:
                break
            time.sleep(10)
        print("home feed cards (yours + people you follow):", cards)
        if cards <= 2:
            shot(page, "demo-FAIL-home-feed", settle=1)
            st = json.loads(page.evaluate("localStorage.getItem('loop.demo.v5')") or "{}")
            print("follows:", st.get("follows"), "| feed users:", [a["user_id"] for a in st.get("feed", [])][:20],
                  "| rivals:", [(r["id"], r.get("sport")) for r in st.get("rivals", [])], "| anchor:", st.get("anchor"), "| lastTick:", st.get("lastTick"))
        assert cards > 2, "followed riders' activities show on Home"
        shot(page, "demo-5f-home-following", settle=2)
        # An activity from someone you follow, then their profile from the sheet.
        page.get_by_label(re.compile(r"(walk|ride), [\d.]+ km")).filter(has_not_text="You").first.click()
        page.get_by_text("Distance").first.wait_for(timeout=20000)
        time.sleep(18)  # software-rendered map
        shot(page, "demo-5g-activity-other", settle=1)

        page.goto(BASE + "/map")
        page.get_by_text("Your rank today").first.wait_for(timeout=30000)
        time.sleep(6)
        shot(page, "demo-10-after-reload")
        page.goto(BASE + "/profile")
        page.get_by_role("tab", name="Activities").wait_for(timeout=20000)
        page.get_by_label(re.compile(r"walk, [\d.]+ km")).first.wait_for(timeout=20000)
        shot(page, "demo-11-you", settle=1)
        page.get_by_role("tab", name="My grid").click()
        page.get_by_text(re.compile(r"You hold \d+ hexes today")).wait_for(timeout=20000)
        time.sleep(14)  # software-rendered map
        shot(page, "demo-11b-you-grid", settle=1)
        page.get_by_role("tab", name="Stats").click()
        page.get_by_text("Blocked players").wait_for(timeout=20000)
        # Going public (nobody is waiting now, so no question).
        page.get_by_label("Private profile").click()
        page.get_by_text("Anyone can follow you and see your walks.").wait_for(timeout=10000)
        page.get_by_role("button", name="Share", exact=True).click()
        page.get_by_text(re.compile(r"/join/[a-z0-9]{8}$")).wait_for(timeout=10000)
        shot(page, "demo-11c-you-stats", settle=1)
        print("privacy switch and follow link work")
        print("demo loop button gone:", page.get_by_text("Demo loop").count() == 0, "| for real gone:", page.get_by_text("For real").count() == 0)

        # 6. Safety: report and block a player, unblock, then delete the account.
        page.goto(BASE + "/search")
        page.get_by_label("Search people").fill("kees")
        page.get_by_role("button", name="Open kees.cycles’s profile").click()
        page.get_by_role("button", name="More options for kees.cycles").click()
        shot(page, "demo-12-profile-menu", settle=1)
        page.get_by_text("Report kees.cycles").first.click()
        page.get_by_role("radio", name="Cheating, like driving").click()
        shot(page, "demo-12b-report", settle=1)
        page.get_by_role("button", name="Send report").click()
        page.get_by_text(re.compile(r"Good (morning|afternoon|evening)|Home|Latest walks")).first.wait_for(timeout=20000)
        page.goto(BASE + "/search")
        page.get_by_label("Search people").fill("kees")
        time.sleep(2)
        shot(page, "demo-12x-search-after-block", settle=0.5)
        page.get_by_text("No one called").wait_for(timeout=10000)
        page.goto(BASE + "/blocked")
        page.get_by_text("kees.cycles").wait_for(timeout=10000)
        shot(page, "demo-12c-blocked", settle=1)
        page.get_by_role("button", name="Unblock").click()
        page.get_by_text("You haven’t blocked anyone.").wait_for(timeout=10000)
        print("report, block and unblock work")
        page.goto(BASE + "/delete-account")
        page.get_by_label("Type your name to confirm").fill("test_rider")
        shot(page, "demo-13-delete", settle=1)
        page.get_by_role("button", name="Delete my account").click()
        page.get_by_label("Year you were born").wait_for(timeout=30000)
        print("delete account starts over")
        page.goto(BASE + "/privacy")
        page.get_by_text("What LOOP keeps").wait_for(timeout=20000)
        shot(page, "demo-14-privacy", settle=1)

        check_install(browser)
        browser.close()

    print("\nCalls outside the site:", outside or "none")
    print("Errors:", errors or "none")


if __name__ == "__main__":
    main()
