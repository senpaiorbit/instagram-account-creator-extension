#!/usr/bin/env python3
"""
End-to-end test of the extension's "Create account" flow.

Serves a mock Instagram signup wizard, then lets the extension drive it:

    email -> [code box] -> password -> birthday -> full name -> username -> terms -> success

Verifies:
  * the menu item starts the flow and navigates to the signup page
  * the email is filled and "Next" is clicked
  * the email-code box appears in the mod menu and accepts a 6-digit code
  * password / birthday / name / username / terms are all filled and submitted
  * the configured username is typed over Instagram's suggested handle
  * the final screen is reached and the account is reported as created

Run:  xvfb-run -a python3 test_create_account.py
"""

import asyncio
import os
import sys

from playwright.async_api import async_playwright

EXT = os.path.dirname(os.path.abspath(__file__))
PROFILE = "/tmp/opencode/igext_create_profile"
SHOT = os.path.join(EXT, "create_test_final.png")
HEADLESS = os.environ.get("IG_TEST_HEADLESS") == "1"
DELAY_EMAIL = os.environ.get("IG_TEST_DELAY_EMAIL") == "1"

HOME_HTML = """<!doctype html><html><head><title>Instagram</title></head>
<body><h1>Mock Instagram home</h1><p>not logged in</p></body></html>"""

SIGNUP_HTML = """<!doctype html>
<html><head><meta charset="utf-8"><title>Sign up • Instagram</title>
<style>
  body{font-family:-apple-system,Segoe UI,Roboto,sans-serif;background:#fafafa;margin:0;padding:40px}
  .card{background:#fff;border:1px solid #dbdbdb;border-radius:12px;padding:24px;max-width:420px;margin:0 auto}
  input{display:block;width:100%;padding:10px;margin:10px 0;border:1px solid #ccc;border-radius:8px;font-size:15px;box-sizing:border-box}
  button{padding:10px 18px;background:#0095f6;color:#fff;border:0;border-radius:8px;font-size:15px;cursor:pointer}
</style></head>
<body>
<div class="card">
  <div class="step" data-step="0">
    <h2>Enter your email</h2>
    <div id="emailSlot" style="display:none">
      <input name="email" type="email" placeholder="Email">
      <button onclick="go(1)">Next</button>
    </div>
    <script>
      if (__DELAY__) setTimeout(function(){ document.getElementById('emailSlot').style.display = 'block'; }, 2500);
      else document.getElementById('emailSlot').style.display = 'block';
    </script>
  </div>
  <div class="step" data-step="1" hidden>
    <h2>Enter confirmation code</h2>
    <p>We sent a 6-digit code to your email.</p>
    <input name="email_confirmation_code" inputmode="numeric" maxlength="6" placeholder="Confirmation code">
    <div id="resendRow">
      <button id="resendBtn" disabled onclick="resendCode()">Get a new code</button>
      <span id="resendTimer">We can send a new code in 0:02</span>
    </div>
    <button onclick="go(2)">Continue</button>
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
    <button onclick="go(7)">I agree</button>
  </div>
  <div class="step" data-step="7" hidden>
    <h2>You're all set! Welcome to Instagram.</h2>
  </div>
</div>
<script>
  var resendCount = 0, resendReady = false, resendTimer = null;
  function startResendCooldown(){
    var btn = document.getElementById('resendBtn');
    var timer = document.getElementById('resendTimer');
    resendReady = false;
    resendCount = 0;
    window.__resend = 0;
    btn.disabled = true;
    btn.style.display = 'none';
    var left = 2;
    timer.textContent = 'We can send a new code in 0:02';
    clearInterval(resendTimer);
    resendTimer = setInterval(function(){
      left--;
      if (left <= 0) {
        clearInterval(resendTimer);
        resendReady = true;
        timer.textContent = '';
        btn.style.display = 'inline-block';
        btn.disabled = false;
      } else {
        timer.textContent = 'We can send a new code in 0:0' + left;
      }
    }, 1000);
  }
  function resendCode(){
    if (!resendReady) return;
    resendCount++;
    window.__resend = resendCount;
    document.getElementById('resendTimer').textContent = 'Code sent';
  }
  function go(n){
    document.querySelectorAll('.step').forEach(function(e){ e.hidden = e.dataset.step != n; });
    window.__step = n;
    if (n === 1) startResendCooldown();
  }
  function saveHandle(n){
    window.__handle = document.querySelector('input[name="username"]').value;
    go(n);
  }
  window.__step = 0;
</script>
</body></html>""".replace("__DELAY__", "true" if DELAY_EMAIL else "false")

results = []


def check(name, ok, detail=""):
    results.append((name, ok, detail))
    print(("PASS  " if ok else "FAIL  ") + name + ((" :: " + detail) if detail else ""))
    return ok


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
        )
        if HEADLESS:
            launch_opts["channel"] = "chromium"
        ctx = await p.chromium.launch_persistent_context(PROFILE, **launch_opts)

        async def handler(route):
            if "/accounts/signup" in route.request.url:
                await route.fulfill(status=200, content_type="text/html", body=SIGNUP_HTML)
            else:
                await route.fulfill(status=200, content_type="text/html", body=HOME_HTML)

        await ctx.route("https://www.instagram.com/**", handler)

        page = await ctx.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))

        # seed the signup settings through the extension storage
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
                ig_signup_auto: false
            })"""
        )

        await page.goto("https://www.instagram.com/", wait_until="domcontentloaded")
        await page.wait_for_timeout(2200)

        # open menu -> Create account
        await page.locator("#fab").click()
        await page.wait_for_timeout(400)
        await page.locator("#btn-create").click()
        await page.wait_for_timeout(1500)

        # should navigate to the signup page
        check("navigated to signup", "/accounts/signup" in page.url, page.url)

        # wait for the code box to appear (flow reached the OTP step)
        code_visible = False
        for _ in range(60):
            if await page.locator("#codebox").is_visible():
                code_visible = True
                break
            await page.wait_for_timeout(1000)
        check("email code box appears", code_visible)
        resend = await page.evaluate("() => window.__resend")
        check("new code requested once after cooldown", resend == 1, str(resend))
        await page.screenshot(path=os.path.join(EXT, "create_test_1_codebox.png"))

        if code_visible:
            await page.locator("#codeinput").fill("123456")
            await page.locator("#codesubmit").click()
            await page.wait_for_timeout(1500)

        # wait for the final screen
        done = False
        for _ in range(90):
            body = (await page.locator("body").inner_text()).lower()
            if "you're all set" in body or "welcome to instagram" in body:
                done = True
                break
            await page.wait_for_timeout(1000)
        check("reached final signup screen", done)

        step = await page.evaluate("window.__step")
        check("wizard advanced through all steps", step == 7, "step=" + str(step))

        handle = await page.evaluate("window.__handle")
        check("custom username overrides the suggestion", handle == "my_custom_handle", str(handle))

        # the menu should report the created account (flow settles ~5s after terms)
        foot = ""
        for _ in range(30):
            if await page.locator("#panel").count():
                if not await page.locator("#panel").is_visible():
                    await page.locator("#fab").click()
                    await page.wait_for_timeout(400)
                foot = (await page.locator("#foot").inner_text()).replace("\n", " | ")
                if "Account created" in foot:
                    break
            await page.wait_for_timeout(1000)
        check("reports account created", "Account created" in foot, foot)

        await page.screenshot(path=os.path.join(SHOT))
        check("no page errors", not errors, "; ".join(errors[:3]))
        await ctx.close()

    return summarize()


def summarize():
    print("\n" + "=" * 60)
    passed = sum(1 for _, ok, _ in results if ok)
    total = len(results)
    print(f"RESULT: {passed}/{total} checks passed")
    if passed != total:
        for name, ok, detail in results:
            if not ok:
                print(f"  - {name} {detail}")
        return 1
    print("ALL CHECKS PASSED")
    return 0


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
