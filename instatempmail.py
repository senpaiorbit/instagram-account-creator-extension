"""Async client for the instatempmail.com Livewire inbox."""

from __future__ import annotations

import asyncio
import html
import json
import random
import re
import string

import aiohttp

from mailtm import Mailbox, codes_from

BASE = "https://instatempmail.com"
PAGE = f"{BASE}/temp-mail-for-instagram"
DOMAINS = ("ovento.store", "navero.biz")
ALPHABET = string.ascii_lowercase + string.digits


def _rand(n: int) -> str:
    return "".join(random.choice(ALPHABET) for _ in range(n))


def _unwrap(value):
    if isinstance(value, list) and len(value) == 2 and isinstance(value[1], dict) and value[1].get("s"):
        return value[0]
    return value


def _strip_html(value: str) -> str:
    return html.unescape(re.sub(r"<[^>]+>", " ", value or ""))


class InstaTempMail:
    def __init__(self, timeout: int = 30) -> None:
        self.timeout = aiohttp.ClientTimeout(total=timeout)
        self.session: aiohttp.ClientSession | None = None
        self.email = ""

    async def _session(self) -> aiohttp.ClientSession:
        if self.session is None or self.session.closed:
            self.session = aiohttp.ClientSession(
                timeout=self.timeout,
                cookie_jar=aiohttp.CookieJar(unsafe=True),
            )
        return self.session

    async def _page(self) -> tuple[str, dict, str]:
        session = await self._session()
        async with session.get(
            PAGE,
            headers={"Accept": "text/html,application/xhtml+xml", "Cache-Control": "no-cache"},
        ) as response:
            if response.status >= 400:
                await response.text()
                raise RuntimeError(f"instatempmail page HTTP {response.status}")
            body = await response.text()
        token = (re.search(r'name="csrf-token"\s+content="([^"]+)"', body) or [None, ""])[1]
        if not token:
            raise RuntimeError("instatempmail has no CSRF token")
        components = {}
        for raw in re.findall(r'wire:snapshot="([^"]+)"', body):
            try:
                snapshot = json.loads(html.unescape(raw))
            except Exception:
                continue
            name = (snapshot.get("memo") or {}).get("name")
            if name:
                components[name] = {"raw": html.unescape(raw), "snapshot": snapshot}
        return token, components, body

    async def _call(self, token: str, component: dict, method: str, params=None, updates=None):
        session = await self._session()
        payload = {
            "_token": token,
            "components": [
                {
                    "snapshot": component["raw"],
                    "updates": updates or {},
                    "calls": [{"path": "", "method": method, "params": params or []}],
                }
            ],
        }
        async with session.post(
            f"{BASE}/livewire/update",
            json=payload,
            headers={
                "Accept": "application/json",
                "X-CSRF-TOKEN": token,
                "X-Livewire": "1",
                "Referer": PAGE,
            },
        ) as response:
            if response.status >= 400:
                await response.text()
                raise RuntimeError(f"instatempmail livewire HTTP {response.status}")
            return await response.json(content_type=None)

    @staticmethod
    def _alert(payload) -> str:
        for component in (payload or {}).get("components", []):
            for dispatch in (component.get("effects") or {}).get("dispatches", []):
                if dispatch.get("name") == "showAlert":
                    params = dispatch.get("params") or []
                    if params and isinstance(params[0], dict):
                        return str(params[0].get("message") or "")
        return ""

    @staticmethod
    def _messages(payload) -> list[str]:
        out: list[str] = []
        rendered: list[str] = []
        for component in (payload or {}).get("components", []):
            try:
                snapshot = json.loads(component.get("snapshot") or "{}")
            except Exception:
                snapshot = {}
            data = snapshot.get("data") or {}
            messages = _unwrap(data.get("messages"))
            if isinstance(messages, list):
                for message in messages:
                    if not isinstance(message, dict):
                        continue
                    out.append(
                        "\n".join(
                            str(message.get(key) or "")
                            for key in ("subject", "body", "text", "preview", "snippet")
                        )
                    )
            body = _strip_html((component.get("effects") or {}).get("html") or "")
            if body:
                rendered.append(body)
        return out or rendered

    async def new_mailbox(self) -> Mailbox:
        token, components, _ = await self._page()
        actions = components.get("frontend.actions")
        if not actions:
            raise RuntimeError("instatempmail create form not found")
        domains = _unwrap((actions["snapshot"].get("data") or {}).get("domains")) or []
        domain = domains[0] if domains and isinstance(domains[0], str) else DOMAINS[0]
        user = "ig" + _rand(9)
        try:
            payload = await self._call(token, actions, "create", [], {"user": user, "domain": domain})
        except Exception:
            payload = None
        alert = self._alert(payload) if payload else ""

        token2, components2, _ = await self._page()
        app = components2.get("frontend.app")
        if app:
            value = _unwrap((app["snapshot"].get("data") or {}).get("email"))
            if value:
                self.email = str(value)
        if not self.email and payload:
            for component in (payload or {}).get("components", []):
                try:
                    snapshot = json.loads(component.get("snapshot") or "{}")
                except Exception:
                    continue
                data = snapshot.get("data") or {}
                value = _unwrap(data.get("email"))
                if value:
                    self.email = str(value)
                    break
                emails = _unwrap(data.get("emails"))
                if isinstance(emails, list) and emails:
                    last = emails[-1]
                    self.email = last if isinstance(last, str) else str((last or {}).get("email") or (last or {}).get("address") or "")
                    if self.email:
                        break
        if not self.email:
            raise RuntimeError(alert or "instatempmail returned no address")
        return Mailbox(email=self.email, password="", api="instatempmail")

    async def latest_code(self, mailbox: Mailbox) -> str:
        token, components, body = await self._page()
        app = components.get("frontend.app")
        if not app:
            raise RuntimeError("instatempmail inbox not found")
        try:
            payload = await self._call(token, app, "fetchMessages", [])
            texts = self._messages(payload)
        except Exception:
            texts = []
        if not texts:
            texts = [_strip_html(body)]
        for text in texts:
            codes = codes_from(text)
            if codes:
                return codes[0]
        return ""

    async def wait_for_code(self, mailbox: Mailbox, timeout: int = 90) -> str:
        deadline = asyncio.get_running_loop().time() + timeout
        while asyncio.get_running_loop().time() < deadline:
            try:
                code = await self.latest_code(mailbox)
                if code:
                    return code
            except Exception:
                pass
            await asyncio.sleep(3)
        return ""

    async def close(self) -> None:
        if self.session and not self.session.closed:
            await self.session.close()
