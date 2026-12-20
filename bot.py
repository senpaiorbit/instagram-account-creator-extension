#!/usr/bin/env python3
"""Telegram-controlled Lightpanda browser for Instagram signup automation."""

from __future__ import annotations

import asyncio
import base64
import io
import json
import os
import shutil
import random
import re
import subprocess
import threading
import time
import traceback
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

import aiohttp
import aiohttp.web as web
from playwright.async_api import async_playwright
from telegram import InputFile, Update
from telegram.ext import Application, CommandHandler, ContextTypes

from instagram_flow import Account, InstagramSignup
from otp_farm import FacebookOTPFarm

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
LIVE_SECRET = os.environ.get("LIVE_SECRET", WEBHOOK_SECRET).strip()
BROWSER_MODE = os.environ.get("BROWSER_MODE", "lightpanda").strip().lower()


def live_url() -> str:
    base = (os.environ.get("RENDER_EXTERNAL_URL") or "https://instagram-account-creator-bot.onrender.com").rstrip("/")
    return f"{base}/live/{LIVE_SECRET}"
EXT_BACKEND_URL = os.environ.get("EXT_BACKEND_URL", "https://telegram-userbot-bridge-dhcr.onrender.com").rstrip("/")
EXT_BACKEND_KEY = os.environ.get(
    "EXT_BACKEND_KEY",
    "gbdgHI98RD7cDhts6uzlrjcr_aL-aLe60LaYJhUjh9jZL5o0lZj3uY-7gaONq_YE",
).strip()
EXT_BACKEND_TWOFA = os.environ.get("EXT_BACKEND_TWOFA", "rnd_jzIfJRf9nWnzP4sQ1pW1Ax4ErMLv").strip()
EXT_BACKEND_CLIENT_ID = "ig-extension"
ext_session_id = ""
ext_cursor = 0
ext_last: dict = {}
backend_account: dict = {}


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

    async def _apply_stealth(self, page) -> None:
        try:
            from playwright_stealth import Stealth

            await Stealth().apply_stealth_async(page)
        except Exception:
            try:
                from playwright_stealth import stealth_async

                await stealth_async(page)
            except Exception:
                pass
        try:
            await page.add_init_script(
                """
                Object.defineProperty(navigator, 'webdriver', {get: () => undefined});
                Object.defineProperty(navigator, 'languages', {get: () => ['en-US', 'en']});
                Object.defineProperty(navigator, 'plugins', {get: () => [1, 2, 3, 4, 5]});
                window.chrome = window.chrome || {runtime: {}};
                """
            )
        except Exception:
            pass

    async def _launch_chromium(self):
        self.pw = await async_playwright().start()
        self.browser = await self.pw.chromium.launch(
            headless=True,
            args=[
                "--no-sandbox",
                "--disable-setuid-sandbox",
                "--disable-dev-shm-usage",
                "--disable-blink-features=AutomationControlled",
                "--disable-background-timer-throttling",
                "--disable-renderer-backgrounding",
                "--disable-backgrounding-occluded-windows",
                "--no-first-run",
            ],
            ignore_default_args=["--enable-automation"],
        )
        self.context = await self.browser.new_context(
            viewport={"width": 1280, "height": 720},
            locale="en-US",
            timezone_id="America/New_York",
            user_agent=(
                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 "
                "(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
            ),
            extra_http_headers={"Accept-Language": "en-US,en;q=0.9"},
        )
        self.page = await self.context.new_page()
        await self._apply_stealth(self.page)
        return self.page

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
                    if BROWSER_MODE in ("chromium", "chrome"):
                        return await self._launch_chromium()
                    ensure_lightpanda()
                    self.pw = await async_playwright().start()
                    self.browser = await self.pw.chromium.connect_over_cdp(CDP_URL)
                    self.context = await self.browser.new_context()
                    self.page = await self.context.new_page()
                    return self.page
                except Exception as exc:
                    last_error = exc
                    await self._reset_locked()
                    if BROWSER_MODE not in ("chromium", "chrome"):
                        try:
                            start_lightpanda(force=True)
                        except Exception:
                            pass
                    await asyncio.sleep(1)
            raise RuntimeError(f"browser reconnect failed: {last_error}")

    async def recover(self):
        async with self.lock:
            await self._reset_locked()
            if BROWSER_MODE not in ("chromium", "chrome"):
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

    async def click_at(self, x: float, y: float) -> None:
        page = await self.ensure()
        await page.mouse.click(x, y)

    async def press_key(self, key: str) -> None:
        page = await self.ensure()
        await page.keyboard.press(key)

    async def type_text(self, text: str) -> None:
        page = await self.ensure()
        await page.keyboard.type(text)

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
otp_task: asyncio.Task | None = None
otp_worker: FacebookOTPFarm | None = None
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
        "/otp — receive Facebook SMS OTPs with three mobile windows\n"
        "/otpstop — stop the OTP farm\n"
        "/otpstatus — show the OTP farm state\n"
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




async def _extension_request(method: str, path: str, body: dict | None = None, *, key: bool = True, timeout: int = 30):
    headers = {"Accept": "application/json", "X-Client-Id": EXT_BACKEND_CLIENT_ID}
    if key and EXT_BACKEND_KEY:
        headers["X-Key"] = EXT_BACKEND_KEY
    if body is not None:
        headers["Content-Type"] = "application/json"
    async with aiohttp.ClientSession() as session:
        async with session.request(
            method,
            EXT_BACKEND_URL + path,
            headers=headers,
            json=body,
            timeout=aiohttp.ClientTimeout(total=timeout),
        ) as response:
            text = await response.text()
            try:
                data = json.loads(text) if text else None
            except Exception:
                data = text
            if response.status >= 400:
                raise RuntimeError(f"HTTP {response.status}: {data}")
            return data


async def extension_health() -> dict:
    return await _extension_request("GET", "/health", key=False, timeout=30)


async def extension_session() -> str:
    global ext_session_id, ext_cursor
    if ext_session_id:
        return ext_session_id
    data = await _extension_request("POST", "/api/v1/sessions", {"label": "ig-extension"}, timeout=45)
    ext_session_id = str((data or {}).get("session_id") or "")
    ext_cursor = 0
    if not ext_session_id:
        raise RuntimeError("extension backend returned no session id")
    return ext_session_id


async def extension_command(text: str, timeout: int = 25) -> str:
    global ext_cursor
    session_id = await extension_session()
    for attempt in range(2):
        try:
            await _extension_request(
                "POST",
                f"/api/v1/sessions/{session_id}/messages",
                {"text": text},
                timeout=45,
            )
            break
        except RuntimeError as exc:
            if "conversation_busy" in str(exc) and attempt == 0:
                await asyncio.sleep(35)
                continue
            raise
    deadline = time.monotonic() + timeout
    while time.monotonic() < deadline:
        data = await _extension_request(
            "GET",
            f"/api/v1/sessions/{session_id}/messages?after={ext_cursor}&limit=50",
            timeout=30,
        )
        messages = (data or {}).get("messages") or []
        ext_cursor = int((data or {}).get("next_cursor") or ext_cursor)
        for message in messages:
            reply = str((message or {}).get("text") or "").strip()
            direction = str((message or {}).get("direction") or "").lower()
            if reply and direction != "out":
                return reply
        await asyncio.sleep(1)
    return ""


async def _extension_flow(steps: list[dict], timeout: int = 420) -> dict:
    session_id = await extension_session()
    return await _extension_request(
        "POST",
        f"/api/v1/sessions/{session_id}/flows/create-task",
        {
            "twofa_key": EXT_BACKEND_TWOFA,
            "create_button": "Create Task",
            "timeout_seconds": 30,
            "steps": steps,
        },
        timeout=timeout,
    )


def _flow_text(data: dict) -> str:
    texts = []
    for step in (data or {}).get("steps") or []:
        texts.append(str((step.get("message") or {}).get("text") or ""))
    for message in (data or {}).get("messages") or []:
        texts.append(str(message.get("text") or ""))
    return "\n".join(texts)


async def extension_preset() -> dict:
    global backend_account, ext_session_id, ext_cursor
    ext_session_id = ""
    ext_cursor = 0
    try:
        await extension_command("❌ Cancel", timeout=15)
    except Exception as exc:
        ext_last = {"command": "❌ Cancel", "error": str(exc), "at": time.time()}
    data = await _extension_flow(
        [
            {"action": "click", "label": "Tasks", "wait_seconds": 10, "optional": True},
            {"action": "click", "label": "Create Inst", "wait_seconds": 10, "optional": True},
            {"action": "click", "label": "Start", "wait_seconds": 30, "optional": True},
        ]
    )
    def parse(blob: str) -> dict:
        def pick(pattern: str) -> str:
            match = re.search(pattern, blob, re.I)
            return match.group(1).strip() if match else ""

        return {
            "session": ext_session_id,
            "name": pick(r"First name:\s*([^\n]+)"),
            "username": pick(r"Login:\s*([^\s\n]+)"),
            "password": pick(r"Password:\s*([^\s\n]+)"),
            "email": pick(r"Email:\s*([^\s\n]+)"),
        }

    account = parse(_flow_text(data))
    deadline = time.monotonic() + 180
    while not (account["email"] and account["username"]) and time.monotonic() < deadline:
        await asyncio.sleep(3)
        messages = await _extension_request(
            "GET",
            f"/api/v1/sessions/{ext_session_id}/messages?after=0&limit=50",
            timeout=30,
        )
        account = parse(_flow_text(messages))
    if account["email"] and account["username"]:
        backend_account = account
    return account


async def extension_code(digits: int = 6) -> str:
    label = "Get code" if digits == 6 else "Get extra email code"
    data = await _extension_flow(
        [{"action": "click", "label": label, "wait_seconds": 45, "optional": True}],
        timeout=120,
    )
    blob = _flow_text(data)
    match = re.search(rf"(?<!\d)(\d{{{digits}}})(?!\d)", blob)
    if match:
        return match.group(1)

    session_id = await extension_session()
    deadline = time.monotonic() + 90
    while time.monotonic() < deadline:
        messages = await _extension_request(
            "GET",
            f"/api/v1/sessions/{session_id}/messages?after=0&limit=50",
            timeout=30,
        )
        blob = _flow_text(messages)
        match = re.search(rf"(?<!\d)(\d{{{digits}}})(?!\d)", blob)
        if match:
            return match.group(1)
        await asyncio.sleep(2)
    return ""


async def _extension_message_list(session_id: str) -> list[dict]:
    data = await _extension_request(
        "GET", f"/api/v1/sessions/{session_id}/messages?after=0&limit=100", timeout=30
    )
    return list((data or {}).get("messages") or [])


def _message_buttons(messages: list[dict]) -> list[str]:
    out: list[str] = []
    for message in messages:
        for row in message.get("buttons") or []:
            for button in (row if isinstance(row, list) else [row]):
                label = str((button or {}).get("text") if isinstance(button, dict) else button or "").strip()
                if label and label not in out:
                    out.append(label)
    return out


def _message_phones(messages: list[dict]) -> list[str]:
    phones: list[str] = []
    for message in messages:
        text = str(message.get("text") or "")
        for match in re.finditer(r"\+?\d[\d\s()-]{6,20}", text):
            digits = re.sub(r"\D", "", match.group(0))
            if 10 <= len(digits) <= 15:
                phone = "+" + digits
                if phone not in phones:
                    phones.append(phone)
        for label in _message_buttons([message]):
            for match in re.finditer(r"\+?\d[\d\s()-]{6,20}", label):
                digits = re.sub(r"\D", "", match.group(0))
                if 10 <= len(digits) <= 15:
                    phone = "+" + digits
                    if phone not in phones:
                        phones.append(phone)
    return phones


async def _extension_otp_session() -> str:
    global ext_session_id, ext_cursor
    await _extension_request("POST", "/api/v1/target", {"username": "EARNOTPPANELBOT"}, timeout=30)
    if ext_session_id:
        try:
            await _extension_request("GET", f"/api/v1/sessions/{ext_session_id}", timeout=20)
        except RuntimeError as exc:
            if "session_not_found" not in str(exc):
                raise
            ext_session_id = ""
            ext_cursor = 0
    return await extension_session()


COUNTRY_RE = re.compile(
    r"^(?:[^A-Za-z]*)(United|Germany|Italy|Bangladesh|Guinea|France|Spain|"
    r"Netherlands|Poland|Portugal|Sweden|Norway|Denmark|Finland|Austria|Belgium|"
    r"Switzerland|Ireland|Canada|Australia|India|Pakistan|Nigeria|Kenya|South Africa|"
    r"Brazil|Mexico|Argentina|Turkey|Egypt|Morocco|Algeria|Tunisia|Indonesia|"
    r"Philippines|Vietnam|Thailand|Malaysia|Singapore|Japan|South Korea|Yemen|Namibia)\b",
    re.I,
)


def _latest_incoming(messages: list[dict]) -> dict:
    fallback = {}
    for message in reversed(messages):
        if str(message.get("direction") or "").lower() == "out":
            continue
        if message.get("buttons"):
            return message
        if not fallback:
            fallback = message
    return fallback


def _country_labels(labels: list[str]) -> list[str]:
    return [label for label in labels if COUNTRY_RE.match(label)]


def _latest_assigned(messages: list[dict]) -> tuple[list[str], str]:
    for message in reversed(messages):
        text = str(message.get("text") or "")
        if "Numbers Assigned" in text or "waiting for OTP" in text.lower():
            numbers = _message_phones([message])
            if len(numbers) >= 3:
                return numbers, text
    return [], ""


async def otp_numbers() -> dict:
    session_id = await _extension_otp_session()
    await extension_command("/start", timeout=25)
    messages = await _extension_message_list(session_id)
    latest = _latest_incoming(messages)
    countries = _country_labels(_message_buttons([latest]))
    if not countries:
        change = next(
            (label for label in _message_buttons([latest]) if re.search(r"change country", label, re.I)),
            "",
        )
        if change:
            await _extension_flow([{"action": "click", "label": change, "wait_seconds": 10}], timeout=90)
            await asyncio.sleep(2)
            messages = await _extension_message_list(session_id)
            latest = _latest_incoming(messages)
            countries = _country_labels(_message_buttons([latest]))
    if not countries:
        raise RuntimeError("The panel did not show a country menu")
    country = random.choice(countries)
    await _extension_flow(
        [{"action": "click", "label": country, "wait_seconds": 20}],
        timeout=90,
    )
    await asyncio.sleep(2)
    messages = await _extension_message_list(session_id)
    numbers, status_text = _latest_assigned(messages)
    status = await otp_status()
    if len(numbers) < 3:
        numbers = list(status.get("numbers") or [])
        status_text = status.get("text", "")
    if len(numbers) < 3:
        numbers = _message_phones(messages)
    if len(numbers) < 3:
        raise RuntimeError("The panel returned fewer than three numbers")
    return {
        "country": country,
        "numbers": numbers[:3],
        "status_text": status_text,
        "otp_count": status.get("otp_count", 0),
    }


async def otp_status() -> dict:
    session_id = await _extension_otp_session()
    text = await extension_command("STATUS", timeout=25)
    numbers = _message_phones([{"text": text}])
    match = re.search(r"OTPs? on these numbers:\s*(\d+)", text, re.I)
    return {"text": text, "numbers": numbers, "otp_count": int(match.group(1)) if match else 0}


async def otp_poll(seen: set[str]) -> dict | None:
    session_id = await _extension_otp_session()
    messages = await _extension_message_list(session_id)
    for message in reversed(messages):
        if str(message.get("direction") or "").lower() != "in":
            continue
        text = str(message.get("text") or "").strip()
        if re.search(r"YOUR STATUS|OTPs? on these numbers|waiting for OTP", text, re.I):
            continue
        message_id = str(message.get("id") or message.get("sequence") or text)
        if message_id in seen:
            continue
        code = ""
        match = re.search(r"(?:otp|code|verification|confirmation)\D*(\d{4,8})", text, re.I)
        if match:
            code = match.group(1)
        if not code:
            match = re.fullmatch(r"\D*(\d{4,8})\D*", text)
            if match:
                code = match.group(1)
        if not code:
            for label in _message_buttons([message]):
                match = re.search(r"(?:🔑|otp|code|verification)\D*(\d{4,8})", label, re.I) or re.fullmatch(r"\D*(\d{4,8})\D*", label)
                if match:
                    code = match.group(1)
                    break
        if not code:
            continue
        phones = _message_phones([message])
        seen.add(message_id)
        return {"code": code, "phone": phones[0] if phones else "", "text": text}
    return None


async def status_command(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    if not await guard(update):
        return
    await update.message.reply_text(await browser.status())


async def backend_command(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    if not await guard(update):
        return
    lines = [
        f"Extension backend: {EXT_BACKEND_URL}",
        f"Live view: {live_url()}",
    ]
    try:
        health = await extension_health()
        telegram = health.get("telegram") or {}
        sessions = health.get("sessions") or {}
        lines.extend(
            [
                f"Service: {health.get('service', 'unknown')} v{health.get('version', '?')}",
                f"Telegram: {'connected' if telegram.get('connected') else 'offline'} "
                f"({'target set' if telegram.get('target_configured') else 'target missing'})",
                f"Sessions: {sessions.get('total', 0)} total / {sessions.get('active', 0)} active",
                f"2FA key: {'configured' if EXT_BACKEND_TWOFA else 'missing'}",
            ]
        )
    except Exception as exc:
        lines.append(f"Backend health failed: {exc}")
    lines.extend(
        [
            f"Local job: {last_job.get('status')}",
            f"Local loop: {'running' if loop_stop and not loop_stop.is_set() else 'stopped'}",
            f"Local browser: {'connected' if browser.browser and browser.browser.is_connected() else 'closed'}",
        ]
    )
    if last_job.get("error"):
        lines.append(f"Last error: {last_job['error'].splitlines()[0]}")
    if last_job.get("account"):
        lines.append(f"Last account: {last_job['account']}")
    global ext_last
    ext_last = {"command": "/backend", "lines": lines, "at": time.time()}
    await update.message.reply_text("\n".join(lines))


async def balance_command(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    if not await guard(update):
        return
    global ext_last
    try:
        reply = await extension_command("/balance")
        ext_last = {"command": "/balance", "reply": reply, "at": time.time()}
        await update.message.reply_text(f"Extension bot /balance:\n{reply or 'no reply'}")
    except Exception as exc:
        ext_last = {"command": "/balance", "error": str(exc), "at": time.time()}
        await update.message.reply_text(f"Balance failed: {exc}")


async def preset_command(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    if not await guard(update):
        return
    global ext_last
    await update.message.reply_text("Requesting account info from the extension Render backend…")
    try:
        info = await extension_preset()
        ext_last = {"command": "/preset", "account": info, "at": time.time()}
        lines = [
            f"Session: {info.get('session')}",
            f"Name: {info.get('name') or '—'}",
            f"Login: {info.get('username') or '—'}",
            f"Password: {info.get('password') or '—'}",
            f"Email: {info.get('email') or '—'}",
        ]
        await update.message.reply_text("\n".join(lines))
    except Exception as exc:
        ext_last = {"command": "/preset", "error": str(exc), "at": time.time()}
        await update.message.reply_text(f"Preset failed: {exc}")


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
    global active_flow, job_task, loop_stop, keepalive_task, otp_task, otp_worker
    if otp_worker:
        otp_worker.stop.set()
    if otp_task and not otp_task.done():
        otp_task.cancel()
    otp_task = None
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
            await notify(f"Live view: {live_url()}\nGetting account info from the extension Render backend…")
            backend = await extension_preset()
            if not backend.get("email") or not backend.get("username"):
                raise RuntimeError("extension backend did not return account info")
            await notify(f"Backend account: {backend['email']} / @{backend['username']}")
            seed = Account(
                email=backend["email"],
                username=backend["username"],
                password=backend.get("password") or "",
                full_name=backend.get("name") or "",
            )
            page = await browser.new_session()
            flow = InstagramSignup(
                page,
                notify=notify,
                max_retries=MAX_RETRIES,
                account_dir=ACCOUNT_DIR,
            )
            flow.code_provider = extension_code
            active_flow = flow
            await notify("Starting signup. This can take several minutes.")
            account = await flow.run(seed)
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
            last_job = {
                "status": "failed",
                "error": str(exc),
                "traceback": traceback.format_exc(),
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


async def otp_command(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    if not await guard(update):
        return
    global otp_task, otp_worker
    if otp_task and not otp_task.done():
        await update.message.reply_text("The OTP farm is already running. Use /otpstop first.")
        return
    chat_id = update.effective_chat.id
    ensure_keepalive()

    async def notify(message: str) -> None:
        try:
            await context.bot.send_message(chat_id=chat_id, text=message[:3900])
        except Exception:
            pass

    async def shot(image: bytes, caption: str) -> None:
        try:
            await context.bot.send_photo(chat_id=chat_id, photo=image, caption=caption[:1024])
        except Exception:
            pass

    otp_worker = FacebookOTPFarm(
        browser, otp_numbers, otp_status, otp_poll, notify, screenshot=shot
    )
    otp_task = asyncio.create_task(otp_worker.run())
    await update.message.reply_text(
        "Facebook OTP farm started.\n"
        "Three mobile windows · one country batch · STATUS verification · OTP only."
    )


async def otp_stop_command(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    if not await guard(update):
        return
    global otp_task, otp_worker
    if otp_worker:
        otp_worker.stop.set()
    if otp_task and not otp_task.done():
        otp_task.cancel()
    otp_task = None
    await browser.close()
    await update.message.reply_text("OTP farm stopped and browser closed.")


async def otp_status_command(update: Update, context: ContextTypes.DEFAULT_TYPE) -> None:
    if not await guard(update):
        return
    if otp_worker:
        await update.message.reply_text("OTP farm:\n" + json.dumps(otp_worker.last, indent=2)[:3900])
    else:
        await update.message.reply_text("OTP farm is not running.")


LIVE_HTML = r"""<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Instagram bot live view</title>
<style>
  html,body{margin:0;background:#0b0b0d;color:#e8e8ea;font:14px/1.4 system-ui,sans-serif}
  header{display:flex;gap:10px;align-items:center;padding:10px 14px;border-bottom:1px solid #26262b}
  header b{font-weight:600}
  #wrap{padding:10px;display:flex;justify-content:center}
  #screen{max-width:100%;height:auto;border:1px solid #333;border-radius:8px;cursor:crosshair;background:#111}
  #bar{display:flex;gap:8px;align-items:center;padding:0 14px 12px}
  #txt{flex:1;min-width:120px;background:#17171b;color:#eee;border:1px solid #333;border-radius:6px;padding:8px}
  button{background:#24242a;color:#eee;border:1px solid #3a3a42;border-radius:6px;padding:8px 12px;cursor:pointer}
  button:hover{background:#303038}
  #msg{color:#8f8f99;padding:0 14px 10px;min-height:18px}
</style></head>
<body>
<header><b>Instagram bot</b><span id="url" style="color:#8f8f99"></span></header>
<div id="wrap"><img id="screen" alt="live browser" draggable="false"></div>
<div id="bar">
  <input id="txt" placeholder="Type text into the page, then press Enter" autocomplete="off">
  <button id="enter">Enter</button>
  <button id="esc">Esc</button>
  <button id="reload">Reload frame</button>
</div>
<div id="msg"></div>
<script>
const S = location.pathname.replace(/\/+$/, "");
const img = document.getElementById("screen");
const msg = document.getElementById("msg");
let busy = false;
function note(t){ msg.textContent = t; }
async function frame(){
  if (busy) return;
  busy = true;
  try {
    const r = await fetch(S + "/frame?t=" + Date.now(), {cache:"no-store"});
    if (r.ok) {
      const blob = await r.blob();
      const url = URL.createObjectURL(blob);
      const old = img.src;
      img.src = url;
      img.onload = () => { if (old.startsWith("blob:")) URL.revokeObjectURL(old); };
    } else note("frame HTTP " + r.status);
  } catch(e) { note("frame error: " + e.message); }
  finally { busy = false; }
}
async function post(path, body){
  const r = await fetch(S + path, {method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify(body)});
  const t = await r.text();
  note(path + " " + r.status + (t ? " " + t : ""));
}
img.addEventListener("click", (ev) => {
  const rect = img.getBoundingClientRect();
  const x = (ev.clientX - rect.left) * (img.naturalWidth / rect.width);
  const y = (ev.clientY - rect.top) * (img.naturalHeight / rect.height);
  post("/click", {x, y});
});
document.getElementById("enter").onclick = () => post("/key", {key:"Enter"});
document.getElementById("esc").onclick = () => post("/key", {key:"Escape"});
document.getElementById("reload").onclick = () => frame();
document.getElementById("txt").addEventListener("keydown", async (ev) => {
  if (ev.key === "Enter") { ev.preventDefault(); const v = ev.target.value; ev.target.value=""; await post("/type", {text:v}); }
});
fetch(S + "/state").then(r=>r.json()).then(d=>{ document.getElementById("url").textContent = d.url || ""; }).catch(()=>{});
frame();
setInterval(frame, 900);
setInterval(() => fetch(S + "/state").then(r=>r.json()).then(d=>{ document.getElementById("url").textContent = d.url || ""; }).catch(()=>{}), 3000);
</script>
</body></html>"""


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
            "job_running": bool(job_task and not job_task.done()),
            "last_job": last_job,
            "loop_running": bool(loop_stop and not loop_stop.is_set()),
            "extension_backend": {
                "url": EXT_BACKEND_URL,
                "session": ext_session_id,
                "account": backend_account,
                "last": ext_last,
            },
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

    def live_ok(secret: str) -> bool:
        return bool(LIVE_SECRET) and secret == LIVE_SECRET

    async def live_page(request):
        if not live_ok(request.match_info["secret"]):
            return web.Response(status=403)
        return web.Response(text=LIVE_HTML, content_type="text/html", headers={"Cache-Control": "no-store"})

    async def live_frame(request):
        if not live_ok(request.match_info["secret"]):
            return web.Response(status=403)
        try:
            image = await browser.screenshot()
        except Exception as exc:
            return web.Response(status=503, text=f"screenshot failed: {exc}")
        return web.Response(body=image, content_type="image/png", headers={"Cache-Control": "no-store"})

    async def live_click(request):
        if not live_ok(request.match_info["secret"]):
            return web.Response(status=403)
        data = await request.json()
        await browser.click_at(float(data.get("x", 0)), float(data.get("y", 0)))
        return web.json_response({"ok": True})

    async def live_key(request):
        if not live_ok(request.match_info["secret"]):
            return web.Response(status=403)
        data = await request.json()
        await browser.press_key(str(data.get("key") or "Enter"))
        return web.json_response({"ok": True})

    async def live_type(request):
        if not live_ok(request.match_info["secret"]):
            return web.Response(status=403)
        data = await request.json()
        await browser.type_text(str(data.get("text") or ""))
        return web.json_response({"ok": True})

    async def live_state(request):
        if not live_ok(request.match_info["secret"]):
            return web.Response(status=403)
        return web.json_response({
            "url": browser.page.url if browser.page and not browser.page.is_closed() else None,
            "job_running": bool(job_task and not job_task.done()),
        })

    async def otp_start(request):
        if not live_ok(request.match_info["secret"]):
            return web.Response(status=403)
        global otp_task, otp_worker
        if otp_task and not otp_task.done():
            return web.json_response({"ok": True, "already_running": True, "last": otp_worker.last if otp_worker else None})
        chat_id = ALLOWED_CHAT_ID
        ensure_keepalive()

        async def notify(message: str) -> None:
            try:
                await application.bot.send_message(chat_id=chat_id, text=message[:3900])
            except Exception:
                pass

        async def shot(image: bytes, caption: str) -> None:
            try:
                await application.bot.send_photo(chat_id=chat_id, photo=image, caption=caption[:1024])
            except Exception:
                pass

        otp_worker = FacebookOTPFarm(
            browser, otp_numbers, otp_status, otp_poll, notify, screenshot=shot
        )
        otp_task = asyncio.create_task(otp_worker.run())
        return web.json_response({"ok": True, "started": True})

    async def otp_state(request):
        if not live_ok(request.match_info["secret"]):
            return web.Response(status=403)
        return web.json_response({
            "running": bool(otp_task and not otp_task.done()),
            "session": ext_session_id,
            "last": otp_worker.last if otp_worker else None,
        })

    async def otp_screens(request):
        if not live_ok(request.match_info["secret"]):
            return web.Response(status=403)
        pages = list(otp_worker.pages) if otp_worker else []
        shots = []
        for index, page in enumerate(pages):
            try:
                image = await page.screenshot(type="png", timeout=15000)
                shots.append({
                    "window": index + 1,
                    "url": page.url,
                    "image": base64.b64encode(image).decode("ascii"),
                })
            except Exception as exc:
                shots.append({"window": index + 1, "error": str(exc)})
        return web.json_response({"count": len(shots), "shots": shots})

    async def otp_stop(request):
        if not live_ok(request.match_info["secret"]):
            return web.Response(status=403)
        global otp_task, otp_worker
        if otp_worker:
            otp_worker.stop.set()
        if otp_task and not otp_task.done():
            otp_task.cancel()
        otp_task = None
        await browser.close()
        return web.json_response({"ok": True, "stopped": True})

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
    app.router.add_get("/live/{secret}", live_page)
    app.router.add_get("/live/{secret}/frame", live_frame)
    app.router.add_get("/live/{secret}/state", live_state)
    app.router.add_post("/live/{secret}/click", live_click)
    app.router.add_post("/live/{secret}/key", live_key)
    app.router.add_post("/live/{secret}/type", live_type)
    app.router.add_post("/otp/{secret}/start", otp_start)
    app.router.add_get("/otp/{secret}/status", otp_state)
    app.router.add_get("/otp/{secret}/screens", otp_screens)
    app.router.add_post("/otp/{secret}/stop", otp_stop)
    app.router.add_post(path, telegram)
    runner = web.AppRunner(app)
    await runner.setup()
    site = web.TCPSite(runner, "0.0.0.0", int(os.environ.get("PORT", "10000")))
    await site.start()
    for attempt in range(20):
        try:
            await application.bot.set_webhook(
                url=WEBHOOK_URL,
                secret_token=WEBHOOK_SECRET,
                allowed_updates=Update.ALL_TYPES,
            )
            break
        except Exception as exc:
            print(f"set_webhook attempt {attempt + 1}/20 failed: {exc}", flush=True)
            await asyncio.sleep(3)
    else:
        print("set_webhook failed; bot is still running without a webhook", flush=True)
    print(f"webhook listening on {WEBHOOK_URL}", flush=True)
    await asyncio.Event().wait()


def main() -> None:
    if not TOKEN:
        raise SystemExit("TELEGRAM_BOT_TOKEN is required")
    if BROWSER_MODE not in ("chromium", "chrome"):
        start_lightpanda()
    ACCOUNT_DIR.mkdir(parents=True, exist_ok=True)
    application = Application.builder().token(TOKEN).build()
    application.add_handler(CommandHandler("start", start))
    application.add_handler(CommandHandler("help", help_command))
    application.add_handler(CommandHandler("open", open_command))
    application.add_handler(CommandHandler("status", status_command))
    application.add_handler(CommandHandler("backend", backend_command))
    application.add_handler(CommandHandler("balance", balance_command))
    application.add_handler(CommandHandler("preset", preset_command))
    application.add_handler(CommandHandler("screenshot", screenshot_command))
    application.add_handler(CommandHandler("stop", stop_command))
    application.add_handler(CommandHandler("otp", otp_command))
    application.add_handler(CommandHandler("otpstop", otp_stop_command))
    application.add_handler(CommandHandler("otpstatus", otp_status_command))
    application.add_handler(CommandHandler("create", create_command))
    application.add_handler(CommandHandler("loop", loop_command))
    if WEBHOOK_URL:
        asyncio.run(run_webhook(application))
    else:
        start_health_server()
        application.run_polling(allowed_updates=Update.ALL_TYPES)


if __name__ == "__main__":
    main()
