#!/usr/bin/env python3
"""Live Facebook DOM smoke test.

Loads the real Facebook signup page, starts the extension's Facebook worker,
and verifies it fills the real fields. All POST requests to Facebook are
aborted, so this never submits or creates an account.

Run: IG_TEST_HEADLESS=1 python3 test_facebook_live_smoke.py
"""

import asyncio
import os
import sys

from playwright.async_api import async_playwright

EXT = os.path.dirname(os.path.abspath(__file__))
PROFILE = "/tmp/opencode/igext_facebook_live_profile"
HEADLESS = os.environ.get("IG_TEST_HEADLESS") == "1"
WIDTH = int(os.environ.get("FB_LIVE_WIDTH", "1280"))
RETRY = os.environ.get("FB_LIVE_RETRY") == "1"

ACCOUNT = {
    "firstName": "Live",
    "lastName": "Proof",
    "email": "live.proof@example.com",
    "password": "LiveProof123!",
    "birthday": "1994-05-12",
    "gender": "2",
}

results = []


def check(name, ok, detail=""):
    results.append((name, ok, detail))
    print(("PASS  " if ok else "FAIL  ") + name + ((" :: " + detail) if detail else ""))
    return ok


def summarize():
    print("\n" + "=" * 60)
    passed = sum(1 for _, ok, _ in results if ok)
    print("RESULT: %d/%d checks passed" % (passed, len(results)))
    if passed != len(results):
        for name, ok, detail in results:
            if not ok:
                print("  - " + name + " " + detail)
        return 1
    print("ALL CHECKS PASSED")
    return 0


async def main():
    os.makedirs(PROFILE, exist_ok=True)
    async with async_playwright() as p:
        opts = dict(
            headless=HEADLESS,
            viewport={"width": WIDTH, "height": 950 if WIDTH > 500 else 760},
            args=[
                f"--disable-extensions-except={EXT}",
                f"--load-extension={EXT}",
                "--no-first-run",
                "--no-default-browser-check",
            ],
        )
        if os.path.exists("/usr/bin/chromium"):
            opts["executable_path"] = "/usr/bin/chromium"
        else:
            opts["channel"] = "chromium"
        ctx = await p.chromium.launch_persistent_context(PROFILE, **opts)

        post_count = {"value": 0}
        reg_count = {"value": 0}

        async def facebook(route):
            if route.request.method == "POST":
                post_count["value"] += 1
                await route.abort()
            else:
                if route.request.url.startswith("https://www.facebook.com/reg"):
                    reg_count["value"] += 1
                await route.continue_()

        await ctx.route("https://www.facebook.com/**", facebook)
        await ctx.route("https://m.facebook.com/**", facebook)

        page = await ctx.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))
        response = await page.goto("https://www.facebook.com/reg/", wait_until="domcontentloaded", timeout=60000)
        await page.wait_for_timeout(4000)
        check("live Facebook page loaded", bool(response and response.status == 200), str(response.status if response else None))
        check("live page is the signup form", "Sign Up for Facebook" in (await page.title()), await page.title())

        for _ in range(40):
            if ctx.service_workers:
                break
            await asyncio.sleep(0.25)
        if not check("service worker loaded", bool(ctx.service_workers)):
            await ctx.close()
            return summarize()
        sw = ctx.service_workers[0]

        tab_id = await sw.evaluate(
            """async () => {
                const tabs = await chrome.tabs.query({url: 'https://www.facebook.com/*'});
                return tabs && tabs[0] && tabs[0].id;
            }"""
        )
        check("Facebook tab found", bool(tab_id), str(tab_id))
        if not tab_id:
            await ctx.close()
            return summarize()

        started = await sw.evaluate(
            """async ({tabId, account}) => {
                try {
                    return await chrome.tabs.sendMessage(tabId, {action: 'fbCreate', account});
                } catch (e) {
                    return {ok: false, error: e.message || String(e)};
                }
            }""",
            {"tabId": tab_id, "account": ACCOUNT},
        )
        check("Facebook worker started", bool(started and started.get("ok")), str(started))
        await page.wait_for_timeout(8000)

        values = await page.evaluate(
            """() => {
                const value = (selector) => {
                    const el = document.querySelector(selector);
                    return el ? el.value : null;
                };
                const selects = Array.from(document.querySelectorAll('select')).map((el) => ({
                    name: el.name, label: el.getAttribute('aria-label'), value: el.value
                }));
                return {
                    first: value("input[autocomplete='given-name']"),
                    last: value("input[autocomplete='family-name']"),
                    email: value("input[autocomplete='email']"),
                    password: value("input[type='password']"),
                    selects,
                    combos: Array.from(document.querySelectorAll('[role=combobox]')).map((el) => ({
                        label: el.getAttribute('aria-label'), text: (el.innerText || '').trim()
                    })),
                };
            }"""
        )
        check("real first name filled", values.get("first") == ACCOUNT["firstName"], str(values.get("first")))
        check("real surname filled", values.get("last") == ACCOUNT["lastName"], str(values.get("last")))
        check("real email filled", values.get("email") == ACCOUNT["email"], str(values.get("email")))
        check("real password filled", values.get("password") == ACCOUNT["password"], str(values.get("password")))
        combos = values.get("combos", [])
        birthday = [c for c in combos if c.get("label") in ("Select Month", "Select Day", "Select Year")]
        gender = [c for c in combos if c.get("label") == "Gender"]
        check("real birthday controls found", len(birthday) == 3, str(birthday))
        check("real gender control found", bool(gender), str(gender))
        check("real birthday selected", all(c.get("text") not in ("", "Month", "Day", "Year") for c in birthday), str(birthday))
        check("real gender selected", bool(gender and gender[0].get("text") not in ("", "Select your gender")), str(gender))
        check("submit was attempted but blocked", post_count["value"] >= 1, "POSTs blocked=%s" % post_count["value"])

        if RETRY:
            for _ in range(100):
                if reg_count["value"] >= 2:
                    break
                await page.wait_for_timeout(2000)
            check("live stuck page triggered whole-signup retry", reg_count["value"] >= 2, "/reg loads=%s" % reg_count["value"])
            check("live retry was not silent", post_count["value"] >= 2, "POSTs blocked=%s" % post_count["value"])

        await page.locator("#fab").click()
        await page.wait_for_timeout(300)
        await page.locator("#fb-log-toggle").click()
        log_text = await page.locator("#fb-log").inner_text()
        check("live page state logged", "Facebook page:" in log_text or (RETRY and reg_count["value"] >= 2), log_text[-300:])
        check("no page errors", not errors, "; ".join(errors[:3]))

        await ctx.close()
    return summarize()


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
