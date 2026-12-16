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


def start_lightpanda() -> subprocess.Popen | None:
    if os.environ.get("LIGHTPANDA_CDP"):
        return None
    if not Path(LIGHTPANDA_BIN).exists():
        raise RuntimeError(f"Lightpanda not found: {LIGHTPANDA_BIN}")
    env = dict(os.environ, LIGHTPANDA_DISABLE_TELEMETRY="true")
    proc = subprocess.Popen(
        [LIGHTPANDA_BIN, "serve", "--host", "127.0.0.1", "--port", str(LIGHTPANDA_PORT)],
        env=env,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    for _ in range(60):
        try:
            with urllib.request.urlopen(f"{CDP_URL}/json/version", timeout=1) as response:
                if response.status == 200:
                    return proc
        except Exception:
            pass
        time.sleep(0.5)
    proc.terminate()
    raise RuntimeError("Lightpanda CDP server did not start")


class Browser:
    def __init__(self) -> None:
        self.pw = None
        self.browser = None
        self.context = None
        self.page = None
        self.lock = asyncio.Lock()

    async def ensure(self):
        async with self.lock:
            if self.page and not self.page.is_closed():
                return self.page
            self.pw = await async_playwright().start()
            self.browser = await self.pw.chromium.connect_over_cdp(CDP_URL)
            self.context = await self.browser.new_context()
            self.page = await self.context.new_page()
            return self.page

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
            title = ""
        return f"URL: {self.page.url}\nTitle: {title}"

    async def close(self) -> None:
        async with self.lock:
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


browser = Browser()
active_flow: InstagramSignup | None = None
create_task: asyncio.Task | None = None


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
    global active_flow
    if active_flow:
        active_flow.stop.set()
    await browser.close()
    await update.message.reply_text("Stopped and closed the browser.")


async def create_command(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    if not await guard(update):
        return
    global active_flow, create_task
    if create_task and not create_task.done():
        await update.message.reply_text("A signup is already running. Use /stop first.")
        return

    chat_id = update.effective_chat.id

    async def notify(message: str) -> None:
        try:
            await context.bot.send_message(chat_id=chat_id, text=message[:3900])
        except Exception:
            pass

    async def run() -> None:
        global active_flow
        flow = None
        try:
            page = await browser.ensure()
            flow = InstagramSignup(
                page,
                notify=notify,
                max_retries=MAX_RETRIES,
                account_dir=ACCOUNT_DIR,
            )
            active_flow = flow
            await notify("Starting signup. This can take several minutes.")
            account = await flow.run()
            data = account.as_json()
            payload = json.dumps(data, indent=2).encode()
            await context.bot.send_document(
                chat_id=chat_id,
                document=InputFile(io.BytesIO(payload), filename=f"{account.username}.json"),
                caption=f"Created @{account.username}\n2FA: {'set' if account.twofa_secret else 'not set'}",
            )
        except Exception as exc:
            await notify(f"Signup failed: {exc}")
        finally:
            active_flow = None

    create_task = asyncio.create_task(run())
    await update.message.reply_text("Signup task started.")


async def run_webhook(application: Application) -> None:
    await application.initialize()
    await application.start()
    path = f"/telegram/{WEBHOOK_SECRET}"

    async def health(_request):
        return web.Response(text="ok\n")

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
    application.add_handler(CommandHandler("screenshot", screenshot_command))
    application.add_handler(CommandHandler("stop", stop_command))
    application.add_handler(CommandHandler("create", create_command))
    if WEBHOOK_URL:
        asyncio.run(run_webhook(application))
    else:
        start_health_server()
        application.run_polling(allowed_updates=Update.ALL_TYPES)


if __name__ == "__main__":
    main()
