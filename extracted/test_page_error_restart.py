#!/usr/bin/env python3
"""
Unknown page error restart test.

The mock signup page shows "Something went wrong. Please try again later." and
keeps it visible. The extension must wait ten seconds and restart the signup
from the first page instead of leaving the flow stuck.

Run:  IG_TEST_HEADLESS=1 python3 test_page_error_restart.py
"""

import asyncio
import os
import sys

from playwright.async_api import async_playwright

EXT = os.path.dirname(os.path.abspath(__file__))
PROFILE = "/tmp/opencode/igext_page_error_profile"
HEADLESS = os.environ.get("IG_TEST_HEADLESS") == "1"

SIGNUP_HTML = """<!doctype html>
<html><head><meta charset="utf-8"><title>Sign up</title>
<style>
  body{font-family:-apple-system,Segoe UI,Roboto,sans-serif;background:#fafafa;margin:0;padding:40px}
  .card{background:#fff;border:1px solid #dbdbdb;border-radius:12px;padding:24px;max-width:420px;margin:0 auto}
  input{display:block;width:100%;padding:10px;margin:10px 0;border:1px solid #ccc;border-radius:8px;font-size:15px;box-sizing:border-box}
  button{padding:10px 18px;background:#0095f6;color:#fff;border:0;border-radius:8px;font-size:15px;cursor:pointer}
  #err{color:#ed4956;display:none}
</style></head>
<body>
<div class="card">
  <div id="emailStep">
    <h2>Enter your email</h2>
    <input name="email" type="email" placeholder="Email">
    <button onclick="goCode()">Next</button>
  </div>
  <div id="codeStep" hidden>
    <h2>Enter confirmation code</h2>
    <input name="email_confirmation_code" maxlength="6" placeholder="Confirmation code">
    <p id="err">Something went wrong. Please try again later.</p>
    <button onclick="submitCode()">Next</button>
  </div>
</div>
<script>
  window.__step = 0;
  window.__shown = 0;
  function goCode(){
    document.getElementById('emailStep').hidden = true;
    document.getElementById('codeStep').hidden = false;
    window.__step = 1;
  }
  function submitCode(){
    window.__shown++;
    document.getElementById('err').style.display = 'block';
  }
</script>
</body></html>"""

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
    async with async_playwright() as p:
        opts = dict(
            headless=HEADLESS,
            viewport={"width": 1280, "height": 950},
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
            if "/accounts/signup" in route.request.url:
                await route.fulfill(status=200, content_type="text/html", body=SIGNUP_HTML)
            else:
                await route.fulfill(status=200, content_type="text/html",
                                    body="<html><body>Instagram</body></html>")

        await ctx.route("https://www.instagram.com/**", handler)

        page = await ctx.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))

        for _ in range(40):
            if ctx.service_workers:
                break
            await asyncio.sleep(0.25)
        sw = ctx.service_workers[0] if ctx.service_workers else None
        if not sw:
            check("service worker", False)
            await ctx.close()
            return summarize()

        await sw.evaluate(
            """() => chrome.storage.local.set({
                ig_signup_email: 'pageerror.box@outlook.com',
                ig_signup_name: 'Error Person',
                ig_signup_user: 'error_person',
                ig_signup_pass: 'ErrorPass123',
                ig_signup_auto: false,
                ig_mail_provider: 'custom',
                ig_create_retries: 5
            })"""
        )

        await page.goto("https://www.instagram.com/", wait_until="domcontentloaded")
        await page.wait_for_timeout(2200)
        await page.locator("#fab").click()
        await page.wait_for_timeout(400)
        await page.locator("#btn-create").click()
        await page.wait_for_timeout(1500)

        check("navigated to signup", "/accounts/signup" in page.url, page.url)

        code_visible = False
        for _ in range(60):
            if await page.locator("#codebox").is_visible():
                code_visible = True
                break
            await page.wait_for_timeout(1000)
        check("email code box appears", code_visible)

        if code_visible:
            await page.locator("#codeinput").fill("123456")
            await page.locator("#codesubmit").click()

        shown = False
        for _ in range(20):
            try:
                shown = await page.evaluate("() => window.__shown > 0")
            except Exception:
                shown = False
            if shown:
                break
            await page.wait_for_timeout(500)
        check("mock shows an unknown page error", shown)

        restarted = False
        attempts = 0
        for _ in range(45):
            try:
                state = await sw.evaluate(
                    """async () => (await chrome.storage.local.get(['ig_create_state'])).ig_create_state || {}"""
                )
                attempts = int(state.get("attempts") or 0)
            except Exception:
                attempts = 0
            try:
                step = await page.evaluate("() => window.__step")
                email_visible = await page.locator("input[name=email]").is_visible()
            except Exception:
                step, email_visible = -1, False
            if attempts >= 1 and email_visible and step == 0:
                restarted = True
                break
            await page.wait_for_timeout(1000)
        check("error visible >10s restarts signup from the start", restarted,
              "attempts=%s" % attempts)

        check("no page errors", not errors, "; ".join(errors[:3]))
        await ctx.close()
    return summarize()


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
