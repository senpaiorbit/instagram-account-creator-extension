#!/usr/bin/env python3
"""
Signup -> onboarding -> 2FA test.

Mock flow:
  email -> confirmation code (with a Resend confirmation code button)
  -> password -> birthday -> name -> username -> terms
  -> "Save your login info" / "Connect to Facebook" / "Add a profile photo"
  -> Accounts Center 2FA wizard -> "Two-factor authentication is on"

Verifies:
  * the extension clicks Resend confirmation code when the code box appears
  * an onboarding page automatically opens the Accounts Center 2FA wizard
  * the wizard finishes and the 2FA key is copied in grouped form

Run:  IG_TEST_HEADLESS=1 python3 test_create_onboarding.py
"""

import asyncio
import os
import sys

from playwright.async_api import async_playwright

EXT = os.path.dirname(os.path.abspath(__file__))
PROFILE = "/tmp/opencode/igext_create_onboarding_profile"
HEADLESS = os.environ.get("IG_TEST_HEADLESS") == "1"
BOT_AFTER_AGREE = os.environ.get("IG_TEST_BOT") == "1"
SECRET = "EHFTAKEFF5OO5FR2"
GROUPED = "EHFT AKEF F5OO 5FR2"

HOME_HTML = """<!doctype html><html><head><title>Instagram</title></head>
<body><h1>Mock Instagram home</h1></body></html>"""

POST_SIGNUP_HTML = """<!doctype html>
<html><head><meta charset="utf-8"><title>Instagram</title>
<style>
  body{font-family:-apple-system,Segoe UI,Roboto,sans-serif;background:#111;color:#fff;margin:0;padding:40px}
  .sheet{background:#262626;border-radius:18px;padding:24px;max-width:420px;margin:80px auto}
  button{display:block;width:100%;padding:12px;margin:10px 0;border:0;border-radius:10px;font-size:16px;cursor:pointer}
  .primary{background:#0095f6;color:#fff}.ghost{background:#363636;color:#fff}
</style></head>
<body>
<div class="sheet">
  <h2>Save your login info to Instagram?</h2>
  <p>We'll save the login info for no0itah794, so you won't need to enter it next time.</p>
  <button class="primary">Save</button>
  <button class="ghost">Not now</button>
</div>
</body></html>"""

CHALLENGE_HTML = """<!doctype html><html><head><title>Instagram</title></head>
<body><h2>Verify you're human</h2><p>Please confirm you're a human to continue.</p></body></html>"""

SIGNUP_HTML = """<!doctype html>
<html><head><meta charset="utf-8"><title>Sign up • Instagram</title>
<style>
  body{font-family:-apple-system,Segoe UI,Roboto,sans-serif;background:#fafafa;margin:0;padding:40px}
  .card{background:#fff;border:1px solid #dbdbdb;border-radius:12px;padding:24px;max-width:420px;margin:0 auto}
  input{display:block;width:100%;padding:10px;margin:10px 0;border:1px solid #ccc;border-radius:8px;font-size:15px;box-sizing:border-box}
  button{padding:10px 18px;background:#0095f6;color:#fff;border:0;border-radius:8px;font-size:15px;cursor:pointer;margin:6px 6px 0 0}
</style></head>
<body>
<div class="card">
  <div class="step" data-step="0">
    <h2>Enter your email</h2>
    <input name="email" type="email" placeholder="Email">
    <button onclick="go(1)">Next</button>
  </div>
  <div class="step" data-step="1" hidden>
    <h2>Enter confirmation code</h2>
    <p>We sent a 6-digit code to your email.</p>
    <input name="email_confirmation_code" inputmode="numeric" maxlength="6" placeholder="Confirmation code">
    <button onclick="resendCode()">Resend confirmation code</button>
    <button onclick="go(2)">Next</button>
  </div>
  <div class="step" data-step="2" hidden>
    <h2>Create a password</h2>
    <input name="password" type="password" placeholder="Password">
    <button onclick="go(3)">Next</button>
  </div>
  <div class="step" data-step="3" hidden>
    <h2>Birthday</h2>
    <input type="date" aria-label="Birthday">
    <button onclick="go(4)">Next</button>
  </div>
  <div class="step" data-step="4" hidden>
    <h2>Full name</h2>
    <input name="full_name" placeholder="Full name">
    <button onclick="go(5)">Next</button>
  </div>
  <div class="step" data-step="5" hidden>
    <h2>Username</h2>
    <input name="username" value="suggested_handle">
    <button onclick="saveHandle(6)">Next</button>
  </div>
  <div class="step" data-step="6" hidden>
    <h2>Terms</h2>
    <p>By signing up you agree to Instagram's Terms and Policies.</p>
    <button onclick="finish()">I agree</button>
  </div>
  <div class="step" data-step="7" hidden>
    <h2>Save your login info to Instagram?</h2>
    <p>We'll save the login info so you won't need to enter it next time.</p>
    <button onclick="go(8)">Save</button>
    <button onclick="go(8)">Not now</button>
  </div>
  <div class="step" data-step="8" hidden>
    <h2>Add a profile photo</h2>
    <p>Add a profile photo so that your friends know it's you.</p>
    <button onclick="go(9)">Next</button>
    <button onclick="go(9)">Skip</button>
  </div>
</div>
<script>
  var resendCount = 0;
  function resendCode(){ resendCount++; window.__resend = resendCount; }
  function finish(){ window.location.href = "__FINISH__"; }
  function go(n){
    document.querySelectorAll('.step').forEach(function(e){ e.hidden = e.dataset.step != n; });
    window.__step = n;
  }
  function saveHandle(n){
    window.__handle = document.querySelector('input[name="username"]').value;
    go(n);
  }
  window.__step = 0;
  window.__resend = 0;
</script>
</body></html>""".replace("__FINISH__", "/?challenge=1" if BOT_AFTER_AGREE else "/?saved=1")

ACCOUNTS_CENTER_HTML = """<!doctype html>
<html><head><meta charset="utf-8"><title>Accounts Center</title>
<style>
  body{font-family:-apple-system,Segoe UI,Roboto,sans-serif;background:#111;margin:0;padding:40px;color:#fff}
  #dialog{position:fixed;inset:0;background:rgba(0,0,0,.6);display:none;align-items:center;justify-content:center}
  #dialog[data-open="1"]{display:flex}
  #dialog .box{background:#fff;color:#111;border-radius:18px;padding:26px;max-width:460px;width:92%}
  [role=button]{cursor:pointer;padding:10px 0;display:block}
  .primary{background:#0095f6;color:#fff;border-radius:10px;text-align:center;padding:14px;margin-top:18px}
  input{display:block;width:100%;padding:12px;margin:12px 0;border:1px solid #ccc;border-radius:10px;font-size:16px;box-sizing:border-box}
  .key{font-family:ui-monospace,monospace;font-size:18px;letter-spacing:2px}
</style></head>
<body>
<h1>Accounts Center</h1>
<div id="dialog" role="dialog" aria-modal="true" data-open="1"><div class="box" id="box"></div></div>
<script>
  var dlg = document.getElementById('dialog');
  var box = document.getElementById('box');
  window.__started = false;
  window.__method = false;
  window.__code = "";
  window.__on = false;
  function open(html){ box.innerHTML = html; dlg.setAttribute('data-open','1'); }
  function intro(){
    open('<h2>Set up extra protection for your Meta Account</h2>' +
      '<p>Add an extra login step for new devices.</p>' +
      '<div role="button" class="primary" onclick="started()">Get started</div>');
  }
  function started(){
    window.__started = true;
    open('<h2>Help protect your account</h2>' +
      '<p>Choose how to confirm that it\\'s you</p>' +
      '<div><b>Authentication app</b><div>Get a code from an app.</div></div>' +
      '<div role="button" class="primary" onclick="keyScreen()">Continue</div>');
  }
  function keyScreen(){
    window.__method = true;
    open('<h2>Get your code from your authentication app</h2>' +
      '<p>Scan this QR code or copy the key</p>' +
      '<p class="key">EHFT AKEF F5OO 5FR2</p>' +
      '<div role="button" onclick="codeScreen()">Enter code</div>');
  }
  function codeScreen(){
    open('<h2>Get your code from your authentication app</h2>' +
      '<p>Enter the 6-digit code generated by your authentication app.</p>' +
      '<input type="text" maxlength="6" placeholder="Enter code">' +
      '<div role="button" class="primary" onclick="submitCode()">Next</div>');
  }
  function submitCode(){
    window.__code = box.querySelector('input[maxlength="6"]').value;
    window.__on = true;
    open('<h2>Two-factor authentication is on</h2><div role="button" onclick="dlg.setAttribute(\\'data-open\\',\\'0\\')">Done</div>');
  }
  intro();
</script>
</body></html>"""

results = []


def check(name, ok, detail=""):
    results.append((name, ok, detail))
    print(("PASS  " if ok else "FAIL  ") + name + ((" :: " + detail) if detail else ""))
    return ok


def summarize():
    passed = sum(1 for _, ok, _ in results if ok)
    print("\n" + "=" * 60)
    print("RESULT: %d/%d checks passed" % (passed, len(results)))
    if passed != len(results):
        for name, ok, detail in results:
            if not ok:
                print("  - " + name + ((" " + detail) if detail else ""))
        return 1
    print("ALL CHECKS PASSED")
    return 0


async def main():
    async with async_playwright() as p:
        launch_opts = dict(
            headless=HEADLESS,
            viewport={"width": 1280, "height": 950},
            args=[
                f"--disable-extensions-except={EXT}",
                f"--load-extension={EXT}",
                "--no-first-run",
                "--no-default-browser-check",
            ],
            accept_downloads=True,
        )
        if HEADLESS:
            launch_opts["channel"] = "chromium"
        ctx = await p.chromium.launch_persistent_context(PROFILE, **launch_opts)

        async def ig_handler(route):
            url = route.request.url
            if "/accounts/signup" in url:
                await route.fulfill(status=200, content_type="text/html", body=SIGNUP_HTML)
            elif "saved=1" in url:
                await route.fulfill(status=200, content_type="text/html", body=POST_SIGNUP_HTML)
            elif "challenge=1" in url:
                await route.fulfill(status=200, content_type="text/html", body=CHALLENGE_HTML)
            else:
                await route.fulfill(status=200, content_type="text/html", body=HOME_HTML)

        await ctx.route("https://www.instagram.com/**", ig_handler)
        await ctx.route(
            "https://accountscenter.instagram.com/**",
            lambda route: route.fulfill(
                status=200, content_type="text/html", body=ACCOUNTS_CENTER_HTML
            ),
        )
        try:
            await ctx.grant_permissions(
                ["clipboard-read", "clipboard-write"],
                origin="https://accountscenter.instagram.com",
            )
        except Exception:
            pass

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
                ig_signup_email: 'test.box@outlook.com',
                ig_signup_name: 'Alex Morgan',
                ig_signup_user: 'my_custom_handle',
                ig_signup_pass: 'IgTest1234567',
                ig_signup_auto: false,
                ig_2fa: { mode: 'auto', secret: '', digits: 6, perAccount: {} },
                ig_mail_provider: 'custom'
            })"""
        )

        await page.goto("https://www.instagram.com/", wait_until="domcontentloaded")
        await page.wait_for_timeout(2000)
        await page.locator("#fab").click()
        await page.wait_for_timeout(400)
        await page.locator("#btn-create").click()
        await page.wait_for_timeout(1500)

        check("navigated to signup", "/accounts/signup" in page.url, page.url)

        code_visible = False
        for _ in range(40):
            if await page.locator("#codeinput").is_visible():
                code_visible = True
                break
            await page.wait_for_timeout(500)
        check("confirmation code box opened", code_visible)
        resend = await page.evaluate("() => window.__resend")
        check("resend clicked immediately", resend == 1, str(resend))
        if not BOT_AFTER_AGREE:
            await page.wait_for_timeout(21000)
            resend = await page.evaluate("() => window.__resend")
            check("still only one resend after 20s", resend == 1, str(resend))

        await page.locator("#codeinput").fill("123456")
        await page.locator("#codesubmit").click()

        if BOT_AFTER_AGREE:
            for _ in range(120):
                if "challenge=1" in page.url:
                    break
                await page.wait_for_timeout(500)
            check("reached bot page after Agree", "challenge=1" in page.url, page.url)
            await page.wait_for_timeout(5000)
            check("did not open Accounts Center", "accountscenter" not in page.url, page.url)
            state = await sw.evaluate(
                "() => new Promise((r) => chrome.storage.local.get(['ig_create_state'], (x) => r(x.ig_create_state || null)))"
            )
            check("create flow stopped", bool(state) and not state.get("active"), str(state))
            check("no page errors", not errors, "; ".join(errors[:3]))
            await ctx.close()
            return summarize()

        # The extension should leave the onboarding page for Accounts Center.
        navigated = False
        for _ in range(180):
            if "accountscenter.instagram.com" in page.url:
                navigated = True
                break
            await page.wait_for_timeout(500)
        check("auto-opened Accounts Center 2FA", navigated, page.url)

        on = False
        for _ in range(80):
            on = await page.evaluate("() => !!window.__on")
            if on:
                break
            await page.wait_for_timeout(500)
        check("2FA wizard finished", on)
        check("Get started clicked", await page.evaluate("() => !!window.__started"))
        check("authenticator app selected", await page.evaluate("() => !!window.__method"))
        code = await page.evaluate("() => window.__code || ''")
        check("generated code entered", len(code) in (6, 8), code)

        clip = ""
        try:
            clip = await page.evaluate("() => navigator.clipboard.readText()")
        except Exception as e:
            clip = "clipboard error: " + str(e)
        check("2FA key copied in grouped form", clip == GROUPED, clip)

        check("no page errors", not errors, "; ".join(errors[:3]))
        await ctx.close()
        return summarize()


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
