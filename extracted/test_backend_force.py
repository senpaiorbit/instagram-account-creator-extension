#!/usr/bin/env python3
"""
Backend force / cancel / balance / retry test.

Mocks the bridge and verifies:
  * 💰 Balance and ❌ Cancel buttons send bot commands and render the reply
  * Force stop sends ❌ Cancel, stops the session and clears IG cookies
  * a busy bot ("Another session is awaiting a Telegram reply") is cancelled and retried
  * an unknown bridge error clears the session + cookies and retries with a new account

Run: IG_TEST_HEADLESS=1 python3 test_backend_force.py
"""

import asyncio
import json
import os
from urllib.parse import urlparse, parse_qs

from playwright.async_api import async_playwright

EXT = os.path.dirname(os.path.abspath(__file__))
PROFILE = "/tmp/opencode/igext_backend_force_profile"
BASE = "https://telegram-userbot-bridge-dhcr.onrender.com"
HEADLESS = os.environ.get("IG_TEST_HEADLESS") == "1"

results = []


def check(name, ok, detail=""):
    results.append((name, ok, detail))
    print(("PASS  " if ok else "FAIL  ") + name + ((" :: " + detail) if detail else ""))
    return ok


async def main():
    async with async_playwright() as p:
        launch_opts = dict(
            headless=HEADLESS,
            viewport={"width": 420, "height": 760},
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

        calls = []
        sent = []
        messages = []
        ig_visits = []
        state = {"busy_once": False, "unknown_once": False, "sessions": 0}

        def add_message(text):
            messages.append({
                "sequence": len(messages) + 1,
                "direction": "in",
                "text": text,
                "buttons": [],
                "codes": [],
            })

        async def handler(route):
            req = route.request
            calls.append({"method": req.method, "url": req.url, "body": req.post_data})
            url = urlparse(req.url)

            if url.path.endswith("/api/v1/sessions") and req.method == "POST":
                state["sessions"] += 1
                body = {"session_id": f"s_force_{state['sessions']}", "status": "active"}
                await route.fulfill(status=201, content_type="application/json", body=json.dumps(body))
                return

            if "/flows/create-task" in url.path:
                if state["busy_once"]:
                    state["busy_once"] = False
                    await route.fulfill(
                        status=409,
                        content_type="application/json",
                        body=json.dumps({"detail": "Another session is awaiting a Telegram reply. Retry shortly"}),
                    )
                    return
                if state["unknown_once"]:
                    state["unknown_once"] = False
                    await route.fulfill(
                        status=500,
                        content_type="application/json",
                        body=json.dumps({"detail": "temporary bridge failure"}),
                    )
                    return
                account = {
                    "id": "m_account",
                    "sequence": 1,
                    "direction": "in",
                    "text": (
                        "First name: Test Person\n"
                        "Login: testperson\n"
                        "Password: Pass12345\n"
                        "Email: test.person@outlook.com"
                    ),
                    "buttons": [["📥 Get code"], ["❌ Cancel"]],
                    "codes": [],
                }
                body = {
                    "session_id": "s_force",
                    "status": "completed",
                    "captures": {},
                    "next_cursor": 1,
                    "steps": [
                        {"action": "click", "label": "Start", "status": "done", "codes": [], "message": account},
                    ],
                    "messages": [account],
                }
                await route.fulfill(status=200, content_type="application/json", body=json.dumps(body))
                return

            if url.path.endswith("/messages") and req.method == "POST":
                text = ""
                try:
                    text = (json.loads(req.post_data or "{}") or {}).get("text", "")
                except Exception:
                    pass
                sent.append(text)
                if text == "💰 Balance":
                    add_message("Balance: 12 credits")
                elif text == "⬅️ Return to main menu":
                    add_message("Main menu.")
                elif text == "❌ Cancel":
                    add_message("Cancelled the pending reply.")
                elif text == "/force":
                    add_message("All tasks stopped.")
                await route.fulfill(status=200, content_type="application/json", body=json.dumps({"ok": True}))
                return

            if "/messages" in url.path and req.method == "GET":
                after = int((parse_qs(url.query).get("after") or ["0"])[0])
                batch = [m for m in messages if m["sequence"] > after]
                body = {
                    "messages": batch,
                    "next_cursor": batch[-1]["sequence"] if batch else after,
                }
                await route.fulfill(status=200, content_type="application/json", body=json.dumps(body))
                return

            if url.path.endswith("/stop"):
                await route.fulfill(status=200, content_type="application/json", body=json.dumps({"status": "stopped"}))
                return

            await route.fulfill(
                status=200,
                content_type="application/json",
                body=json.dumps({
                    "status": "ok",
                    "service": "telegram-userbot-bridge",
                    "telegram": {"connected": True, "target_configured": True},
                }),
            )

        await ctx.route(BASE + "/**", handler)

        async def instagram_page(route):
            ig_visits.append(route.request.url)
            await route.fulfill(
                status=200,
                content_type="text/html",
                body="<!doctype html><html><head><title>Instagram</title></head><body></body></html>",
            )

        await ctx.route("https://www.instagram.com/**", instagram_page)

        await ctx.add_cookies([{
            "name": "sessionid",
            "value": "force-me",
            "domain": ".instagram.com",
            "path": "/",
        }])

        page = await ctx.new_page()
        errors = []
        page.on("pageerror", lambda e: errors.append(str(e)))

        for _ in range(40):
            if ctx.service_workers:
                break
            await asyncio.sleep(0.25)
        if not ctx.service_workers:
            check("service worker", False)
            await ctx.close()
            return summarize()

        ext_id = ctx.service_workers[0].url.split("/")[2]
        popup = await ctx.new_page()
        popup.on("pageerror", lambda e: errors.append(str(e)))
        await popup.goto(f"chrome-extension://{ext_id}/popup.html")
        await popup.wait_for_timeout(1000)

        async def run_and_wait():
            await popup.locator("#backendRun").click()
            for _ in range(160):
                badge = (await popup.locator("#backendBadge").inner_text()).strip()
                if badge in ("started", "error"):
                    return badge
                await popup.wait_for_timeout(250)
            return (await popup.locator("#backendBadge").inner_text()).strip()

        check("initial preset starts", await run_and_wait() == "started")

        await popup.locator("#backendBalance").click()
        await popup.wait_for_timeout(700)
        check("balance sends 💰 Balance", "💰 Balance" in sent)
        check("balance reply is rendered", "12 credits" in (await popup.locator("#backendProbe").inner_text()))

        await popup.locator("#backendCancel").click()
        await popup.wait_for_timeout(700)
        check("cancel sends ❌ Cancel", "❌ Cancel" in sent)

        await popup.locator("#backendForce").click()
        await popup.wait_for_timeout(1200)
        check("force sends ❌ Cancel", "❌ Cancel" in sent)
        check("force does not send /force", "/force" not in sent)
        check("force does not send Return to main menu", "⬅️ Return to main menu" not in sent)
        check("force calls session stop", any(c["url"].endswith("/stop") for c in calls))
        check("force shows forced state", (await popup.locator("#backendBadge").inner_text()).strip() == "forced")
        remaining = [c for c in await ctx.cookies() if "instagram.com" in (c.get("domain") or "")]
        check("force clears Instagram cookies", not remaining, str(remaining[:2]))

        state["busy_once"] = True
        check("busy bot is cancelled and retried", await run_and_wait() == "started")
        check("busy retry sent ❌ Cancel", sent.count("❌ Cancel") >= 2)

        await popup.locator("#backendForce").click()
        await popup.wait_for_timeout(1000)
        before_sessions = state["sessions"]
        state["unknown_once"] = True
        check("unknown error retries with a new session", await run_and_wait() == "started")
        check("unknown retry created a new session", state["sessions"] > before_sessions)
        check("unknown retry cleared cookies", not [c for c in await ctx.cookies() if "instagram.com" in (c.get("domain") or "")])

        await popup.evaluate("() => chrome.storage.local.set({ ig_backend_loop: true })")
        before_loop = state["sessions"]
        signup_before = sum(1 for url in ig_visits if url.rstrip("/") == "https://www.instagram.com/accounts/signup/email")
        loop = await popup.evaluate("() => chrome.runtime.sendMessage({ action: 'ig.backend.loop' })")
        check("loop starts another account", bool(loop and loop.get("ok") and loop.get("looped")), str(loop)[:160])
        check("loop opened a new bot session", state["sessions"] > before_loop)
        signup_after = sum(1 for url in ig_visits if url.rstrip("/") == "https://www.instagram.com/accounts/signup/email")
        check("loop opens the signup email page", signup_after > signup_before, str(ig_visits[-5:]))

        await ctx.add_cookies([{
            "name": "keep_on_rejected_code",
            "value": "1",
            "domain": ".instagram.com",
            "path": "/",
            "secure": True,
            "sameSite": "Lax",
        }])
        await popup.evaluate("() => chrome.storage.local.set({ ig_backend_restarts: 0 })")
        await popup.evaluate(
            """() => chrome.runtime.sendMessage({
                action: 'ig.backend.restart',
                reason: 'confirmation code rejected',
                keepCookies: true
            })"""
        )
        await popup.wait_for_timeout(1800)
        kept = [c for c in await ctx.cookies() if c.get("name") == "keep_on_rejected_code"]
        check("rejected-code restart keeps Instagram cookies", bool(kept), str(kept[:1]))

        await popup.evaluate("() => chrome.storage.local.set({ ig_backend_restarts: 10 })")
        reset = await popup.evaluate(
            """() => chrome.runtime.sendMessage({
                action: 'ig.backend.restart',
                reason: 'restart budget test'
            })"""
        )
        check("restart budget resets instead of stopping", bool(reset and reset.get("ok")), str(reset)[:160])

        await popup.evaluate("() => chrome.storage.local.set({ ig_backend_loop: false })")
        off = await popup.evaluate("() => chrome.runtime.sendMessage({ action: 'ig.backend.loop' })")
        check("loop toggle can stop the loop", bool(off and off.get("ok") is False), str(off)[:160])

        check("no page errors", not errors, "; ".join(errors[:3]))
        await ctx.close()
    return summarize()


def summarize():
    passed = sum(1 for _, ok, _ in results if ok)
    print("\n" + "=" * 60)
    print(f"RESULT: {passed}/{len(results)} checks passed")
    print("ALL CHECKS PASSED" if passed == len(results) else "SOME CHECKS FAILED")
    return 0 if passed == len(results) else 1


if __name__ == "__main__":
    raise SystemExit(asyncio.run(main()))
