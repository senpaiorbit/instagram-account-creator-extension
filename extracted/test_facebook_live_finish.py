#!/usr/bin/env python3
"""Live UID/cookie and bot-protocol proof.

Requires FB_LIVE_PROFILE to point at a Chromium profile that already has a
logged-in Facebook session. The test reads the real c_user/xs cookies, sends
them through the extension's fb.created handler, and verifies the exact UID and
cookie reach the bot protocol. The backend is a local mock so this test never
spends a real task.

Run: FB_LIVE_PROFILE=/tmp/profile IG_TEST_HEADLESS=1 python3 test_facebook_live_finish.py
"""

import asyncio
import json
import os
import sys

from playwright.async_api import async_playwright

from test_facebook_flow import MockBridge, BASE

EXT = os.path.dirname(os.path.abspath(__file__))
PROFILE = os.environ.get("FB_LIVE_PROFILE", "")
HEADLESS = os.environ.get("IG_TEST_HEADLESS") == "1"

results = []


def check(name, ok, detail=""):
    results.append((name, ok, detail))
    print(("PASS  " if ok else "FAIL  ") + name + ((" :: " + detail) if detail else ""))
    return ok


def summarize():
    passed = sum(1 for _, ok, _ in results if ok)
    print("\nRESULT: %d/%d checks passed" % (passed, len(results)))
    return 0 if passed == len(results) else 1


async def main():
    if not PROFILE:
        print("SKIP: set FB_LIVE_PROFILE to a logged-in Facebook profile")
        return 0

    bridge = MockBridge()

    async def backend(route):
        request = route.request
        url = request.url
        if "/flows/create-task" in url:
            payload = json.loads(request.post_data or "{}")
            steps = payload.get("steps") or []
            bridge.flow_steps.append(steps)
            if any(step.get("label") == "Send UID" for step in steps):
                prompt = bridge.add("Enter your Facebook account UID:", [["Cancel"]])
                body = {
                    "session_id": "s_live", "status": "completed", "captures": {},
                    "next_cursor": prompt["sequence"],
                    "steps": [{"action": "click", "label": "Send UID", "status": "done", "codes": [], "message": prompt}],
                    "messages": [prompt],
                }
            elif any(step.get("label") == "Ok, done" for step in steps):
                done = bridge.add("Your task is complete! It is now under review.", [["Tasks", "Report"]])
                body = {
                    "session_id": "s_live", "status": "completed", "captures": {},
                    "next_cursor": done["sequence"] - 1,
                    "steps": [{"action": "click", "label": "Ok, done", "status": "done", "codes": [], "message": done}],
                    "messages": [done],
                }
            else:
                account = bridge.add("First name: Live\nPassword: LiveProof123!", [["Send UID"], ["Cancel"]])
                body = {
                    "session_id": "s_live", "status": "completed", "captures": {},
                    "next_cursor": account["sequence"],
                    "steps": [{"action": "click", "label": "task", "status": "done", "codes": [], "message": account}],
                    "messages": [account],
                }
            await route.fulfill(status=200, content_type="application/json", body=json.dumps(body))
            return
        if url.endswith("/messages") and request.method == "POST":
            bridge.sent.append(json.loads(request.post_data or "{}").get("text", ""))
            message = bridge.add("Code and cookies received. Press 'Ok, done' to complete the task.", [["Ok, done"], ["Cancel"]])
            body = {
                "session_id": "s_live", "duplicate": False, "message": message,
                "telegram_message_id": 1, "generation": 0,
                "expires_at": "2026-01-01T00:05:00Z", "awaiting_reply": True,
            }
            await route.fulfill(status=201, content_type="application/json", body=json.dumps(body))
            return
        if "/messages" in url and request.method == "GET":
            from urllib.parse import parse_qs, urlparse
            after = int((parse_qs(urlparse(url).query).get("after") or ["0"])[0])
            batch = [m for m in bridge.messages if m["sequence"] > after]
            await route.fulfill(status=200, content_type="application/json", body=json.dumps({
                "session_id": "s_live", "messages": batch, "next_cursor": bridge.sequence,
            }))
            return
        if url.endswith("/stop"):
            await route.fulfill(status=200, content_type="application/json", body=json.dumps({
                "session_id": "s_live", "status": "stopped", "message": "stopped",
            }))
            return
        await route.fulfill(status=200, content_type="application/json", body=json.dumps({"status": "ok"}))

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
        if os.path.exists("/usr/bin/chromium"):
            opts["executable_path"] = "/usr/bin/chromium"
        else:
            opts["channel"] = "chromium"
        ctx = await p.chromium.launch_persistent_context(PROFILE, **opts)
        await ctx.route(BASE + "/**", backend)
        page = await ctx.new_page()
        await page.goto("https://www.facebook.com/confirmemail.php?next=undefined", wait_until="domcontentloaded", timeout=60000)
        await page.wait_for_timeout(2000)
        for _ in range(40):
            if ctx.service_workers:
                break
            await asyncio.sleep(0.25)
        if not ctx.service_workers:
            check("service worker loaded", False)
            await ctx.close()
            return summarize()
        sw = ctx.service_workers[0]
        cookies = await sw.evaluate("""async () => await chrome.cookies.getAll({url: 'https://www.facebook.com/'})""")
        values = {item["name"]: item["value"] for item in cookies if item.get("name")}
        uid = values.get("c_user", "")
        cookie = "; ".join("%s=%s" % (name, value) for name, value in values.items())
        check("live Facebook UID read", bool(uid), uid)
        check("live Facebook cookie read", bool(values.get("xs")), "names=%s" % sorted(values)[:8])
        if not uid or not values.get("xs"):
            await ctx.close()
            return summarize()

        ext_id = sw.url.split("/")[2]
        popup = await ctx.new_page()
        await popup.goto("chrome-extension://%s/popup.html" % ext_id)
        await popup.evaluate(
            """async ({uid, cookie}) => {
                await chrome.storage.local.set({
                    fb_session: 's_live',
                    ig_backend_url: 'https://telegram-userbot-bridge-dhcr.onrender.com',
                    ig_backend_key: 'test', ig_backend_twofa: 'test',
                    fb_task_type: 'cookies',
                    fb_account: {firstName: 'Live', lastName: 'Proof', email: 'live@example.com', password: 'LiveProof123!'},
                    fb_uid: uid, fb_cookie: cookie
                });
                return await chrome.runtime.sendMessage({action: 'fb.created', uid, cookie, account: {firstName: 'Live', lastName: 'Proof', email: 'live@example.com', password: 'LiveProof123!'}});
            }""",
            {"uid": uid, "cookie": cookie},
        )
        await page.wait_for_timeout(1500)
        state = await popup.evaluate("""async () => await chrome.storage.local.get('fb_last')""")
        status = (state.get("fb_last") or {})
        check("bot protocol completed", status.get("completed") is True, str(status.get("status")))
        check("exact UID sent to bot", bridge.sent[:1] == [uid], str(bridge.sent[:1]))
        check("full cookie sent to bot", any("c_user=" + uid in text and "xs=" in text for text in bridge.sent), "cookie messages=%d" % len(bridge.sent))
        check("Send UID clicked", any(any(step.get("label") == "Send UID" for step in steps) for steps in bridge.flow_steps))
        check("Ok, done clicked", any(any(step.get("label") == "Ok, done" for step in steps) for steps in bridge.flow_steps))
        await ctx.close()
    return summarize()


if __name__ == "__main__":
    sys.exit(asyncio.run(main()))
