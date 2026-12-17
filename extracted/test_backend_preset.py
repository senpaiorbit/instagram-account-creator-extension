#!/usr/bin/env python3
"""
Render backend preset test.

Mocks the bridge REST API and verifies the popup:
  * defaults to the bridge URL and the mock 2FA key
  * creates a session with X-Key + X-Client-Id
  * clicks Tasks -> Create Inst -> Start
  * reads the bot's account details and starts the Instagram signup
  * can test/stop the session

Run: IG_TEST_HEADLESS=1 python3 test_backend_preset.py
"""

import asyncio
import json
import os

from playwright.async_api import async_playwright

EXT = os.path.dirname(os.path.abspath(__file__))
PROFILE = "/tmp/opencode/igext_backend_profile"
BASE = "https://telegram-userbot-bridge-dhcr.onrender.com"
HEADLESS = os.environ.get("IG_TEST_HEADLESS") == "1"

results = []


def is_session_call(call):
    return call["url"].split("?")[0].endswith("/api/v1/sessions")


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
        suspended = False
        auth_duplicated = False

        async def handler(route):
            req = route.request
            calls.append({
                "method": req.method,
                "url": req.url,
                "key": req.headers.get("x-key"),
                "client": req.headers.get("x-client-id"),
                "body": req.post_data,
            })
            if suspended and req.url.endswith("/health"):
                await route.fulfill(
                    status=503,
                    content_type="text/html",
                    body=(
                        "<!DOCTYPE html><html><head><title>Service Suspended</title></head>"
                        "<body>This service has been suspended by its owner.</body></html>"
                    ),
                )
            elif auth_duplicated and req.url.endswith("/health"):
                await route.fulfill(
                    status=502,
                    content_type="application/json",
                    body=json.dumps({
                        "error": "Telegram rejected the screen fetch (AuthKeyDuplicatedError)",
                        "code": "telegram_error",
                    }),
                )
            elif req.url.split("?")[0].endswith("/api/v1/sessions"):
                body = {"session_id": "s_test1234", "status": "active"}
                await route.fulfill(status=201, content_type="application/json", body=json.dumps(body))
            elif "/flows/create-task" in req.url:
                account = {
                    "id": "m_account",
                    "sequence": 1,
                    "direction": "in",
                    "text": (
                        "First name: Daniel Berigep\n"
                        "Login: beqigep\n"
                        "Password: KBd09b088Vh\n"
                        "Email: shaohao.nin@outlook.com"
                    ),
                    "buttons": [["📥 Get code"], ["❌ Cancel"]],
                    "codes": [],
                }
                body = {
                    "session_id": "s_test1234",
                    "status": "completed",
                    "captures": {},
                    "next_cursor": 1,
                    "steps": [
                        {"action": "click", "label": "Start", "status": "done", "codes": [], "message": account},
                    ],
                    "messages": [account],
                }
                await route.fulfill(status=200, content_type="application/json", body=json.dumps(body))
            elif req.url.endswith("/stop"):
                body = {"session_id": "s_test1234", "status": "stopped", "message": "stopped"}
                await route.fulfill(status=200, content_type="application/json", body=json.dumps(body))
            else:
                body = {
                    "status": "ok",
                    "service": "telegram-userbot-bridge",
                    "telegram": {"connected": True, "target_configured": True},
                }
                await route.fulfill(status=200, content_type="application/json", body=json.dumps(body))

        await ctx.route(BASE + "/**", handler)
        await ctx.route(
            "https://www.instagram.com/**",
            lambda route: route.fulfill(
                status=200,
                content_type="text/html",
                body="<!doctype html><html><head><title>Instagram</title></head><body></body></html>",
            ),
        )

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
        await ctx.service_workers[0].evaluate(
            """async () => {
              await chrome.storage.local.set({
                ig_backend_url: 'https://telegram-userbot-bridge-dhcr.onrender.com',
                ig_backend_twofa: 'rnd_jzIfJRf9nWnzP4sQ1pW1Ax4ErMLv',
              });
              await chrome.storage.local.remove('ig_backend_key');
            }"""
        )
        popup = await ctx.new_page()
        popup.on("pageerror", lambda e: errors.append(str(e)))
        await popup.goto(f"chrome-extension://{ext_id}/popup.html")
        await popup.wait_for_timeout(1000)

        check("backend URL defaults to the bridge", (await popup.locator("#backendUrl").input_value()) == BASE)
        check(
            "mock 2FA key is preset",
            (await popup.locator("#backendTwofa").input_value()) == "rnd_XKCMd5WEk1pekpjGO1uvohiBOEpB",
        )

        check("X-Key field is blank for the built-in key", (await popup.locator("#backendKey").input_value()) == "")

        await popup.locator("#backendRun").click()
        for _ in range(120):
            if (await popup.locator("#backendBadge").inner_text()).strip() in ("started", "error"):
                break
            await popup.wait_for_timeout(250)

        check("preset starts the signup", (await popup.locator("#backendBadge").inner_text()).strip() == "started")
        result = await popup.locator("#backendResult").inner_text()
        check(
            "account details rendered",
            "Daniel Berigep" in result and "beqigep" in result and "shaohao.nin@outlook.com" in result,
        )

        first_session = next((c for c in calls if is_session_call(c)), None)
        check("built-in X-Key used", bool(first_session and len(first_session["key"] or "") == 64))
        check("client id sent", bool(first_session and first_session["client"] == "ig-extension"))
        check("session uses IG flow", bool(first_session and "flow=IG" in first_session["url"]))

        # A typed key must override the built-in one.
        await popup.locator("#backendKey").fill("test-key")
        before = len([c for c in calls if is_session_call(c)])
        await popup.locator("#backendRun").click()
        for _ in range(60):
            now = len([c for c in calls if is_session_call(c)])
            if now > before:
                break
            await popup.wait_for_timeout(250)
        session_calls = [c for c in calls if is_session_call(c)]
        check("typed X-Key overrides the built-in one", session_calls[-1]["key"] == "test-key")

        flow_call = next((c for c in calls if "/flows/create-task" in c["url"]), None)
        flow_body = json.loads(flow_call["body"]) if flow_call and flow_call["body"] else {}
        check("flow sends the 2FA key", flow_body.get("twofa_key") == "rnd_XKCMd5WEk1pekpjGO1uvohiBOEpB")
        check("flow presses Create Task", flow_body.get("create_button") == "Create Task")
        labels = [step.get("label") for step in flow_body.get("steps", [])]
        check("flow follows the current bot menu", labels[:3] == ["Tasks", "Create Inst", "Start"])

        await popup.locator("#backendTest").click()
        for _ in range(20):
            text = await popup.locator("#backendStatus").inner_text()
            if "Connected to" in text or "failed" in text:
                break
            await popup.wait_for_timeout(250)
        check("connection test works", "Connected to" in (await popup.locator("#backendStatus").inner_text()))

        suspended = True
        await popup.locator("#backendTest").click()
        for _ in range(20):
            text = await popup.locator("#backendStatus").inner_text()
            if "failed" in text:
                break
            await popup.wait_for_timeout(250)
        status = await popup.locator("#backendStatus").inner_text()
        check(
            "suspended backend shows a clean error",
            "suspended by its owner" in status and "<!DOCTYPE" not in status,
            status,
        )

        suspended = False
        auth_duplicated = True
        await popup.locator("#backendTest").click()
        for _ in range(20):
            text = await popup.locator("#backendStatus").inner_text()
            if "failed" in text:
                break
            await popup.wait_for_timeout(250)
        status = await popup.locator("#backendStatus").inner_text()
        check(
            "duplicated Telegram session shows a clean error",
            "session is duplicated" in status and "AuthKeyDuplicatedError" not in status,
            status,
        )

        await popup.locator("#backendStop").click()
        await popup.wait_for_timeout(600)
        check("stop calls the session endpoint", any(c["url"].endswith("/stop") for c in calls))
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
