#!/usr/bin/env python3
"""
End-to-end test for the temp-mail picker + automatic code filling.

A local HTTPS server pretends to be instatempmail.com (mapped with
--host-resolver-rules, because Chrome tabs opened by the service worker are not
intercepted by Playwright routes). It serves an inbox holding one Instagram
mail with the code 654321, and a "Create a Random Email" button that swaps the
address — exactly what the extension expects from the real site.

Then the extension runs "Create account" with the automatic mail service:

    fresh address -> signup email filled -> code 654321 read from the inbox
    -> filled with no user input -> wizard finished

Run:  xvfb-run -a python3 test_mail_autofill.py
"""

import asyncio
import os
import ssl
import subprocess
import sys
import tempfile
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from playwright.async_api import async_playwright

EXT = os.path.dirname(os.path.abspath(__file__))
PROFILE = "/tmp/opencode/igext_mail_profile"
SHOT = os.path.join(EXT, "mail_test_final.png")
PORT = 8443
FIRST_ADDRESS = "tiger123@mailbox.test"

HOME_HTML = """<!doctype html><html><head><title>Instagram</title></head>
<body><h1>Mock Instagram home</h1></body></html>"""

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
    <input name="email" type="email" placeholder="Email">
    <button onclick="go(1)">Next</button>
  </div>
  <div class="step" data-step="1" hidden>
    <h2>Enter confirmation code</h2>
    <p>We sent a 6-digit code to your email.</p>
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
    <button onclick="go(6)">Next</button>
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
  function go(n){
    document.querySelectorAll('.step').forEach(function(e){ e.hidden = e.dataset.step != n; });
    window.__step = n;
  }
  window.__step = 0;
</script>
</body></html>"""

MAIL_HTML = """<!doctype html>
<html><head><meta charset="utf-8"><title>Instagram Temp Mail</title>
<style>
  body{font-family:-apple-system,Segoe UI,Roboto,sans-serif;margin:0;padding:24px;background:#fff}
  .nova-inbox{border:1px solid #ddd;border-radius:12px;max-width:720px;margin:24px auto 0}
  .nova-row{display:grid;grid-template-columns:200px 1fr auto;gap:12px;padding:14px 18px;cursor:pointer}
  .nova-row-from b{display:block}
  .nova-row-time{color:#888}
</style></head>
<body>
<div class="nova-inbox">
  <div class="nova-row" wire:key="msg-1">
    <div class="nova-row-from"><b>Instagram</b><small>security@mail.instagram.com</small></div>
    <div class="nova-row-subject">654321 is your Instagram code</div>
    <div class="nova-row-time">now</div>
  </div>
</div>
<input id="random" type="button" value="Create a Random Email" onclick="newAddr()">
<script id="cfg">const email = '__ADDR__';</script>
<script>
  function newAddr(){
    var tag = document.getElementById('cfg');
    var animals = ["tiger", "panda", "wolf", "bear", "lynx", "otter"];
    var animal = animals[Math.floor(Math.random() * animals.length)];
    var digits = String(100 + Math.floor(Math.random() * 900));
    tag.textContent = "const email = '" + animal + digits + "@mailbox.test';";
  }
</script>
</body></html>""".replace("__ADDR__", FIRST_ADDRESS)


class MailHandler(BaseHTTPRequestHandler):
    def do_GET(self):
        body = MAIL_HTML.encode()
        self.send_response(200)
        self.send_header("Content-Type", "text/html; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *args):
        pass


def start_mock_mail_server(certdir):
    cert = os.path.join(certdir, "cert.pem")
    key = os.path.join(certdir, "key.pem")
    subprocess.run(
        [
            "openssl", "req", "-x509", "-newkey", "rsa:2048", "-nodes",
            "-keyout", key, "-out", cert, "-days", "2",
            "-subj", "/CN=instatempmail.com",
            "-addext", "subjectAltName=DNS:instatempmail.com",
        ],
        check=True,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    httpd = ThreadingHTTPServer(("127.0.0.1", PORT), MailHandler)
    context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    context.load_cert_chain(cert, key)
    httpd.socket = context.wrap_socket(httpd.socket, server_side=True)
    thread = threading.Thread(target=httpd.serve_forever, daemon=True)
    thread.start()
    return httpd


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
        print("FAILED:")
        for name, ok, detail in results:
            if not ok:
                print("  - " + name + ((" " + detail) if detail else ""))
        return 1
    print("ALL CHECKS PASSED")
    return 0


async def main():
    certdir = tempfile.mkdtemp()
    httpd = start_mock_mail_server(certdir)

    async with async_playwright() as p:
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
                f"--host-resolver-rules=MAP instatempmail.com 127.0.0.1:{PORT}",
            ],
        )

        async def handler(route):
            url = route.request.url
            if "/accounts/signup" in url:
                await route.fulfill(status=200, content_type="text/html", body=SIGNUP_HTML)
            else:
                await route.fulfill(status=200, content_type="text/html", body=HOME_HTML)

        await ctx.route("https://www.instagram.com/**", handler)

        page = await ctx.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))

        sw = ctx.service_workers[0] if ctx.service_workers else None
        if not sw:
            check("service worker", False)
            await ctx.close()
            httpd.shutdown()
            return summarize()

        await sw.evaluate(
            """() => chrome.storage.local.set({
                ig_signup_email: '',
                ig_signup_name: 'Alex Morgan',
                ig_signup_user: '',
                ig_signup_pass: 'IgTest1234567',
                ig_signup_auto: true,
                ig_mail_provider: 'instatempmail',
                ig_mail_box: null,
                ig_mail_inbox: null
            })"""
        )

        await page.goto("https://www.instagram.com/", wait_until="domcontentloaded")
        await page.wait_for_timeout(2200)

        await page.locator("#fab").click()
        await page.wait_for_timeout(400)

        pill = (await page.locator("#mail-pill").inner_text()).strip()
        check("menu shows the mail service as AUTO", pill.upper() == "AUTO", pill)

        await page.locator("#btn-create").click()

        signed_up = False
        for _ in range(60):
            if "/accounts/signup" in page.url:
                signed_up = True
                break
            await page.wait_for_timeout(500)
        check("flow reached the signup page", signed_up, page.url)

        email_used = ""
        for _ in range(40):
            email_used = await page.evaluate(
                """() => {
                    const el = document.querySelector('input[name="email"]');
                    return el ? el.value : '';
                }"""
            )
            if email_used:
                break
            await page.wait_for_timeout(500)
        check("signup email filled from the inbox", email_used.endswith("@mailbox.test"), email_used)
        check("a fresh address was requested", email_used not in ("", FIRST_ADDRESS), email_used)

        code_value = ""
        code_box_seen = False
        for _ in range(90):
            code_value = await page.evaluate(
                """() => {
                    const el = document.querySelector('input[name="email_confirmation_code"]');
                    return el ? el.value : '';
                }"""
            )
            if await page.locator("#codebox").is_visible():
                code_box_seen = True
            if code_value:
                break
            await page.wait_for_timeout(500)
        check("code auto-filled from the inbox", code_value == "654321", code_value)
        check("manual code box never appeared", not code_box_seen)

        done = False
        for _ in range(90):
            txt = await page.evaluate("() => document.body.innerText")
            if "You're all set" in txt:
                done = True
                break
            await page.wait_for_timeout(1000)
        step = await page.evaluate("window.__step")
        check("signup wizard finished", done, "step=" + str(step))
        await page.screenshot(path=SHOT)

        # ---- custom service turns auto-fill off ----
        await sw.evaluate("() => chrome.storage.local.set({ ig_mail_provider: 'custom' })")
        await page.goto("https://www.instagram.com/", wait_until="domcontentloaded")
        await page.wait_for_timeout(2200)
        await page.locator("#fab").click()
        await page.wait_for_timeout(500)
        pill2 = (await page.locator("#mail-pill").inner_text()).strip()
        addr2 = (await page.locator("#mail-addr").inner_text()).strip().lower()
        check("custom service shows MANUAL", pill2.upper() == "MANUAL", pill2)
        check("custom service explains manual entry", "auto-fill off" in addr2, addr2)

        check("no page errors", not errors, "; ".join(errors[:3]))
        await ctx.close()

    httpd.shutdown()
    return summarize()


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
