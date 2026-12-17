#!/usr/bin/env python3
"""
End-to-end test for the Accounts Center 2FA setup wizard and the JSON export.

The mock reproduces the real Accounts Center flow, starting with 2FA already on:

    "Your two-factor authentication is set up"
      -> Manage authentication
      -> Authentication app -> My Authentication App -> Remove -> confirm
      -> "Two-factor authentication is off"
      -> Add -> name the device -> key + code box -> Next
      -> "Two-factor authentication is on"

The extension must turn the existing authenticator off first, then add a fresh
one, read the key, enter the generated code, and download `{username}.json`.

Run:  xvfb-run -a python3 test_2fa_setup.py
"""

import asyncio
import base64
import hashlib
import hmac
import json
import os
import struct
import sys
import time

from playwright.async_api import async_playwright

EXT = os.path.dirname(os.path.abspath(__file__))
PROFILE = "/tmp/opencode/igext_2fasetup_profile"
HEADLESS = os.environ.get("IG_TEST_HEADLESS") == "1"
SECRET = "EHFTAKEFF5OO5FR2"
USERNAME = "alex4646034"
PASSWORD = "pass-alex-123"

HOME_HTML = """<!doctype html><html><head><title>Instagram</title></head>
<body><h1>Mock Instagram home</h1></body></html>"""

ACCOUNTS_CENTER_HTML = """<!doctype html>
<html><head><meta charset="utf-8"><title>Two-factor authentication</title>
<style>
  body{font-family:-apple-system,Segoe UI,Roboto,sans-serif;background:#fafafa;margin:0;padding:40px}
  .card{background:#fff;border:1px solid #dbdbdb;border-radius:12px;padding:24px;max-width:460px;margin:0 auto}
  [role=button]{cursor:pointer;padding:10px 0;display:block}
  input{display:block;width:100%;padding:10px;margin:10px 0;border:1px solid #ccc;border-radius:8px;font-size:15px;box-sizing:border-box}
  .key{font-family:ui-monospace,monospace;font-size:17px;letter-spacing:2px}
  #dialog{position:fixed;inset:0;background:rgba(0,0,0,.5);display:none;align-items:center;justify-content:center}
  #dialog[data-open="1"]{display:flex}
  #dialog .box{background:#fff;border-radius:12px;padding:24px;max-width:440px;width:90%}
</style></head>
<body>
<div class="card">
  <h1>Two factor</h1>
  <p id="status">Your two-factor authentication is set up</p>
  <div role="button" id="manage">Manage authentication</div>
</div>
<div id="dialog" role="dialog" aria-modal="true"><div class="box" id="box"></div></div>
<script>
  var on = true;
  var dlg = document.getElementById('dialog');
  var box = document.getElementById('box');
  window.__removed = false;
  window.__code = "";
  window.__reauth_shown = false;
  window.__reauth_code = "";
  window.__reauth_ok = false;

  function renderStatus(){
    document.getElementById('status').textContent = on
      ? 'Your two-factor authentication is set up'
      : 'Two-factor authentication is off';
  }
  function open(html){
    box.innerHTML = html;
    dlg.setAttribute('data-open', '1');
  }
  function close(){
    dlg.setAttribute('data-open', '0');
    box.innerHTML = '';
  }

  document.getElementById('manage').onclick = function(){
    open(
      '<h2>How you get login codes</h2>' +
      '<p>' + (on ? 'Two-factor authentication is on' : 'Two-factor authentication is off') + '</p>' +
      '<div role="button" onclick="authApp()"><span>Authentication app</span>' +
      '<div>Recommended • You\\'ll get a login code from your authentication app.</div></div>'
    );
  };

  function authApp(){
    open(
      '<h2>Authentication app</h2>' +
      (on ? '<div role="button" onclick="appDetail()">My Authentication App</div>' : '') +
      '<div role="button" onclick="addDevice()">Add</div>'
    );
  }

  function appDetail(){
    open(
      '<h2>Edit My Authentication App</h2>' +
      '<div role="button" onclick="removeConfirm()">Remove</div>' +
      '<div role="button">Rename</div>'
    );
  }

  function removeConfirm(){
    open(
      '<h2>Removing this application app will turn off two-factor authentication</h2>' +
      '<div role="button" onclick="startReauth()">Remove</div>' +
      '<div role="button" onclick="authApp()">Cancel</div>'
    );
  }

  function startReauth(){
    window.__reauth_shown = true;
    open(
      '<h2>Two Step Verification</h2>' +
      '<p>Check your email</p>' +
      '<p>Enter the code we sent to a***@example.com</p>' +
      '<input type="text" autocomplete="off">' +
      '<div role="button" onclick="checkReauth()">Continue</div>'
    );
  }

  function checkReauth(){
    window.__reauth_code = box.querySelector('input[type="text"]').value;
    if (window.__reauth_code === '123456') {
      window.__reauth_ok = true;
      doRemove();
    } else {
      open(
        '<h2>Two Step Verification</h2>' +
        '<p>Check your email</p>' +
        '<p>Enter the code we sent to a***@example.com</p>' +
        '<input type="text" autocomplete="off">' +
        '<div role="button" onclick="checkReauth()">Continue</div>'
      );
    }
  }

  function doRemove(){
    on = false;
    window.__removed = true;
    renderStatus();
    authApp();
  }

  function addDevice(){
    open(
      '<h2>Connect device</h2><p>Name this device.</p>' +
      '<input type="text" placeholder="Name">' +
      '<div role="button" onclick="keyScreen()">Next</div>'
    );
  }

  function keyScreen(){
    open(
      '<h2>Instructions for setup</h2>' +
      '<p>Scan this barcode/QR code or copy the key</p>' +
      '<p class="key">EHFT AKEF F5OO 5FR2</p>' +
      '<div role="button" onclick="codeScreen()">Enter code</div>'
    );
  }

  function codeScreen(){
    open(
      '<h2>Get your code from your authentication app</h2>' +
      '<input type="text" maxlength="6">' +
      '<div role="button" onclick="submitCode()">Next</div>'
    );
  }

  function submitCode(){
    window.__code = box.querySelector('input[maxlength="6"]').value;
    on = true;
    renderStatus();
    open('<h2>Two-factor authentication is on</h2><div role="button" onclick="close()">Done</div>');
  }
</script>
</body></html>"""

results = []


def check(name, ok, detail=""):
    results.append((name, ok, detail))
    print(("PASS  " if ok else "FAIL  ") + name + ((" :: " + detail) if detail else ""))
    return ok


def totp(secret, at=None, digits=6, period=30):
    key = base64.b32decode(secret.upper() + "=" * ((8 - len(secret) % 8) % 8))
    counter = int((at if at is not None else time.time()) // period)
    digest = hmac.new(key, struct.pack(">Q", counter), hashlib.sha1).digest()
    offset = digest[-1] & 0x0F
    value = struct.unpack(">I", digest[offset:offset + 4])[0] & 0x7FFFFFFF
    return str(value % (10 ** digits)).zfill(digits)


def expected_codes():
    now = time.time()
    return {totp(SECRET, now - 30), totp(SECRET, now), totp(SECRET, now + 30)}


def summarize():
    passed = sum(1 for _, ok, _ in results if ok)
    print("\n" + "=" * 60)
    print("RESULT: %d/%d checks passed" % (passed, len(results)))
    if passed != len(results):
        print("FAILED:")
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

        async def instagram_handler(route):
            await route.fulfill(status=200, content_type="text/html", body=HOME_HTML)

        async def accounts_center_handler(route):
            await route.fulfill(status=200, content_type="text/html", body=ACCOUNTS_CENTER_HTML)

        await ctx.route("https://www.instagram.com/**", instagram_handler)
        await ctx.route("https://accountscenter.instagram.com/**", accounts_center_handler)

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

        for origin in ("https://accountscenter.instagram.com", "https://www.instagram.com"):
            try:
                await ctx.grant_permissions(
                    ["clipboard-read", "clipboard-write"],
                    origin=origin,
                )
            except Exception:
                pass
        # Playwright's headless extension cookie store does not expose
        # ctx.add_cookies to chrome.cookies, so provide the cookie list here.
        await sw.evaluate(
            """() => {
                const fake = [
                    {name: 'datr', value: 'test-datr', domain: '.instagram.com', path: '/', secure: true},
                    {name: 'ig_did', value: 'test-ig-did', domain: '.instagram.com', path: '/', secure: true},
                    {name: 'mid', value: 'test-mid', domain: '.instagram.com', path: '/', secure: true},
                    {name: 'csrftoken', value: 'test-csrf', domain: '.instagram.com', path: '/', secure: true},
                    {name: 'ds_user_id', value: '12345', domain: '.instagram.com', path: '/', secure: true},
                    {name: 'sessionid', value: '12345%3Atest-session', domain: '.instagram.com', path: '/', secure: true, httpOnly: true},
                    {name: 'rur', value: 'test-rur', domain: '.instagram.com', path: '/', secure: true},
                ];
                try { chrome.cookies.getAll = async () => fake; } catch (e) {}
            }"""
        )

        await sw.evaluate(
            """() => chrome.storage.local.set({
                ig_username: 'alex4646034',
                ig_password: 'pass-alex-123',
                ig_signup_name: 'Alex Morgan',
                ig_2fa: { mode: 'auto', secret: '', perAccount: {} },
                ig_mail_provider: 'custom'
            })"""
        )

        await page.goto("https://www.instagram.com/", wait_until="domcontentloaded")
        await page.wait_for_timeout(2000)
        await page.locator("#fab").click()
        await page.wait_for_timeout(400)
        await page.locator("#totp-auto").click()

        on_page = False
        for _ in range(40):
            if "accountscenter.instagram.com/password_and_security/two_factor" in page.url:
                on_page = True
                break
            await page.wait_for_timeout(500)
        check("wizard opened Accounts Center 2FA settings", on_page, page.url)

        reauth_seen = False
        for _ in range(80):
            try:
                reauth_seen = await page.evaluate("() => window.__reauth_shown === true")
            except Exception:
                reauth_seen = False
            if reauth_seen:
                break
            await page.wait_for_timeout(500)
        check("email reauth challenge detected", reauth_seen)

        filled = False
        for _ in range(60):
            try:
                if await page.locator("#codebox").is_visible():
                    await page.locator("#codeinput").fill("123456")
                    await page.locator("#codesubmit").click()
                    filled = True
                    break
            except Exception:
                pass
            await page.wait_for_timeout(500)
        check("verification code entered in the menu", filled)

        reauth_code = ""
        for _ in range(40):
            try:
                reauth_code = await page.evaluate("() => window.__reauth_code || ''")
            except Exception:
                reauth_code = ""
            if reauth_code:
                break
            await page.wait_for_timeout(500)
        check("verification code submitted to Instagram", reauth_code == "123456", reauth_code)

        removed = False
        for _ in range(80):
            try:
                removed = await page.evaluate("() => window.__removed === true")
            except Exception:
                removed = False
            if removed:
                break
            await page.wait_for_timeout(500)
        check("existing authenticator was turned off first", removed)

        saved_secret = ""
        for _ in range(80):
            saved_secret = await sw.evaluate(
                """async () => {
                    const r = await chrome.storage.local.get(['ig_2fa']);
                    const two = r.ig_2fa || {};
                    return (two.perAccount || {}).alex4646034 || '';
                }"""
            )
            if saved_secret:
                break
            await page.wait_for_timeout(500)
        check("fresh authenticator key captured from the page", saved_secret == SECRET, saved_secret)

        code_used = ""
        for _ in range(60):
            try:
                code_used = await page.evaluate("() => window.__code || ''")
            except Exception:
                code_used = ""
            if code_used:
                break
            await page.wait_for_timeout(500)
        check("generated code entered in the wizard", code_used in expected_codes(), code_used)

        finished = False
        for _ in range(60):
            try:
                body_text = await page.evaluate("() => document.body.innerText")
            except Exception:
                body_text = ""
            if "is on" in body_text:
                finished = True
                break
            await page.wait_for_timeout(500)
        check("wizard confirmed 2FA is on", finished)

        clip = ""
        for _ in range(60):
            clip = await page.evaluate("() => navigator.clipboard.readText()")
            if "sessionid=" in clip:
                break
            await page.wait_for_timeout(500)
        check("Instagram cookie copied", "sessionid=" in clip and "datr=" in clip, clip[:240])
        check("cookie includes the signed-in user", "ds_user_id=12345" in clip, clip[:240])
        check("cookie keeps httpOnly session", "sessionid=12345%3Atest-session" in clip, clip[:240])

        check("no page errors", not errors, "; ".join(errors[:3]))
        await ctx.close()
        return summarize()


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
