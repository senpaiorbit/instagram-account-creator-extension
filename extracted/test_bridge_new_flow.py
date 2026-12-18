#!/usr/bin/env python3
"""Facebook flow against the new extension-driven /api/v1/session bridge."""

import asyncio
import json
import os
import re
import shutil
from urllib.parse import unquote, urlparse

from playwright.async_api import async_playwright

from test_facebook_flow import CODE, UID, build_signup_html, build_twofa_html

EXT = os.path.dirname(os.path.abspath(__file__))
PROFILE = "/tmp/igext_bridge_new_profile"
BASE = "https://telegram-userbot-bridge-dhcr.onrender.com"
TASK = "cookies"


def msg(sequence, text, buttons=None, direction="in"):
    return {
        "id": "m_" + str(sequence), "sequence": sequence, "direction": direction,
        "text": text, "html": text, "buttons": buttons or [], "codes": [],
        "status": "received" if direction == "in" else "sent",
        "client_message_id": None, "error": None,
        "created_at": "2026-01-01T00:00:00Z", "expires_at": "2026-01-01T00:05:00Z",
    }


class NewBridge:
    def __init__(self):
        self.sequence = 0
        self.messages = []
        self.sent = []
        self.clicked = []
        self.templates = {}
        self.session_calls = 0
        self.legacy_calls = 0

    def add(self, text, buttons=None):
        self.sequence += 1
        item = msg(self.sequence, text, buttons)
        self.messages.append(item)
        return item

    def handle(self, text, kind):
        if kind == "button":
            self.clicked.append(text)
            if text == "Tasks ▸":
                return self.add("Menu", [["Create Inst", "Facebook Tasks"], ["Report"]])
            if text == "Facebook Tasks":
                return self.add("Facebook", [["Anymail/Number"]])
            if text == "Anymail/Number":
                return self.add("Tasks", [["0 fnd cookies | 4.50 ৳"]])
            if "fnd cookies" in text:
                return self.add(
                    "👤 First name: Sophie\n👤 Last name: Pereira\n🔓 Password: rakib@18",
                    [["Send UID"], ["Cancel"]],
                )
            if text == "Send UID":
                return self.add("📝 Enter your Facebook account 14-16 digit UID:", [["Cancel"]])
            if text == "Ok, done":
                return self.add("✅ Your task is complete!\n\nIt is now under review.", [["Tasks ▸", "Report"]])
            return self.add("Menu", [["Tasks ▸", "Report"], ["Cancel"]])
        self.sent.append(text)
        if text == UID:
            return self.add("🍪 Now enter your Facebook account Cookies:", [["Cancel"]])
        if "c_user=" in text:
            return self.add("✅ Code and cookies received. Press 'Ok, done' to complete the task.", [["Ok, done"], ["Cancel"]])
        if text == "❌ Cancel":
            return self.add("Menu", [["Tasks ▸", "Report"], ["Cancel"]])
        return self.add("Menu", [["Tasks ▸", "Report"], ["Cancel"]])


async def main():
    bridge = NewBridge()
    shutil.rmtree(PROFILE, ignore_errors=True)
    async with async_playwright() as p:
        launch = {
            "headless": True,
            "viewport": {"width": 420, "height": 760},
            "args": [
                f"--disable-extensions-except={EXT}", f"--load-extension={EXT}",
                "--no-first-run", "--no-default-browser-check",
            ],
        }
        if os.path.exists("/usr/bin/chromium"):
            launch["executable_path"] = "/usr/bin/chromium"
        else:
            launch["channel"] = "chromium"
        ctx = await p.chromium.launch_persistent_context(PROFILE, **launch)

        async def backend(route):
            request = route.request
            url = urlparse(request.url)
            path = url.path
            headers = {k.lower(): v for k, v in request.headers.items()}
            body = json.loads(request.post_data or "{}") if request.post_data else {}
            if path == "/api/v1/session" and request.method == "POST":
                kind = body.get("type") or headers.get("type") or "text"
                text = body.get("msg")
                if text is None and headers.get("msg"):
                    text = unquote(headers["msg"])
                if kind == "stop":
                    await route.fulfill(status=200, content_type="application/json", body=json.dumps({
                        "session_id": "s_new_test", "status": "stopped",
                    }))
                    return
                if not text:
                    bridge.session_calls += 1
                    await route.fulfill(status=200, content_type="application/json", body=json.dumps({
                        "session_id": "s_new_test", "status": "created",
                        "session": {"session_id": "s_new_test", "status": "active", "label": "FB"},
                    }))
                    return
                reply = bridge.handle(str(text), kind)
                await route.fulfill(status=200, content_type="application/json", body=json.dumps({
                    "session_id": "s_new_test", "status": "done", "reply": reply,
                    "messages": [reply], "count": 1, "next_cursor": bridge.sequence,
                    "buttons": reply["buttons"],
                }))
                return
            if path == "/api/v1/session" and request.method == "GET":
                after = int(headers.get("cursor") or 0)
                batch = [m for m in bridge.messages if m["sequence"] > after]
                await route.fulfill(status=200, content_type="application/json", body=json.dumps({
                    "session_id": "s_new_test", "status": "ok", "messages": batch,
                    "count": len(batch), "next_cursor": bridge.sequence,
                }))
                return
            if path.startswith("/api/v1/templates/"):
                name = path.rsplit("/", 1)[-1]
                if request.method == "POST":
                    bridge.templates[name] = body
                    await route.fulfill(status=200, content_type="application/json", body=json.dumps({"name": name, **body}))
                else:
                    await route.fulfill(status=404, content_type="application/json", body=json.dumps({"code": "template_not_found"}))
                return
            if "/api/v1/sessions" in path:
                bridge.legacy_calls += 1
                await route.fulfill(status=500, content_type="application/json", body=json.dumps({"error": "legacy endpoint must not be used"}))
                return
            await route.fulfill(status=200, content_type="application/json", body=json.dumps({"status": "ok"}))

        async def temp_tf(route):
            if "/api/account" in route.request.url:
                await route.fulfill(status=200, content_type="application/json", body=json.dumps({"email": "sophie.pereira@outlook.com"}))
                return
            await route.fulfill(status=200, content_type="application/json", body=json.dumps([
                {"from": "Facebook", "subject": "Your confirmation code", "text": "Your code is " + CODE}
            ]))

        signup_html = build_signup_html("mobile")
        twofa_html = build_twofa_html()

        async def facebook(route):
            if "/security/2fac" in route.request.url:
                await route.fulfill(status=200, content_type="text/html", body=twofa_html)
                return
            if "www.facebook.com/reg" in route.request.url:
                await route.fulfill(status=302, headers={"Location": "https://m.facebook.com/ig/login_via/app/?lva_source=register"})
                return
            await route.fulfill(status=200, content_type="text/html", body=signup_html)

        await ctx.route(BASE + "/**", backend)
        await ctx.route("https://temp.tf/**", temp_tf)
        await ctx.route("https://www.facebook.com/**", facebook)
        await ctx.route("https://facebook.com/**", facebook)
        await ctx.route("https://m.facebook.com/**", facebook)
        await ctx.route("https://accountscenter.facebook.com/**", facebook)

        for _ in range(40):
            if ctx.service_workers:
                break
            await asyncio.sleep(0.25)
        ext_id = ctx.service_workers[0].url.split("/")[2]
        popup = await ctx.new_page()
        await popup.goto(f"chrome-extension://{ext_id}/popup.html")
        await popup.wait_for_timeout(800)
        await popup.locator("nav.tabs button[data-tab='facebook']").click()
        fbpage = await ctx.new_page()
        await fbpage.goto("https://www.facebook.com/reg/")
        await fbpage.wait_for_timeout(800)
        assert await fbpage.locator("#fab").is_visible(), "Facebook floating menu is missing"
        await fbpage.locator("#fab").click()
        assert await fbpage.locator("#panel").is_visible(), "Facebook floating menu panel did not open"

        async def seed_cookies():
            for _ in range(240):
                if await fbpage.locator("#codeStep").is_visible():
                    await ctx.add_cookies([
                        {"name": "c_user", "value": UID, "domain": ".facebook.com", "path": "/"},
                        {"name": "datr", "value": "testdatr", "domain": ".facebook.com", "path": "/"},
                    ])
                    return
                await asyncio.sleep(0.25)

        task = asyncio.create_task(seed_cookies())
        await popup.locator("#fbRun").click()
        for _ in range(240):
            if (await popup.locator("#fbBadge").inner_text()).strip() in ("done", "error", "cancelled"):
                break
            await popup.wait_for_timeout(250)
        badge = (await popup.locator("#fbBadge").inner_text()).strip()
        print("badge:", badge)
        print("sent:", bridge.sent)
        print("clicked:", bridge.clicked)
        print("templates:", sorted(bridge.templates))
        print("new sessions:", bridge.session_calls, "legacy calls:", bridge.legacy_calls)
        assert badge == "done", await popup.locator("#fbResult").inner_text()
        assert bridge.legacy_calls == 0
        assert bridge.session_calls == 1
        assert bridge.clicked == ["Tasks ▸", "Facebook Tasks", "Anymail/Number", "0 fnd cookies | 4.50 ৳", "Send UID", "Ok, done"]
        assert UID in bridge.sent
        assert any("c_user=" in text for text in bridge.sent)
        assert "command.balance" in bridge.templates and "command.cancel" in bridge.templates
        await task
        await ctx.close()
        print("NEW API FLOW PASSED")


if __name__ == "__main__":
    asyncio.run(main())
