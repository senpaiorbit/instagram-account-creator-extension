#!/usr/bin/env python3
"""
End-to-end test for the instatempmail.com *API* mailbox (no background tab).

A local HTTPS server speaks the same Livewire protocol as the real site:
  GET  /temp-mail-for-instagram   -> CSRF token + wire:snapshot components
  POST /livewire/update           -> calls `create` / `fetchMessages`

The extension must mint the address through those calls, fill it in the signup
form, read the code 654321 from the API response and finish the wizard — all
without opening an inbox tab.

Run:  xvfb-run -a python3 test_mail_api.py
"""

import asyncio
import json
import os
import re
import ssl
import subprocess
import sys
import tempfile
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

from playwright.async_api import async_playwright

EXT = os.path.dirname(os.path.abspath(__file__))
PROFILE = "/tmp/opencode/igext_mailapi_profile"
PORT = 8444
CODE = "654321"

STATE = {"email": "", "calls": [], "created_user": ""}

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
    <div class="codeboxes">
      <input name="code0" inputmode="numeric" maxlength="1" aria-label="Digit 1">
      <input name="code1" inputmode="numeric" maxlength="1" aria-label="Digit 2">
      <input name="code2" inputmode="numeric" maxlength="1" aria-label="Digit 3">
      <input name="code3" inputmode="numeric" maxlength="1" aria-label="Digit 4">
      <input name="code4" inputmode="numeric" maxlength="1" aria-label="Digit 5">
      <input name="code5" inputmode="numeric" maxlength="1" aria-label="Digit 6">
    </div>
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


def snapshot(name, data):
    return {
        "data": data,
        "memo": {
            "id": "mock" + name.replace(".", ""),
            "name": name,
            "path": "temp-mail-for-instagram",
            "method": "GET",
            "release": "a-a-a",
            "children": [],
            "scripts": [],
            "assets": [],
            "errors": [],
            "locale": "en",
        },
        "checksum": "mock",
    }


def attr(snap):
    """Livewire writes the snapshot into an HTML attribute with &quot; escapes."""
    return json.dumps(snap).replace('"', "&quot;")


def page_html(email):
    nav = snapshot("frontend.nav", {"menus": [[], {"s": "arr"}], "current_route": None})
    actions = snapshot(
        "frontend.actions",
        {
            "in_app": False,
            "user": None,
            "domain": None,
            "domains": [["ovento.store", "navero.biz"], {"s": "arr"}],
            "email": None,
            "emails": [[], {"s": "arr"}],
            "captcha": None,
            "memberDomains": [[], {"s": "arr"}],
        },
    )
    app = snapshot(
        "frontend.app",
        {
            "messages": [[], {"s": "arr"}],
            "deleted": [[], {"s": "arr"}],
            "error": "",
            "email": email or None,
            "initial": False,
            "overflow": False,
        },
    )
    shown = email or ""
    inbox = (
        "<div class='nova-inbox'><div class='nova-row'>"
        "<div class='nova-row-from'><b>Instagram</b></div>"
        "<div class='nova-row-subject'>" + CODE + " is your Instagram code</div>"
        "</div></div>"
        if email
        else "<div class='nova-inbox empty'>No messages yet</div>"
    )
    return (
        "<!doctype html><html><head><meta charset='utf-8'>"
        '<meta name="csrf-token" content="mock-csrf-token">'
        "<title>Instagram Temp Mail</title></head><body>"
        "<div class='nova-addr'>%s</div>"
        "<div wire:snapshot=\"%s\" wire:id='a'></div>"
        "<div wire:snapshot=\"%s\" wire:id='b'></div>"
        "<div wire:snapshot=\"%s\" wire:id='c'></div>"
        "</body></html>" % (shown, attr(nav), attr(actions), attr(app))
    ).replace("</body>", inbox + "</body>").encode()


class LivewireHandler(BaseHTTPRequestHandler):
    def _send(self, body, ctype):
        self.send_response(200)
        self.send_header("Content-Type", ctype)
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        self._send(page_html(STATE["email"]), "text/html; charset=utf-8")

    def do_POST(self):
        length = int(self.headers.get("Content-Length") or 0)
        raw = self.rfile.read(length) or b"{}"
        try:
            data = json.loads(raw)
        except Exception:
            data = {}
        comp = (data.get("components") or [{}])[0]
        try:
            snap = json.loads(comp.get("snapshot") or "{}")
        except Exception:
            snap = snapshot("frontend.actions", {})
        call = (comp.get("calls") or [{}])[0]
        method = call.get("method")
        updates = comp.get("updates") or {}
        STATE["calls"].append(method)

        if method == "create":
            user = updates.get("user") or "igrandom"
            domain = updates.get("domain") or "ovento.store"
            STATE["created_user"] = user
            STATE["email"] = "%s@%s" % (user, domain)
            snap["data"]["email"] = STATE["email"]
            snap["data"]["emails"] = [[STATE["email"]], {"s": "arr"}]
            html = "<div class='nova-addr'>%s</div>" % STATE["email"]
            effects = {"html": html, "dispatches": []}
        elif method == "__dispatch":
            snap["data"]["initial"] = True
            snap["data"]["messages"] = [[[
                {
                    "from": "Instagram",
                    "subject": CODE + " is your Instagram code",
                    "content": "<b>" + CODE + "</b> is your Instagram code",
                    "date": "2026-01-01T00:00:00Z",
                }
            ], {"s": "arr"}], {"s": "arr"}]
            effects = {"html": "", "dispatches": []}
        elif method == "fetchMessages":
            body = json.dumps({"message": "Server Error"}).encode()
            self.send_response(500)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)
            return
        else:
            effects = {"html": "", "dispatches": []}

        body = json.dumps(
            {"components": [{"snapshot": json.dumps(snap), "effects": effects}]}
        ).encode()
        self._send(body, "application/json")

    def log_message(self, *args):
        pass


def start_server(certdir):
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
    httpd = ThreadingHTTPServer(("127.0.0.1", PORT), LivewireHandler)
    context = ssl.SSLContext(ssl.PROTOCOL_TLS_SERVER)
    context.load_cert_chain(cert, key)
    httpd.socket = context.wrap_socket(httpd.socket, server_side=True)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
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
    httpd = start_server(certdir)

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
            if "/accounts/signup" in route.request.url:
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
        check("email minted by the API", bool(email_used) and email_used == STATE["email"], email_used)
        check("address uses a real domain", email_used.endswith("@ovento.store"), email_used)
        check("create call carried an animal username", bool(re.fullmatch(r"[a-z]+\d{3}", STATE["created_user"] or "")), STATE["created_user"])

        code_value = ""
        code_box_seen = False
        for _ in range(90):
            code_value = await page.evaluate(
                """() => {
                    return [...document.querySelectorAll('input[name^="code"]')]
                      .map((el) => el.value || '').join('');
                }"""
            )
            if await page.locator("#codebox").is_visible():
                code_box_seen = True
            if code_value:
                break
            await page.wait_for_timeout(500)
        check("code read through the API", code_value == CODE, code_value)
        check("manual code box never appeared", not code_box_seen)
        check("fetchMessages was dispatched", "__dispatch" in STATE["calls"], str(STATE["calls"]))

        done = False
        for _ in range(90):
            if "You're all set" in await page.evaluate("() => document.body.innerText"):
                done = True
                break
            await page.wait_for_timeout(1000)
        check("signup wizard finished", done, "step=" + str(await page.evaluate("window.__step")))

        tabs = await sw.evaluate(
            """async () => (await chrome.tabs.query({ url: 'https://instatempmail.com/*' })).length"""
        )
        check("no inbox tab was opened", tabs == 0, "tabs=" + str(tabs))

        parsed = await sw.evaluate(
            """() => {
                const snap = { data: { messages: [[{ from: 'Instagram', subject: '123456 is your code', body: 'x', date: '2026-01-01T00:00:00Z' }], { s: 'arr' }] } };
                const msgs = istMessages({ components: [{ snapshot: JSON.stringify(snap), effects: {} }] });
                return msgs.map((m) => m.subject + '|' + m.from);
            }"""
        )
        check("structured message list is parsed", parsed == ["123456 is your code|Instagram"], str(parsed))

        check("no page errors", not errors, "; ".join(errors[:3]))
        await ctx.close()
        httpd.shutdown()
        return summarize()


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
