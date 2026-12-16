#!/usr/bin/env python3
"""Telegram-controlled Lightpanda browser for Instagram signup automation."""

from __future__ import annotations

import asyncio
import io
import json
import os
import shutil
import subprocess
import threading
import time
import traceback
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import aiohttp.web as web
from playwright.async_api import async_playwright
from telegram import InputFile, Update
from telegram.ext import Application, CommandHandler, ContextTypes

from instagram_flow import InstagramSignup

TOKEN = os.environ.get("TELEGRAM_BOT_TOKEN", "").strip()
ALLOWED_CHAT_ID = int(os.environ.get("ALLOWED_CHAT_ID", "7183111659"))
LIGHTPANDA_BIN = os.environ.get("LIGHTPANDA_BIN", shutil.which("lightpanda") or "/usr/local/bin/lightpanda")
LIGHTPANDA_PORT = int(os.environ.get("LIGHTPANDA_PORT", "9222"))
CDP_URL = os.environ.get("LIGHTPANDA_CDP", f"http://127.0.0.1:{LIGHTPANDA_PORT}")
ACCOUNT_DIR = Path(os.environ.get("ACCOUNT_DIR", "/tmp/instagram-accounts"))
MAX_RETRIES = int(os.environ.get("MAX_RETRIES", "5"))
START_URL = "https://www.instagram.com/accounts/signup/email/"
WEBHOOK_URL = os.environ.get("WEBHOOK_URL", "").strip()
WEBHOOK_SECRET = os.environ.get("WEBHOOK_SECRET", "instagram-bot-webhook").strip()


def start_health_server() -> None:
    port = int(os.environ.get("PORT", "10000"))

    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            body = b"ok\n" if self.path in ("/", "/healthz") else b"not found\n"
            self.send_response(200 if body == b"ok\n" else 404)
            self.send_header("Content-Type", "text/plain")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def log_message(self, *_args):
            pass

    server = ThreadingHTTPServer(("0.0.0.0", port), Handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()


lightpanda_proc: subprocess.Popen | None = None


def _lightpanda_alive() -> bool:
    try:
        with urllib.request.urlopen(f"{CDP_URL}/json/version", timeout=2) as response:
            return response.status == 200
    except Exception:
        return False


def start_lightpanda(force: bool = False) -> subprocess.Popen | None:
    global lightpanda_proc
    if os.environ.get("LIGHTPANDA_CDP"):
        return None
    if not force and lightpanda_proc and lightpanda_proc.poll() is None and _lightpanda_alive():
        return lightpanda_proc
    if lightpanda_proc and lightpanda_proc.poll() is None:
        try:
            lightpanda_proc.terminate()
            lightpanda_proc.wait(timeout=5)
        except Exception:
            try:
                lightpanda_proc.kill()
            except Exception:
                pass
    if not Path(LIGHTPANDA_BIN).exists():
        raise RuntimeError(f"Lightpanda not found: {LIGHTPANDA_BIN}")
    env = dict(os.environ, LIGHTPANDA_DISABLE_TELEMETRY="true")
    lightpanda_proc = subprocess.Popen(
        [LIGHTPANDA_BIN, "serve", "--host", "127.0.0.1", "--port", str(LIGHTPANDA_PORT)],
        env=env,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    for _ in range(60):
        if _lightpanda_alive():
            return lightpanda_proc
        time.sleep(0.5)
    try:
        lightpanda_proc.terminate()
    except Exception:
        pass
    raise RuntimeError("Lightpanda CDP server did not start")


def ensure_lightpanda() -> None:
    if not _lightpanda_alive():
        start_lightpanda(force=True)


class Browser:
    def __init__(self) -> None:
        self.pw = None
        self.browser = None
        self.context = None
        self.page = None
        self.lock = asyncio.Lock()

    async def _reset_locked(self) -> None:
        try:
            if self.browser:
                await self.browser.close()
        except Exception:
            pass
        try:
            if self.pw:
                await self.pw.stop()
        except Exception:
            pass
        self.pw = self.browser = self.context = self.page = None

    async def ensure(self):
        async with self.lock:
            try:
                if self.page and not self.page.is_closed() and self.browser and self.browser.is_connected():
                    await self.page.title()
                    return self.page
            except Exception:
                pass
            await self._reset_locked()
            last_error: Exception | None = None
            for _ in range(3):
                try:
                    ensure_lightpanda()
                    self.pw = await async_playwright().start()
                    self.browser = await self.pw.chromium.connect_over_cdp(CDP_URL)
                    self.context = await self.browser.new_context()
                    self.page = await self.context.new_page()
                    return self.page
                except Exception as exc:
                    last_error = exc
                    await self._reset_locked()
                    try:
                        start_lightpanda(force=True)
                    except Exception:
                        pass
                    await asyncio.sleep(1)
            raise RuntimeError(f"browser reconnect failed: {last_error}")

    async def recover(self):
        async with self.lock:
            await self._reset_locked()
            try:
                start_lightpanda(force=True)
            except Exception:
                pass
        return await self.ensure()

    async def new_session(self):
        async with self.lock:
            try:
                if self.browser and self.browser.is_connected() and self.context:
                    await self.context.close()
                    self.context = await self.browser.new_context()
                    self.page = await self.context.new_page()
                    return self.page
            except Exception:
                pass
        return await self.ensure()

    async def open(self, url: str = START_URL):
        page = await self.ensure()
        await page.goto(url, wait_until="domcontentloaded", timeout=60000)
        await asyncio.sleep(2)
        return page

    async def screenshot(self) -> bytes:
        page = await self.ensure()
        return await page.screenshot(type="png", full_page=False)

    async def status(self) -> str:
        if not self.page or self.page.is_closed():
            return "Browser is closed."
        try:
            title = await self.page.title()
        except Exception:
            return "Browser connection is closed. Send /open or /create to reconnect."
        return f"URL: {self.page.url}\nTitle: {title}"

    async def close(self) -> None:
        async with self.lock:
            await self._reset_locked()


browser = Browser()
active_flow: InstagramSignup | None = None
job_task: asyncio.Task | None = None
loop_stop: asyncio.Event | None = None
keepalive_task: asyncio.Task | None = None
last_job: dict = {"status": "idle", "error": None, "account": None}


def is_connection_error(exc: Exception) -> bool:
    text = str(exc).lower()
    return any(
        marker in text
        for marker in (
            "connection closed",
            "browser has been closed",
            "target closed",
            "target page, context or browser has been closed",
            "websocket",
            "connection refused",
            "driver",
        )
    )


async def keepalive_loop() -> None:
    if not WEBHOOK_URL:
        return
    base = WEBHOOK_URL.split("/telegram/", 1)[0]
    while True:
        try:
            await asyncio.to_thread(urllib.request.urlopen, base + "/healthz", timeout=15)
        except Exception:
            pass
        await asyncio.sleep(240)


def ensure_keepalive() -> None:
    global keepalive_task
    if WEBHOOK_URL and (not keepalive_task or keepalive_task.done()):
        keepalive_task = asyncio.create_task(keepalive_loop())


def allowed(update: Update) -> bool:
    return bool(update.effective_chat and update.effective_chat.id == ALLOWED_CHAT_ID)


async def guard(update: Update) -> bool:
    if allowed(update):
        return True
    if update.message:
        await update.message.reply_text("This bot is private.")
    return False


async def start(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    if not await guard(update):
        return
    await update.message.reply_text(
        "Instagram Account Creator\n\n"
        "/create — create one account and set up 2FA\n"
        "/loop [count] — create accounts continuously until /stop\n"
        "/open — open the Instagram signup page\n"
        "/status — show the current page\n"
        "/screenshot — send a screenshot\n"
        "/stop — stop the running flow\n"
        "/help — this message\n\n"
        "The browser is Lightpanda, so it uses far less RAM than Chromium."
    )


async def help_command(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    await start(update, context)


async def open_command(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    if not await guard(update):
        return
    try:
        await browser.open(START_URL)
        await update.message.reply_text("Opened Instagram signup.\n" + await browser.status())
    except Exception as exc:
        await update.message.reply_text(f"Open failed: {exc}")


async def status_command(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    if not await guard(update):
        return
    await update.message.reply_text(await browser.status())


async def backend_command(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    if not await guard(update):
        return
    lines = [
        f"Render service: {os.environ.get('RENDER_SERVICE_ID') or 'local'}",
        f"Backend URL: {os.environ.get('RENDER_EXTERNAL_URL') or 'local'}",
        f"Job: {last_job.get('status')}",
        f"Loop: {'running' if loop_stop and not loop_stop.is_set() else 'stopped'}",
        f"Browser: {'connected' if browser.browser and browser.browser.is_connected() else 'closed'}",
    ]
    if last_job.get("error"):
        lines.append(f"Last error: {last_job['error'].splitlines()[0]}")
    if last_job.get("account"):
        lines.append(f"Last account: {last_job['account']}")
    await update.message.reply_text("\n".join(lines))


async def screenshot_command(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    if not await guard(update):
        return
    try:
        image = await browser.screenshot()
        await update.message.reply_photo(photo=InputFile(io.BytesIO(image), filename="instagram.png"))
    except Exception as exc:
        await update.message.reply_text(f"Screenshot failed: {exc}")


async def stop_command(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    if not await guard(update):
        return
    global active_flow, job_task, loop_stop, keepalive_task
    if active_flow:
        active_flow.stop.set()
    if loop_stop:
        loop_stop.set()
    if job_task and not job_task.done():
        job_task.cancel()
    if keepalive_task and not keepalive_task.done():
        keepalive_task.cancel()
        keepalive_task = None
    await browser.close()
    await update.message.reply_text("Stopped and closed the browser.")


async def create_one(chat_id: int, context: ContextTypes.DEFAULT_TYPE, notify) -> object:
    global active_flow, last_job
    last_error: Exception | None = None
    last_job = {"status": "running", "error": None, "account": None, "started": time.time()}
    for connection_attempt in range(3):
        try:
            page = await browser.new_session()
            flow = InstagramSignup(
                page,
                notify=notify,
                max_retries=MAX_RETRIES,
                account_dir=ACCOUNT_DIR,
            )
            active_flow = flow
            await notify("Starting signup. This can take several minutes.")
            account = await flow.run()
            last_job = {
                "status": "done",
                "error": None,
                "account": account.username,
                "twofa": bool(account.twofa_secret),
                "finished": time.time(),
            }
            payload = json.dumps(account.as_json(), indent=2).encode()
            await context.bot.send_document(
                chat_id=chat_id,
                document=InputFile(io.BytesIO(payload), filename=f"{account.username}.json"),
                caption=f"Created @{account.username}\n2FA: {'set' if account.twofa_secret else 'not set'}",
            )
            return account
        except asyncio.CancelledError:
            raise
        except Exception as exc:
            last_error = exc
            page_text = ""
            try:
                if page and not page.is_closed():
                    page_text = (await page.inner_text("body"))[:4000]
            except Exception:
                pass
            last_job = {
                "status": "failed",
                "error": str(exc),
                "traceback": traceback.format_exc(),
                "page_text": page_text,
                "account": None,
                "finished": time.time(),
            }
            if is_connection_error(exc) and connection_attempt < 2:
                await notify(f"Browser connection lost; reconnecting ({connection_attempt + 1}/3)…")
                try:
                    await browser.recover()
                except Exception as recover_exc:
                    last_error = recover_exc
                await asyncio.sleep(2)
                continue
            raise
        finally:
            active_flow = None
    raise last_error or RuntimeError("signup failed")


async def create_command(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    if not await guard(update):
        return
    global job_task
    if job_task and not job_task.done():
        await update.message.reply_text("A signup is already running. Use /stop first.")
        return

    chat_id = update.effective_chat.id
    ensure_keepalive()

    async def notify(message: str) -> None:
        try:
            await context.bot.send_message(chat_id=chat_id, text=message[:3900])
        except Exception:
            pass

    async def run() -> None:
        try:
            await create_one(chat_id, context, notify)
        except asyncio.CancelledError:
            pass
        except Exception as exc:
            await notify(f"Signup failed: {exc}")

    job_task = asyncio.create_task(run())
    await update.message.reply_text("Signup task started.")


async def loop_command(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    if not await guard(update):
        return
    global job_task, loop_stop
    if job_task and not job_task.done():
        await update.message.reply_text("A signup or loop is already running. Use /stop first.")
        return

    count = 0
    if context.args:
        try:
            count = max(1, min(100, int(context.args[0])))
        except ValueError:
            await update.message.reply_text("Usage: /loop [count] — omit count to run until /stop.")
            return

    chat_id = update.effective_chat.id
    stop_event = asyncio.Event()
    loop_stop = stop_event
    ensure_keepalive()

    async def notify(message: str) -> None:
        try:
            await context.bot.send_message(chat_id=chat_id, text=message[:3900])
        except Exception:
            pass

    async def run() -> None:
        global loop_stop
        completed = 0
        failures = 0
        try:
            while not stop_event.is_set():
                try:
                    await create_one(chat_id, context, notify)
                    completed += 1
                    failures = 0
                except asyncio.CancelledError:
                    raise
                except Exception as exc:
                    failures += 1
                    await notify(f"Loop attempt failed: {exc}")
                    if failures >= 3:
                        await notify("Loop stopped after 3 consecutive failures.")
                        break
                if count and completed >= count:
                    await notify(f"Loop finished: {completed} account(s).")
                    break
                await asyncio.sleep(3)
            else:
                await notify("Loop stopped.")
        except asyncio.CancelledError:
            pass
        finally:
            loop_stop = None

    job_task = asyncio.create_task(run())
    target = f"{count} account(s)" if count else "until /stop"
    await update.message.reply_text(f"Loop started: {target}.")


async def run_webhook(application: Application) -> None:
    await application.initialize()
    await application.start()
    path = f"/telegram/{WEBHOOK_SECRET}"

    async def health(_request):
        return web.Response(text="ok\n")

    async def diag(_request):
        result = {
            "lightpanda_alive": _lightpanda_alive(),
            "lightpanda_pid": lightpanda_proc.pid if lightpanda_proc else None,
            "lightpanda_returncode": lightpanda_proc.poll() if lightpanda_proc else None,
            "browser_connected": bool(browser.browser and browser.browser.is_connected()),
            "page_url": browser.page.url if browser.page and not browser.page.is_closed() else None,
            "page_text": (
                (await browser.page.inner_text("body"))[:4000]
                if browser.page and not browser.page.is_closed()
                else None
            ),
            "locator_counts": (
                {
                    "inputs": await browser.page.locator("input").count(),
                    "textareas": await browser.page.locator("textarea").count(),
                    "full_name": await browser.page.get_by_label("Full name", exact=False).count(),
                    "full_name_value": (
                        await browser.page.get_by_label("Full name", exact=False).first.input_value()
                        if await browser.page.get_by_label("Full name", exact=False).count()
                        else ""
                    ),
                    "forms": await browser.page.locator("form").count(),
                    "buttons": await browser.page.get_by_role("button").count(),
                }
                if browser.page and not browser.page.is_closed()
                else None
            ),
            "submit_probe": (
                await browser.page.evaluate(
                    """() => Array.from(document.querySelectorAll('button,[role="button"],input[type="submit"],div,span,a')).filter((el) => ((el.innerText || el.value || '').trim().toLowerCase() === 'submit')).slice(0, 10).map((el) => {
                        const r = el.getBoundingClientRect();
                        return {tag: el.tagName, role: el.getAttribute('role') || '', type: el.type || '', disabled: !!el.disabled, ariaDisabled: el.getAttribute('aria-disabled'), text: (el.innerText || el.value || '').trim(), x: r.x, y: r.y, w: r.width, h: r.height};
                    })"""
                )
                if browser.page and not browser.page.is_closed()
                else None
            ),
            "name_probe": (
                await browser.page.evaluate(
                    """() => Array.from(document.querySelectorAll('textarea,[contenteditable],[role="textbox"],[aria-label*="name" i],[placeholder*="name" i]')).map((el) => ({
                        tag: el.tagName, role: el.getAttribute('role') || '', aria: el.getAttribute('aria-label') || '',
                        placeholder: el.getAttribute('placeholder') || '', editable: !!el.isContentEditable,
                        text: (el.innerText || '').trim().slice(0, 80)
                    })).slice(0, 40)"""
                )
                if browser.page and not browser.page.is_closed()
                else None
            ),
            "form_values": (
                await browser.page.evaluate(
                    """() => Array.from(document.querySelectorAll('input,select,button')).map((el) => ({
                        tag: el.tagName, type: el.type || '', name: el.name || '',
                        aria: el.getAttribute('aria-label') || '', value: el.value || '',
                        text: (el.innerText || '').trim().slice(0, 40), disabled: !!el.disabled
                    })).slice(0, 80)"""
                )
                if browser.page and not browser.page.is_closed()
                else None
            ),
            "job_running": bool(job_task and not job_task.done()),
            "last_job": last_job,
            "loop_running": bool(loop_stop and not loop_stop.is_set()),
            "render_service_id": os.environ.get("RENDER_SERVICE_ID"),
            "render_external_url": os.environ.get("RENDER_EXTERNAL_URL"),
        }
        try:
            result["meminfo"] = {
                line.split(":")[0]: line.split(":")[1].strip()
                for line in Path("/proc/meminfo").read_text().splitlines()[:4]
            }
            result["self_status"] = [
                line.strip()
                for line in Path("/proc/self/status").read_text().splitlines()
                if line.startswith(("VmRSS:", "Threads:", "FDSize:"))
            ]
        except Exception:
            pass
        try:
            from playwright._impl._driver import compute_driver_executable, get_driver_env

            node_path, cli_path = compute_driver_executable()
            for name, argv in (
                ("node", [node_path, "--version"]),
                ("driver", [node_path, cli_path, "--version"]),
            ):
                proc = subprocess.run(
                    argv,
                    env=get_driver_env(),
                    capture_output=True,
                    text=True,
                    timeout=30,
                )
                result[f"{name}_returncode"] = proc.returncode
                result[f"{name}_stdout"] = proc.stdout[-1000:]
                result[f"{name}_stderr"] = proc.stderr[-2000:]
            ldd = subprocess.run(["ldd", node_path], capture_output=True, text=True, timeout=30)
            result["node_ldd"] = (ldd.stdout + ldd.stderr)[-2000:]
        except Exception:
            result["driver_check_error"] = traceback.format_exc()
        probe = Browser()
        try:
            page = await probe.new_session()
            await page.goto("https://example.com", wait_until="domcontentloaded", timeout=60000)
            result["probe_title"] = await page.title()
            result["probe_url"] = page.url
        except Exception:
            result["probe_error"] = traceback.format_exc()
        finally:
            try:
                await probe.close()
            except Exception:
                pass
        return web.json_response(result)

    async def telegram(request):
        if request.headers.get("X-Telegram-Bot-Api-Secret-Token") != WEBHOOK_SECRET:
            return web.Response(status=403)
        data = await request.json()
        update = Update.de_json(data, application.bot)
        await application.process_update(update)
        return web.Response(text="ok")

    app = web.Application()
    app.router.add_get("/", health)
    app.router.add_get("/healthz", health)
    app.router.add_get(f"/diag/{WEBHOOK_SECRET}", diag)
    app.router.add_post(path, telegram)
    runner = web.AppRunner(app)
    await runner.setup()
    site = web.TCPSite(runner, "0.0.0.0", int(os.environ.get("PORT", "10000")))
    await site.start()
    await application.bot.set_webhook(
        url=WEBHOOK_URL,
        secret_token=WEBHOOK_SECRET,
        allowed_updates=Update.ALL_TYPES,
    )
    print(f"webhook listening on {WEBHOOK_URL}", flush=True)
    await asyncio.Event().wait()


def main() -> None:
    if not TOKEN:
        raise SystemExit("TELEGRAM_BOT_TOKEN is required")
    start_lightpanda()
    ACCOUNT_DIR.mkdir(parents=True, exist_ok=True)
    application = Application.builder().token(TOKEN).build()
    application.add_handler(CommandHandler("start", start))
    application.add_handler(CommandHandler("help", help_command))
    application.add_handler(CommandHandler("open", open_command))
    application.add_handler(CommandHandler("status", status_command))
    application.add_handler(CommandHandler("backend", backend_command))
    application.add_handler(CommandHandler("screenshot", screenshot_command))
    application.add_handler(CommandHandler("stop", stop_command))
    application.add_handler(CommandHandler("create", create_command))
    application.add_handler(CommandHandler("loop", loop_command))
    if WEBHOOK_URL:
        asyncio.run(run_webhook(application))
    else:
        start_health_server()
        application.run_polling(allowed_updates=Update.ALL_TYPES)


if __name__ == "__main__":
    main()
