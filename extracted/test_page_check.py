#!/usr/bin/env python3
"""Verify the 5-second page checker resumes an active create flow."""

import asyncio
import os
import sys

from playwright.async_api import async_playwright

EXT = os.path.dirname(os.path.abspath(__file__))
PROFILE = "/tmp/opencode/igext_pagecheck_profile"
HEADLESS = os.environ.get("IG_TEST_HEADLESS") == "1"

HTML = """<!DOCTYPE html><html><head><meta charset="utf-8"><title>Signup</title></head>
<body><h1>Sign up</h1>
<input type="email" name="email" aria-label="Email" />
<button type="button">Next</button>
</body></html>"""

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
        await page.wait_for_timeout(1000)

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
            """async () => chrome.storage.local.set({ig_create_state: {
                active: true, running: true, paused: false,
                email: "watchdog@example.com", fullName: "Watch Dog",
                username: "watchdog_user", password: "Passw0rd!23",
                autoEmail: false, attempts: 0, agreed: false, postSignup: false,
                updatedAt: Date.now() - 660000
            }})"""
        )
        await page.wait_for_timeout(7500)

        logs = await sw.evaluate(
            """() => (typeof logs === 'undefined' ? '' : logs.map((l) => l.msg).join('\\n'))"""
        )
        check("page checker started", "page check module started (5s)" in logs)
        check("page checker resumed create", "page check: resuming create" in logs, logs[-200:])
        check("old active state is not dropped", "page check: resuming create" in logs, logs[-200:])
        value = await page.locator('input[name="email"]').input_value()
        check("email filled after resume", value == "watchdog@example.com", value)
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
