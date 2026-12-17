#!/usr/bin/env python3
"""End-to-end Facebook task test with a mocked bridge and a mocked signup page."""

import asyncio
import json
import os
import shutil

from playwright.async_api import async_playwright

EXT = os.path.dirname(os.path.abspath(__file__))
PROFILE = "/tmp/igext_facebook_profile"
BASE = "https://telegram-userbot-bridge-dhcr.onrender.com"
UID = "61597462061692"
CODE = "123456"

results = []


def check(name, ok, detail=""):
    results.append((name, ok, detail))
    print(("PASS  " if ok else "FAIL  ") + name + ((" :: " + detail) if detail else ""))
    return ok


def summarize():
    passed = sum(1 for _, ok, _ in results if ok)
    print("\n" + "=" * 60)
    print(f"RESULT: {passed}/{len(results)} checks passed")
    print("ALL CHECKS PASSED" if passed == len(results) else "SOME CHECKS FAILED")
    return 0 if passed == len(results) else 1


class MockBridge:
    def __init__(self):
        self.sequence = 0
        self.messages = []
        self.calls = []
        self.sent = []
        self.flow_steps = []

    def add(self, text, buttons=None):
        self.sequence += 1
        message = {
            "id": "m_" + str(self.sequence),
            "sequence": self.sequence,
            "direction": "in",
            "text": text,
            "html": text,
            "buttons": buttons or [],
            "codes": [],
            "status": "received",
            "client_message_id": None,
            "error": None,
            "created_at": "2026-01-01T00:00:00Z",
            "expires_at": "2026-01-01T00:05:00Z",
        }
        self.messages.append(message)
        return message

    def out(self, text):
        self.sequence += 1
        message = {
            "id": "m_" + str(self.sequence),
            "sequence": self.sequence,
            "direction": "out",
            "text": text,
            "html": text,
            "buttons": [],
            "codes": [],
            "status": "sent",
            "client_message_id": None,
            "error": None,
            "created_at": "2026-01-01T00:00:00Z",
            "expires_at": "2026-01-01T00:05:00Z",
        }
        self.messages.append(message)
        return message

    def reply_to(self, text):
        if text.startswith("💰 Balance"):
            self.add("💰 Balance: 12.50 ৳", [["Tasks ▸", "Report"], ["Withdraw", "Balance"]])
        elif text == UID:
            self.add("🍪 Now enter your Facebook account Cookies:", [["Cancel"]])
        elif "c_user=" in text:
            self.add("✅ Code and cookies received. Press 'Ok, done' to complete the task.", [["Ok, done"], ["Cancel"]])
        elif text == "Ok, done":
            self.add("✅ Your task is complete!\n\nIt is now under review.", [["Tasks ▸", "Report"]])
        elif text == "❌ Cancel":
            self.add("💠Select:", [["Tasks ▸", "Report"], ["Cancel"]])
        else:
            self.add("💠Select:", [["Tasks ▸", "Report"], ["Cancel"]])


async def main():
    bridge = MockBridge()
    shutil.rmtree(PROFILE, ignore_errors=True)
    async with async_playwright() as p:
        launch = {
            "headless": True,
            "viewport": {"width": 420, "height": 760},
            "args": [
                f"--disable-extensions-except={EXT}",
                f"--load-extension={EXT}",
                "--no-first-run",
                "--no-default-browser-check",
            ],
        }
        if os.path.exists("/usr/bin/chromium"):
            launch["executable_path"] = "/usr/bin/chromium"
        else:
            launch["channel"] = "chromium"
        ctx = await p.chromium.launch_persistent_context(PROFILE, **launch)

        async def backend(route):
            request = route.request
            url = request.url
            bridge.calls.append({"method": request.method, "url": url, "body": request.post_data})
            if url.split("?")[0].endswith("/api/v1/sessions"):
                body = {"session_id": "s_fb_test", "status": "active", "target_bot": "EasyIncomeX0Bot"}
                await route.fulfill(status=201, content_type="application/json", body=json.dumps(body))
                return
            if "/flows/create-task" in url:
                payload = json.loads(request.post_data or "{}")
                steps = payload.get("steps") or []
                bridge.flow_steps.append(steps)
                if any(step.get("label") == "Ok, done" for step in steps):
                    done = bridge.add("✅ Your task is complete!\n\nIt is now under review.", [["Tasks ▸", "Report"]])
                    body = {
                        "session_id": "s_fb_test",
                        "status": "completed",
                        "captures": {},
                        "next_cursor": done["sequence"] - 1,
                        "steps": [{"action": "click", "label": "Ok, done", "status": "done", "codes": [], "message": done}],
                        "messages": [done],
                    }
                else:
                    account = bridge.add(
                        "👤 First name: Sophie\n👤 Last name: Pereira\n🔓 Password: rakib@18",
                        [["Send UID"], ["Cancel"]],
                    )
                    body = {
                        "session_id": "s_fb_test",
                        "status": "completed",
                        "captures": {},
                        "next_cursor": account["sequence"],
                        "steps": [{"action": "click", "label": "0 fnd cookies", "status": "done", "codes": [], "message": account}],
                        "messages": [account],
                    }
                await route.fulfill(status=200, content_type="application/json", body=json.dumps(body))
                return
            if url.endswith("/messages") and request.method == "POST":
                text = json.loads(request.post_data or "{}").get("text", "")
                bridge.sent.append(text)
                bridge.out(text)
                bridge.reply_to(text)
                body = {
                    "session_id": "s_fb_test",
                    "duplicate": False,
                    "message": bridge.messages[-1],
                    "telegram_message_id": 1,
                    "generation": 0,
                    "expires_at": "2026-01-01T00:05:00Z",
                    "awaiting_reply": True,
                }
                await route.fulfill(status=201, content_type="application/json", body=json.dumps(body))
                return
            if "/messages" in url and request.method == "GET":
                from urllib.parse import parse_qs, urlparse
                query = parse_qs(urlparse(url).query)
                after = int((query.get("after") or ["0"])[0])
                batch = [m for m in bridge.messages if m["sequence"] > after]
                body = {"session_id": "s_fb_test", "messages": batch, "next_cursor": bridge.sequence}
                await route.fulfill(status=200, content_type="application/json", body=json.dumps(body))
                return
            if url.endswith("/stop"):
                body = {"session_id": "s_fb_test", "status": "stopped", "message": "stopped"}
                await route.fulfill(status=200, content_type="application/json", body=json.dumps(body))
                return
            body = {
                "status": "ok",
                "service": "telegram-userbot-bridge",
                "telegram": {"connected": True, "target_configured": True, "target_bots": ["EasyIncomeX0Bot"]},
            }
            await route.fulfill(status=200, content_type="application/json", body=json.dumps(body))

        async def temp_tf(route):
            if "/api/account" in route.request.url:
                await route.fulfill(
                    status=200,
                    content_type="application/json",
                    body=json.dumps({"email": "sophie.pereira@outlook.com"}),
                )
                return
            await route.fulfill(
                status=200,
                content_type="application/json",
                body=json.dumps([
                    {"from": "Facebook", "subject": "Your confirmation code", "text": "Your code is " + CODE}
                ]),
            )

        signup_html = """<!doctype html><html><head><title>Facebook</title></head><body>
<form>
  <input name="firstname"><input name="lastname">
  <input name="reg_email__"><input name="reg_email_confirmation__">
  <input name="reg_passwd__" type="password">
  <select name="birthday_month"><option value="5">May</option></select>
  <select name="birthday_day"><option value="12">12</option></select>
  <select name="birthday_year"><option value="1994">1994</option></select>
  <input type="radio" name="sex" value="2">
  <button name="websubmit" type="button" id="submit">Sign Up</button>
</form>
<div id="codeStep" style="display:none">
  <input name="email_confirmation_code" inputmode="numeric" maxlength="6">
  <button type="button" id="continue">Continue</button>
</div>
<script>
document.getElementById('submit').onclick = () => {
  document.querySelector('form').style.display = 'none';
  document.getElementById('codeStep').style.display = 'block';
};
document.getElementById('continue').onclick = () => {
  document.cookie = 'c_user=""" + UID + """; path=/';
  document.cookie = 'datr=testdatr; path=/';
  document.cookie = 'fr=testfr; path=/';
  document.body.innerHTML = '<h1>Welcome to Facebook</h1>';
};
</script>
</body></html>"""

        async def facebook(route):
            await route.fulfill(status=200, content_type="text/html", body=signup_html)

        await ctx.route(BASE + "/**", backend)
        await ctx.route("https://temp.tf/**", temp_tf)
        await ctx.route("https://www.facebook.com/**", facebook)
        await ctx.route("https://facebook.com/**", facebook)

        for _ in range(40):
            if ctx.service_workers:
                break
            await asyncio.sleep(0.25)
        if not check("service worker loaded", bool(ctx.service_workers)):
            await ctx.close()
            return summarize()

        ext_id = ctx.service_workers[0].url.split("/")[2]
        popup = await ctx.new_page()
        errors = []
        popup.on("pageerror", lambda error: errors.append(str(error)))
        await popup.goto(f"chrome-extension://{ext_id}/popup.html")
        await popup.wait_for_timeout(800)

        check("Facebook tab exists", await popup.locator("nav.tabs button[data-tab='facebook']").count() == 1)
        await popup.locator("nav.tabs button[data-tab='facebook']").click()
        check("Facebook pane opens", await popup.locator("section[data-pane='facebook']").is_visible())
        check("task defaults to cookies", await popup.locator("#fbTask").input_value() == "cookies")
        check("cancel label", (await popup.locator("#backendCancel").inner_text()).strip() == "❌ Cancel")
        check("balance label", (await popup.locator("#backendBalance").inner_text()).strip() == "💰 Balance")

        fbpage = await ctx.new_page()
        await fbpage.goto("https://www.facebook.com/reg/")
        await fbpage.wait_for_timeout(500)

        async def seed_cookies():
            for _ in range(240):
                if await fbpage.locator("#codeStep").is_visible():
                    await ctx.add_cookies([
                        {"name": "c_user", "value": UID, "domain": ".facebook.com", "path": "/"},
                        {"name": "datr", "value": "testdatr", "domain": ".facebook.com", "path": "/"},
                        {"name": "fr", "value": "testfr", "domain": ".facebook.com", "path": "/"},
                    ])
                    return
                await asyncio.sleep(0.25)

        cookie_task = asyncio.create_task(seed_cookies())
        await popup.locator("#fbRun").click()
        for _ in range(240):
            badge = (await popup.locator("#fbBadge").inner_text()).strip()
            if badge in ("done", "error", "cancelled"):
                break
            await popup.wait_for_timeout(250)

        check("task completes", (await popup.locator("#fbBadge").inner_text()).strip() == "done")
        result = await popup.locator("#fbResult").inner_text()
        check("account is shown", "Sophie Pereira" in result and "sophie.pereira@outlook.com" in result)
        check("uid is shown", UID in result)

        session_call = next((call for call in bridge.calls if call["url"].split("?")[0].endswith("/api/v1/sessions")), None)
        session_body = json.loads(session_call["body"]) if session_call and session_call["body"] else {}
        check("session uses FB flow", "flow=FB" in (session_call["url"] if session_call else ""))
        check("session does not send target_bot", "target_bot" not in session_body)

        labels = [step.get("label") for step in (bridge.flow_steps[0] if bridge.flow_steps else [])]
        check(
            "flow follows the Facebook menu",
            labels == ["Tasks ▸", "Facebook Tasks", "Anymail/Number", "0 fnd cookies"],
            str(labels),
        )
        check("uid sent to the bot", UID in bridge.sent)
        cookie_text = next((text for text in bridge.sent if "c_user=" in text), "")
        check("full cookie sent", "c_user=" + UID in cookie_text and "datr=" in cookie_text)
        check("Ok, done pressed", any(
            any(step.get("label") == "Ok, done" for step in steps) for steps in bridge.flow_steps
        ))
        check("no page errors", not errors, "; ".join(errors[:3]))

        await cookie_task
        await ctx.close()
    return summarize()


if __name__ == "__main__":
    raise SystemExit(asyncio.run(main()))
