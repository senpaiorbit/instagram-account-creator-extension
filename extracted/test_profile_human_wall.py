#!/usr/bin/env python3
"""Verify the 5-second checker restarts on the profile human-confirmation wall."""

import asyncio
import os
import sys

from playwright.async_api import async_playwright

EXT = os.path.dirname(os.path.abspath(__file__))
PROFILE = "/tmp/opencode/igext_profile_human_profile"
HEADLESS = os.environ.get("IG_TEST_HEADLESS") == "1"

HTML = """<!doctype html><html><head><meta charset="utf-8"><title>Instagram</title></head>
<body><h2>Confirm that you're human to use your profile</h2></body></html>"""

results = []


def check(name, ok, detail=""):
    results.append((name, ok, detail))
    print(("PASS  " if ok else "FAIL  ") + name + ((" :: " + detail) if detail else ""))
    return ok


async def main():
    os.makedirs(PROFILE, exist_ok=True)
    async with async_playwright() as p:
        opts = dict(
            headless=HEADLESS,
            args=[
                f"--disable-extensions-except={EXT}",
                f"--load-extension={EXT}",
                "--no-first-run",
                "--no-default-browser-check",
            ],
        )
        if HEADLESS:
            opts["channel"] = "chromium"
        ctx = await p.chromium.launch_persistent_context(PROFILE, **opts)

        async def handler(route):
            await route.fulfill(status=200, content_type="text/html", body=HTML)

        await ctx.route("https://www.instagram.com/**", handler)
        page = await ctx.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        await page.goto("https://www.instagram.com/accounts/signup/email/", wait_until="domcontentloaded")

        for _ in range(40):
            if ctx.service_workers:
                break
            await page.wait_for_timeout(250)
        check("service worker", bool(ctx.service_workers))
        if not ctx.service_workers:
            await ctx.close()
            return summarize()
        sw = ctx.service_workers[0]

        await sw.evaluate(
            """async () => chrome.storage.local.set({
                ig_signup_email: 'humanwall@example.com',
                ig_signup_name: 'Human Wall',
                ig_signup_user: 'humanwall_user',
                ig_signup_pass: 'Passw0rd!23',
                ig_signup_auto: false,
                ig_mail_provider: 'custom',
                ig_create_retries: 5,
                ig_wall_mode: 'pause',
                ig_create_state: {
                    active: true, running: false, paused: false,
                    email: 'humanwall@example.com', fullName: 'Human Wall',
                    username: 'humanwall_user', password: 'Passw0rd!23',
                    autoEmail: false, attempts: 0, agreed: false,
                    postSignup: false, updatedAt: Date.now()
                }
            })"""
        )
        await page.wait_for_timeout(7500)

        logs = await sw.evaluate(
            """() => (typeof logs === 'undefined' ? '' : logs.map((l) => l.msg).join('\\n'))"""
        )
        check("5s checker detected profile human wall",
              "page check: profile human confirmation — restarting" in logs,
              logs[-300:])
        state = await sw.evaluate(
            """async () => (await chrome.storage.local.get(['ig_create_state'])).ig_create_state || {}"""
        )
        check("profile human wall handled by the flow",
              bool(state.get("paused")) or int(state.get("walls") or 0) >= 1,
              str(state)[:200])
        check("no page errors", not errors, "; ".join(errors[:3]))

        await sw.evaluate("""async () => chrome.storage.local.set({ig_create_state: {
            active: false, running: false, paused: false, postSignup: false
        }})""")
        await ctx.close()
    return summarize()


def summarize():
    print("\n" + "=" * 60)
    passed = sum(1 for _, ok, _ in results if ok)
    print(f"RESULT: {passed}/{len(results)} checks passed")
    if passed != len(results):
        for name, ok, detail in results:
            if not ok:
                print(f"  - {name} {detail}")
        return 1
    print("ALL CHECKS PASSED")
    return 0


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
