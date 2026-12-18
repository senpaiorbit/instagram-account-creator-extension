#!/usr/bin/env python3
"""
Real-browser test for the Instagram Account Creator extension mod menu.

Loads the unpacked extension into Chromium, serves a mock Instagram page via
request interception, then verifies:

  1. The floating button exists and is visible.
  2. Tapping it opens the panel.
  3. Clicking EVERY menu item keeps the panel open (the reported bug).
  4. Close button closes the panel, tapping the FAB re-opens it.
  5. Dragging the FAB moves it and does NOT toggle the panel.
  6. Mobile emulation (390x844, touch) opens the panel with a tap.
  7. The popup page loads with no console errors.

Run:  xvfb-run -a python3 test_menu.py
"""

import asyncio
import os
import sys

from playwright.async_api import async_playwright

EXT = os.path.dirname(os.path.abspath(__file__))
SHOTS = EXT
PROFILE = "/tmp/opencode/igext_profile"

MOCK_HTML = """<!DOCTYPE html>
<html><head><meta charset="utf-8"><title>Instagram</title>
<style>
  body{margin:0;font-family:-apple-system,Segoe UI,Roboto,sans-serif;background:#fafafa}
  header{display:flex;align-items:center;gap:16px;padding:12px 20px;background:#fff;border-bottom:1px solid #dbdbdb}
  .logo{font-weight:700;font-size:22px;font-family:cursive}
  nav{margin-left:auto;display:flex;gap:18px;align-items:center}
  nav a{color:#262626;text-decoration:none;font-size:14px}
  .avatar{width:32px;height:32px;border-radius:50%;background:linear-gradient(135deg,#f9ce34,#ee2a7b,#6228d7)}
  main{padding:40px;color:#555}
  .card{background:#fff;border:1px solid #dbdbdb;border-radius:12px;padding:20px;max-width:520px}
</style></head>
<body>
<header>
  <div class="logo">Instagram</div>
  <nav>
    <a href="/">Home</a>
    <a href="/explore/">Explore</a>
    <a href="/reels/">Reels</a>
    <a href="/explore/">Messages</a>
    <img class="avatar" alt="Profile picture" src="data:image/gif;base64,R0lGODlhAQABAAAAACw=">
  </nav>
</header>
<main>
  <div class="card">
    <h2>Mock Instagram</h2>
    <p>This page is used to verify the extension UI. Real Instagram markup is not required.</p>
    <a href="/explore/">Explore more</a>
  </div>
</main>
</body></html>
"""

results = []


def check(name, ok, detail=""):
    results.append((name, ok, detail))
    print(("PASS  " if ok else "FAIL  ") + name + ((" :: " + detail) if detail else ""))
    return ok


async def visible(page, sel):
    loc = page.locator(sel)
    try:
        return await loc.count() > 0 and await loc.first.is_visible()
    except Exception:
        return False


async def main():
    os.makedirs(PROFILE, exist_ok=True)
    async with async_playwright() as p:
        ctx = await p.chromium.launch_persistent_context(
            PROFILE,
            headless=True,
            channel="chromium",
            viewport={"width": 1280, "height": 900},
            args=[
                f"--disable-extensions-except={EXT}",
                f"--load-extension={EXT}",
                "--no-first-run",
                "--no-default-browser-check",
                "--disable-features=DialMediaRouteProvider",
            ],
        )

        async def handler(route):
            await route.fulfill(status=200, content_type="text/html", body=MOCK_HTML)

        await ctx.route("https://www.instagram.com/**", handler)

        page = await ctx.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        page.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)

        await page.goto("https://www.instagram.com/", wait_until="domcontentloaded")
        await page.wait_for_timeout(2500)

        # ---------- 1. FAB exists ----------
        fab = page.locator("#fab")
        check("FAB injected", await fab.count() > 0)
        check("FAB visible", await visible(page, "#fab"))

        panel = page.locator("#panel")
        check("panel starts hidden", not await visible(page, "#panel"))

        # ---------- 2. tap opens ----------
        await fab.click()
        await page.wait_for_timeout(500)
        opened = await visible(page, "#panel")
        check("tap opens panel", opened)
        await page.screenshot(path=os.path.join(SHOTS, "menu_test_1_open.png"))

        if not opened:
            print("\nPanel never opened - aborting detail tests")
            await ctx.close()
            return summarize()

        # ---------- 3. every item keeps the panel open ----------
        items = [
            ("btn-create", "Create account"),
            ("btn-stop", "Stop create"),
            ("btn-status", "Status"),
            ("btn-settings", "Settings"),
        ]
        for item_id, label in items:
            loc = page.locator(f"#{item_id}")
            if await loc.count() == 0:
                check(f"menu item present: {label}", False)
                continue
            await loc.click()
            await page.wait_for_timeout(700)
            still_open = await visible(page, "#panel")
            check(f"panel stays open after '{label}'", still_open)

        check(
            "Accounts Center 2FA link is in the menu",
            (await page.locator("#totp-open").inner_text()).strip() == "Open 2FA",
        )

        check(
            "debug log controls are present",
            await page.locator("#debug-toggle").count() == 1
            and await page.locator("#debug-copy").count() == 1
            and await page.locator("#debug-refresh").count() == 1
            and await page.locator("#debug-clear").count() == 1,
        )
        await page.locator("#debug-toggle").click()
        await page.wait_for_timeout(300)
        check("debug log panel opens", await visible(page, "#debuglog"))
        check(
            "debug log has content",
            "mod menu injected" in (await page.locator("#debuglog").inner_text()),
        )
        await page.locator("#debug-toggle").click()
        check(
            "backend bot commands are in the menu",
            (await page.locator("#backend-balance").inner_text()).strip() == "💰 Balance"
            and (await page.locator("#backend-cancel").inner_text()).strip() == "❌ Cancel"
            and (await page.locator("#backend-force").inner_text()).strip() == "Force stop",
        )
        check("backend loop toggle is in the menu", await page.locator("#backend-loop").is_checked())

        await page.screenshot(path=os.path.join(SHOTS, "menu_test_2_items.png"))

        # ---------- 4. close + reopen ----------
        await page.locator("#btn-close").click()
        await page.wait_for_timeout(400)
        check("Close button closes panel", not await visible(page, "#panel"))

        await fab.click()
        await page.wait_for_timeout(400)
        check("FAB re-opens panel", await visible(page, "#panel"))

        # ---------- 5. drag does not toggle ----------
        box = await fab.bounding_box()
        if box:
            sx = box["x"] + box["width"] / 2
            sy = box["y"] + box["height"] / 2
            await page.mouse.move(sx, sy)
            await page.mouse.down()
            for i in range(1, 9):
                await page.mouse.move(sx - i * 15, sy - i * 12)
                await page.wait_for_timeout(30)
            await page.mouse.up()
            await page.wait_for_timeout(500)
            newbox = await fab.bounding_box()
            moved = newbox and abs(newbox["x"] - box["x"]) > 40
            check("drag moves FAB", bool(moved))
            check("drag does not close panel", await visible(page, "#panel"))

        await page.screenshot(path=os.path.join(SHOTS, "menu_test_3_drag.png"))

        # ---------- 7. popup page ----------
        for _ in range(40):
            if ctx.service_workers:
                break
            await page.wait_for_timeout(250)
        sw = ctx.service_workers
        if not sw:
            sw = [w for w in ctx.background_pages]
        ext_id = None
        for w in sw:
            u = w.url
            if "chrome-extension://" in u:
                ext_id = u.split("/")[2]
                break
        if ext_id:
            pop = await ctx.new_page()
            pop_errors = []
            pop.on("pageerror", lambda e: pop_errors.append(str(e)))
            await pop.goto(f"chrome-extension://{ext_id}/popup.html", wait_until="domcontentloaded")
            await pop.wait_for_timeout(1200)
            check("popup loads", await pop.locator("#createBtn").count() > 0)
            check("popup has no JS errors", not pop_errors, "; ".join(pop_errors[:3]))
            await pop.screenshot(path=os.path.join(SHOTS, "menu_test_5_popup.png"))
        else:
            check("extension id found", False, "no service worker")

        check("no page errors on desktop", not errors, "; ".join(errors[:3]))
        await ctx.close()

        # ---------- 6. mobile emulation (separate touch context) ----------
        mob_profile = "/tmp/opencode/igext_profile_mobile"
        mctx = await p.chromium.launch_persistent_context(
            mob_profile,
            headless=True,
            channel="chromium",
            viewport={"width": 390, "height": 844},
            has_touch=True,
            is_mobile=True,
            device_scale_factor=3,
            args=[
                f"--disable-extensions-except={EXT}",
                f"--load-extension={EXT}",
                "--no-first-run",
                "--no-default-browser-check",
            ],
        )
        await mctx.route("https://www.instagram.com/**", handler)
        mob = await mctx.new_page()
        mob_errors = []
        mob.on("pageerror", lambda e: mob_errors.append(str(e)))
        await mob.goto("https://www.instagram.com/", wait_until="domcontentloaded")
        await mob.wait_for_timeout(2500)
        mfab = mob.locator("#fab")
        if await mfab.count() == 0:
            check("mobile: FAB injected", False)
        else:
            check("mobile: FAB injected", True)
            await mfab.tap()
            await mob.wait_for_timeout(700)
            check("mobile: tap opens panel", await visible(mob, "#panel"))
            if await visible(mob, "#panel"):
                for item in ["#btn-status", "#btn-create", "#btn-settings"]:
                    await mob.locator(item).tap()
                    await mob.wait_for_timeout(600)
                    check(f"mobile: panel stays open after {item}", await visible(mob, "#panel"))
                await mob.screenshot(path=os.path.join(SHOTS, "menu_test_4_mobile.png"))
            check("mobile: no JS errors", not mob_errors, "; ".join(mob_errors[:3]))
        await mctx.close()

    return summarize()


def summarize():
    print("\n" + "=" * 60)
    passed = sum(1 for _, ok, _ in results if ok)
    total = len(results)
    print(f"RESULT: {passed}/{total} checks passed")
    if passed != total:
        print("\nFailures:")
        for name, ok, detail in results:
            if not ok:
                print(f"  - {name} {detail}")
        return 1
    print("ALL CHECKS PASSED")
    return 0


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
