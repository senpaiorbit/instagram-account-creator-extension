#!/usr/bin/env python3
"""
End-to-end test of the Render-backend signup code flow.

Serves a mock Instagram signup wizard, then lets the extension drive it:

    backend preset -> email -> [bot Get code] -> password -> birthday -> full name
    -> username -> terms -> success

Verifies:
  * the backend preset starts the signup and fills the bot account email
  * the extension clicks the bot's real "📥 Get code" button
  * the bot code is filled into Instagram without a manual code box
  * password / birthday / name / username / terms are all filled and submitted
  * the final screen is reached and the account is reported as created

Run:  xvfb-run -a python3 test_create_account.py
"""

import asyncio
import json
import os
import sys

from playwright.async_api import async_playwright

EXT = os.path.dirname(os.path.abspath(__file__))
PROFILE = "/tmp/opencode/igext_backend_code_profile"
SHOT = os.path.join(EXT, "backend_code_test_final.png")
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
      <button id="noCodeBtn" onclick="openResendSheet()">I didn't receive the code</button>
      <div id="resendSheet" hidden>
        <div role="button" onclick="resendCode()">Resend confirmation code</div>
        <div role="button">Change email address</div>
        <div role="button">Confirm with mobile number</div>
      </div>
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
  var resendCount = 0;
  function openResendSheet(){
    setTimeout(function(){
      document.getElementById('resendSheet').hidden = false;
    }, 2000);
  }
  function resendCode(){
    resendCount++;
    window.__resend = resendCount;
    document.getElementById('resendSheet').hidden = true;
  }
  function go(n){
    document.querySelectorAll('.step').forEach(function(e){ e.hidden = e.dataset.step != n; });
    window.__step = n;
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

        bot = {"flows": [], "sent": [], "sessions": 0, "confirm": 0, "rate_limited": 0}
        BASE = "https://telegram-userbot-bridge-dhcr.onrender.com"

        async def bridge(route):
            req = route.request
            url = req.url
            if "/api/v1/sessions" in url and req.method == "POST" and url.split("?")[0].rstrip("/").endswith("/api/v1/sessions"):
                bot["sessions"] += 1
                await route.fulfill(status=201, content_type="application/json",
                                    body=json.dumps({"session_id": "s_code_%d" % bot["sessions"]}))
                return
            if "/flows/create-task" in url:
                body = json.loads(req.post_data or "{}")
                steps = body.get("steps") or [{}]
                labels = [step.get("label", "") for step in steps]
                label = labels[0]
                bot["flows"].append(label)
                low = label.lower()
                all_low = " ".join(labels).lower()
                if "start" in all_low or "create inst" in all_low:
                    out = {"status": "completed", "next_cursor": 1, "steps": [
                        {"action": "click", "label": label, "status": "done", "codes": [],
                         "message": {"text": "First name: Alex Morgan\nLogin: bot_handle\nPassword: BotPass123\nEmail: bot.box@outlook.com"}}],
                        "messages": []}
                elif "account registered" in low:
                    bot["confirm"] += 1
                    out = {"status": "completed", "next_cursor": 3, "steps": [
                        {"action": "click", "label": label, "status": "done", "codes": [],
                         "message": {"text": "✅ Your report has been received! Please wait."}}], "messages": []}
                elif "get code" in low:
                    if "📥" not in label:
                        out = {"status": "completed", "next_cursor": 2, "steps": [
                            {"action": "click", "label": label, "status": "skipped", "codes": []}], "messages": []}
                    elif bot["rate_limited"] == 0:
                        bot["rate_limited"] += 1
                        out = {"status": "completed", "next_cursor": 2, "steps": [
                            {"action": "click", "label": label, "status": "done", "codes": [],
                             "message": {"text": "⏳ You are making requests too often. Please wait 1 sec."}}], "messages": []}
                    else:
                        out = {"status": "completed", "next_cursor": 2, "steps": [
                            {"action": "click", "label": label, "status": "done", "codes": [],
                             "message": {"text": "123456"}}], "messages": []}
                else:
                    out = {"status": "completed", "next_cursor": 1, "steps": [], "messages": []}
                await route.fulfill(status=200, content_type="application/json", body=json.dumps(out))
                return
            if "/messages?" in url:
                after = int(url.split("after=")[1].split("&")[0])
                all_msgs = [{
                    "text": "Choose an action",
                    "direction": "in",
                    "sequence": 2,
                    "buttons": [["📥 Get code"], ["✅ Account registered"]],
                }]
                if bot["confirm"]:
                    all_msgs.append({
                        "text": "✅ Your report has been received! Please wait.",
                        "direction": "in",
                        "sequence": 3,
                        "buttons": [],
                    })
                msgs = [m for m in all_msgs if m["sequence"] > after]
                nxt = max((m["sequence"] for m in msgs), default=after)
                await route.fulfill(status=200, content_type="application/json",
                                    body=json.dumps({"messages": msgs, "next_cursor": nxt}))
                return
            if req.method == "POST" and url.endswith("/messages"):
                bot["sent"].append(json.loads(req.post_data or "{}").get("text", ""))
                await route.fulfill(status=201, content_type="application/json", body="{}")
                return
            if "/health" in url:
                await route.fulfill(status=200, content_type="application/json", body=json.dumps({"ok": True}))
                return
            await route.fulfill(status=200, content_type="application/json", body="{}")

        await ctx.route(BASE + "/**", bridge)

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
                ig_backend_url: 'https://telegram-userbot-bridge-dhcr.onrender.com',
                ig_backend_key: 'test-key',
                ig_backend_loop: false,
                ig_signup_auto: false
            })"""
        )

        await page.goto("https://www.instagram.com/", wait_until="domcontentloaded")
        await page.wait_for_timeout(2200)

        await page.locator("#fab").click()
        await page.wait_for_timeout(400)
        await page.locator("#backend-run").click()

        navigated = False
        for _ in range(90):
            if "/accounts/signup" in page.url:
                navigated = True
                break
            await page.wait_for_timeout(1000)
        check("backend preset opened the signup page", navigated, page.url)

        email = ""
        for _ in range(60):
            try:
                email = await page.locator('input[name="email"]').input_value()
            except Exception:
                email = ""
            if email:
                break
            await page.wait_for_timeout(500)
        check("bot account email filled", email == "bot.box@outlook.com", email)

        advanced = False
        for _ in range(90):
            try:
                step = await page.evaluate("() => window.__step")
            except Exception:
                step = 0
            if step and step >= 2:
                advanced = True
                break
            await page.wait_for_timeout(1000)
        check("bot code filled without a manual code box", advanced, "step=" + str(step))
        check("clicked the real 📥 Get code button", any("📥 Get code" in f for f in bot["flows"]), str(bot["flows"]))
        check("no skipped Get code click", not any(f == "Get code" for f in bot["flows"]), str(bot["flows"]))
        check("rate limit message waited and retried", bot["rate_limited"] == 1, str(bot["rate_limited"]))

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
        check("bot username fills the suggestion", handle == "bot_handle", str(handle))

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
