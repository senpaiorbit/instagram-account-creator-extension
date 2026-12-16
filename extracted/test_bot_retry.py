#!/usr/bin/env python3
"""
Verification-wall retry test.

The mock signup shows Instagram's "Confirm you're human" wall on the first two
visits and a normal wizard afterwards. The extension must, on every wall:

    wipe cookies / localStorage / IndexedDB / saved session
    mint a new address from the mail service
    start the signup again

and stop after the configured number of retries (5 by default, "1..20" in the
popup). The mail side is the same local Livewire server as test_mail_api.py.

Run:  xvfb-run -a python3 test_bot_retry.py
"""

import asyncio
import os
import sys
import tempfile

from playwright.async_api import async_playwright

import test_mail_api as mail_api

EXT = os.path.dirname(os.path.abspath(__file__))
PROFILE = "/tmp/opencode/igext_botretry_profile"
PROFILE2 = "/tmp/opencode/igext_botretry_profile2"
PROFILE3 = "/tmp/opencode/igext_botretry_profile3"
PROFILE4 = "/tmp/opencode/igext_botretry_profile4"

HOME_HTML = """<!doctype html><html><head><title>Instagram</title></head>
<body><h1>Mock Instagram home</h1></body></html>"""

PROBE = """<script>
  window.__probeSeen = localStorage.getItem('probe') || '';
  localStorage.setItem('probe', '1');
  document.cookie = 'probe=1; path=/';
</script>"""

WALL_HTML = (
    """<!doctype html><html><head><meta charset="utf-8"><title>Instagram</title>
<style>body{font-family:-apple-system,Segoe UI,Roboto,sans-serif;padding:40px}</style>
</head><body><div class="card">
<h2>Confirm you're human to use your profile</h2>
<p>Help us confirm you're human. This helps us keep Instagram safe.</p>
<button>Continue</button>
</div>"""
    + PROBE
    + """</body></html>"""
)

WIZARD_HTML = (
    """<!doctype html>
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
    <input name="email" type="email" placeholder="Email">
    <button onclick="saveEmail(1)">Next</button>
  </div>
  <div class="step" data-step="1" hidden>
    <h2>Enter confirmation code</h2>
    <input name="email_confirmation_code" inputmode="numeric" maxlength="6" placeholder="Confirmation code">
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
    <button onclick="go(7)">I agree</button>
  </div>
  <div class="step" data-step="7" hidden>
    <h2>You're all set! Welcome to Instagram.</h2>
  </div>
</div>
<script>
  window.__step = 0;
  function go(n){
    document.querySelectorAll('.step').forEach(function(e){ e.hidden = e.dataset.step != n; });
    window.__step = n;
  }
  function saveEmail(n){
    window.__email = document.querySelector('input[name="email"]').value;
    go(n);
  }
  function saveHandle(n){
    window.__handle = document.querySelector('input[name="username"]').value;
    go(n);
  }
</script>"""
    + PROBE
    + """</body></html>"""
)

STATE = {"visits": 0, "always_wall": False, "wall_visits": 0, "creates": 0}

results = []


def check(name, ok, detail=""):
    results.append((name, ok, detail))
    print(("PASS  " if ok else "FAIL  ") + name + ((" :: " + detail) if detail else ""))
    return ok


async def handler(route):
    url = route.request.url
    if "/accounts/signup" in url:
        STATE["visits"] += 1
        wall = STATE["always_wall"] or STATE["visits"] <= (STATE["wall_visits"] or 2)
        await route.fulfill(
            status=200,
            content_type="text/html",
            body=WALL_HTML if wall else WIZARD_HTML,
            headers={"Set-Cookie": "sessionid=mock%d; Path=/" % STATE["visits"]},
        )
    else:
        await route.fulfill(status=200, content_type="text/html", body=HOME_HTML)


async def scenario_retry_then_success(p, httpd):
    """Wall on visits 1-2, wizard on visit 3, retry budget 5."""
    STATE.update({"visits": 0, "always_wall": False, "wall_visits": 2, "creates": 0})
    mail_api.STATE["calls"] = []

    ctx = await p.chromium.launch_persistent_context(
        PROFILE,
        headless=os.environ.get("IG_TEST_HEADLESS") == "1",
        channel="chromium" if os.environ.get("IG_TEST_HEADLESS") == "1" else None,
        viewport={"width": 1280, "height": 950},
        args=[
            f"--disable-extensions-except={EXT}",
            f"--load-extension={EXT}",
            "--no-first-run",
            "--no-default-browser-check",
            "--ignore-certificate-errors",
            f"--host-resolver-rules=MAP instatempmail.com 127.0.0.1:{mail_api.PORT}",
        ],
    )
    await ctx.route("https://www.instagram.com/**", handler)

    page = await ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))

    sw = ctx.service_workers[0] if ctx.service_workers else None
    if not sw:
        check("service worker", False)
        await ctx.close()
        return

    await sw.evaluate(
        """() => chrome.storage.local.set({
            ig_signup_email: '',
            ig_signup_name: 'Alex Morgan',
            ig_signup_user: 'retry_handle',
            ig_signup_pass: 'IgTest1234567',
            ig_signup_auto: true,
            ig_create_retries: 5,
            ig_mail_provider: 'instatempmail',
            ig_mail_box: null,
            ig_mail_inbox: null,
            savedSession: { cookies: [{ name: 'stale' }] }
        })"""
    )

    await page.goto("https://www.instagram.com/", wait_until="domcontentloaded")
    await page.wait_for_timeout(2000)
    await page.locator("#fab").click()
    await page.wait_for_timeout(400)
    await page.locator("#btn-create").click()

    # visit 1 = wall
    wall = False
    for _ in range(40):
        if "/accounts/signup" in page.url:
            body = (await page.locator("body").inner_text()).lower()
            if "confirm you" in body:
                wall = True
                break
        await page.wait_for_timeout(500)
    check("verification wall shown on the first attempt", wall, page.url)

    # the saved session must be dropped by the wipe
    gone = False
    for _ in range(40):
        left = await sw.evaluate("() => chrome.storage.local.get(['savedSession'])")
        if not left.get("savedSession"):
            gone = True
            break
        await page.wait_for_timeout(250)
    check("saved session wiped", gone)

    # ... and a second address minted for the retry
    minted = False
    for _ in range(60):
        if mail_api.STATE["calls"].count("create") >= 2:
            minted = True
            break
        await page.wait_for_timeout(500)
    check("a new address is minted for the retry", minted, str(mail_api.STATE["calls"]))

    # retries end on visit 3 with the wizard
    done = False
    for _ in range(120):
        body = ""
        try:
            body = (await page.locator("body").inner_text()).lower()
        except Exception:
            pass
        if "you're all set" in body or "welcome to instagram" in body:
            done = True
            break
        await page.wait_for_timeout(1000)
    check("wizard finishes after the retries", done, page.url)
    check("three signup visits in total", STATE["visits"] == 3, "visits=" + str(STATE["visits"]))

    handle = await page.evaluate("window.__handle || ''")
    check("created with the configured username", handle == "retry_handle", str(handle))

    probe = await page.evaluate("window.__probeSeen")
    check("localStorage wiped between attempts", probe == "", repr(probe))

    state = await sw.evaluate("() => chrome.storage.local.get(['ig_create_state'])")
    attempts = (state.get("ig_create_state") or {}).get("attempts")
    check("attempts recorded", attempts == 2, str(attempts))

    logs = await sw.evaluate("() => (typeof logs !== 'undefined' ? logs : []).map((l) => l.text || l)")
    joined = "\n".join(str(x) for x in logs)
    check("wipe logged", "wiped cookies" in joined, joined[-160:])
    check("no page errors", not errors, "; ".join(errors[:3]))

    await ctx.close()


async def scenario_gives_up(p, httpd):
    """Always wall + retry budget 2 -> stop after 3 attempts."""
    STATE.update({"visits": 0, "always_wall": True, "wall_visits": 0, "creates": 0})
    mail_api.STATE["calls"] = []

    ctx = await p.chromium.launch_persistent_context(
        PROFILE2,
        headless=os.environ.get("IG_TEST_HEADLESS") == "1",
        channel="chromium" if os.environ.get("IG_TEST_HEADLESS") == "1" else None,
        viewport={"width": 1280, "height": 950},
        args=[
            f"--disable-extensions-except={EXT}",
            f"--load-extension={EXT}",
            "--no-first-run",
            "--no-default-browser-check",
            "--ignore-certificate-errors",
            f"--host-resolver-rules=MAP instatempmail.com 127.0.0.1:{mail_api.PORT}",
        ],
    )
    await ctx.route("https://www.instagram.com/**", handler)

    page = await ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))

    sw = ctx.service_workers[0] if ctx.service_workers else None
    if not sw:
        check("service worker (give-up)", False)
        await ctx.close()
        return

    await sw.evaluate(
        """() => chrome.storage.local.set({
            ig_signup_email: '',
            ig_signup_name: 'Alex Morgan',
            ig_signup_user: '',
            ig_signup_pass: 'IgTest1234567',
            ig_signup_auto: true,
            ig_create_retries: 2,
            ig_mail_provider: 'instatempmail',
            ig_mail_box: null,
            ig_mail_inbox: null
        })"""
    )

    await page.goto("https://www.instagram.com/", wait_until="domcontentloaded")
    await page.wait_for_timeout(2000)
    await page.locator("#fab").click()
    await page.wait_for_timeout(400)
    await page.locator("#btn-create").click()

    stopped = False
    for _ in range(120):
        st = await sw.evaluate("() => chrome.storage.local.get(['ig_create_state'])")
        cur = st.get("ig_create_state") or {}
        if cur.get("active") is False and (cur.get("attempts") or 0) >= 3:
            stopped = True
            break
        await page.wait_for_timeout(1000)
    check("stops after the configured retries", stopped, str(STATE["visits"]))
    check("stopped on the third wall", STATE["visits"] == 3, "visits=" + str(STATE["visits"]))
    check("no page errors (give-up)", not errors, "; ".join(errors[:3]))

    await ctx.close()


async def scenario_pause_mode(p, httpd):
    """Wall + ig_wall_mode=pause: no wipe, no new mail, resumes after the human solves it."""
    STATE.update({"visits": 0, "always_wall": False, "wall_visits": 1, "creates": 0})
    mail_api.STATE["calls"] = []

    ctx = await p.chromium.launch_persistent_context(
        PROFILE3,
        headless=os.environ.get("IG_TEST_HEADLESS") == "1",
        channel="chromium" if os.environ.get("IG_TEST_HEADLESS") == "1" else None,
        viewport={"width": 1280, "height": 950},
        args=[
            f"--disable-extensions-except={EXT}",
            f"--load-extension={EXT}",
            "--no-first-run",
            "--no-default-browser-check",
            "--ignore-certificate-errors",
            f"--host-resolver-rules=MAP instatempmail.com 127.0.0.1:{mail_api.PORT}",
        ],
    )
    await ctx.route("https://www.instagram.com/**", handler)

    page = await ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))

    sw = ctx.service_workers[0] if ctx.service_workers else None
    if not sw:
        check("service worker (pause mode)", False)
        await ctx.close()
        return

    await sw.evaluate(
        """() => chrome.storage.local.set({
            ig_signup_email: '',
            ig_signup_name: 'Alex Morgan',
            ig_signup_user: 'paused_handle',
            ig_signup_pass: 'IgTest1234567',
            ig_signup_auto: true,
            ig_wall_mode: 'pause',
            ig_mail_provider: 'instatempmail',
            ig_mail_box: null,
            ig_mail_inbox: null,
            savedSession: { cookies: [{ name: 'keep-me' }] }
        })"""
    )

    await page.goto("https://www.instagram.com/", wait_until="domcontentloaded")
    await page.wait_for_timeout(2000)
    await page.locator("#fab").click()
    await page.wait_for_timeout(400)
    await page.locator("#btn-create").click()

    paused = False
    for _ in range(60):
        st = await sw.evaluate("() => chrome.storage.local.get(['ig_create_state'])")
        cur = st.get("ig_create_state") or {}
        if cur.get("paused") is True:
            paused = True
            break
        await page.wait_for_timeout(500)
    check("pause mode parks the flow", paused)

    kept = await sw.evaluate("() => chrome.storage.local.get(['savedSession'])")
    check("pause mode keeps the session", bool(kept.get("savedSession")))
    check("pause mode mints no extra address", mail_api.STATE["calls"].count("create") == 1,
          str(mail_api.STATE["calls"]))

    foot = ""
    for _ in range(10):
        try:
            foot = (await page.locator("#foot").inner_text()).replace("\n", " | ")
        except Exception:
            foot = ""
        if "Verification" in foot:
            break
        await page.wait_for_timeout(500)
    check("menu says verification is required", "Verification" in foot, foot)

    # the human solves the wall -> Instagram lands back on the signup page
    await page.goto("https://www.instagram.com/accounts/signup/email/", wait_until="domcontentloaded")

    done = False
    for _ in range(120):
        body = ""
        try:
            body = (await page.locator("body").inner_text()).lower()
        except Exception:
            pass
        if "you're all set" in body or "welcome to instagram" in body:
            done = True
            break
        await page.wait_for_timeout(1000)
    check("wizard resumes after the human solves it", done, page.url)

    handle = await page.evaluate("window.__handle || ''")
    check("paused run keeps the username", handle == "paused_handle", str(handle))
    check("no page errors (pause mode)", not errors, "; ".join(errors[:3]))
    await ctx.close()


async def scenario_cooldown(p, httpd):
    """A finished signup blocks the next one for the configured cooldown; Stop cancels it."""
    STATE.update({"visits": 0, "always_wall": False, "wall_visits": 0, "creates": 0})
    mail_api.STATE["calls"] = []

    ctx = await p.chromium.launch_persistent_context(
        PROFILE4,
        headless=os.environ.get("IG_TEST_HEADLESS") == "1",
        channel="chromium" if os.environ.get("IG_TEST_HEADLESS") == "1" else None,
        viewport={"width": 1280, "height": 950},
        args=[
            f"--disable-extensions-except={EXT}",
            f"--load-extension={EXT}",
            "--no-first-run",
            "--no-default-browser-check",
            "--ignore-certificate-errors",
            f"--host-resolver-rules=MAP instatempmail.com 127.0.0.1:{mail_api.PORT}",
        ],
    )
    await ctx.route("https://www.instagram.com/**", handler)

    page = await ctx.new_page()
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))

    sw = ctx.service_workers[0] if ctx.service_workers else None
    if not sw:
        check("service worker (cooldown)", False)
        await ctx.close()
        return

    await sw.evaluate(
        """async () => {
            await chrome.storage.local.set({
                ig_signup_email: '',
                ig_signup_name: 'Alex Morgan',
                ig_signup_user: '',
                ig_signup_pass: 'IgTest1234567',
                ig_signup_auto: true,
                ig_cooldown_min: 0.5,
                ig_mail_provider: 'instatempmail',
                ig_mail_box: null,
                ig_mail_inbox: null,
                ig_create_state: { finishedAt: Date.now(), active: false }
            });
        }"""
    )

    await page.goto("https://www.instagram.com/", wait_until="domcontentloaded")
    await page.wait_for_timeout(2000)
    await page.locator("#fab").click()
    await page.wait_for_timeout(400)
    await page.locator("#btn-create").click()

    foot = ""
    seen = False
    for _ in range(20):
        try:
            foot = (await page.locator("#foot").inner_text()).replace("\n", " | ")
        except Exception:
            foot = ""
        if "Cooldown" in foot:
            seen = True
            break
        await page.wait_for_timeout(400)
    check("cooldown is announced", seen, foot)
    check("cooldown holds the signup", STATE["visits"] == 0, "visits=" + str(STATE["visits"]))

    await page.locator("#btn-stop").click()
    cancelled = False
    for _ in range(20):
        logs = await sw.evaluate("() => (typeof logs !== 'undefined' ? logs : []).map((l) => l.text || l)")
        if any("cooldown cancelled" in str(x) for x in logs):
            cancelled = True
            break
        await page.wait_for_timeout(300)
    check("Stop cancels the cooldown", cancelled)
    check("no page errors (cooldown)", not errors, "; ".join(errors[:3]))
    await ctx.close()


async def main():
    mail_api.PORT = 8446
    mail_api.STATE["email"] = ""
    mail_api.STATE["calls"] = []

    certdir = tempfile.mkdtemp()
    httpd = mail_api.start_server(certdir)

    async with async_playwright() as p:
        await scenario_retry_then_success(p, httpd)
        await scenario_gives_up(p, httpd)
        await scenario_pause_mode(p, httpd)
        await scenario_cooldown(p, httpd)

    httpd.shutdown()
    return summarize()


def summarize():
    print("\n" + "=" * 60)
    passed = sum(1 for _, ok, _ in results if ok)
    total = len(results)
    print("RESULT: %d/%d checks passed" % (passed, total))
    if passed != total:
        print("FAILED:")
        for name, ok, detail in results:
            if not ok:
                print("  - " + name + ((" " + detail) if detail else ""))
        return 1
    print("ALL CHECKS PASSED")
    return 0


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
