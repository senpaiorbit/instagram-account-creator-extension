"""Small async client for mail.tm throwaway mailboxes."""

from __future__ import annotations

import asyncio
import html
import random
import re
import string
from dataclasses import dataclass

import aiohttp

API = "https://api.mail.tm"
FALLBACK_API = "https://api.mail.gw"
ALPHABET = string.ascii_lowercase + string.digits


@dataclass
class Mailbox:
    email: str
    password: str
    api: str = API


def random_text(n: int) -> str:
    return "".join(random.choice(ALPHABET) for _ in range(n))


def codes_from(text: str) -> list[str]:
    text = html.unescape(re.sub(r"<[^>]+>", " ", text or ""))
    found: list[str] = []
    for match in re.finditer(r"(?:code|confirmation|verification|verify|otp|2fa)[^0-9]{0,60}(\d{6}|\d{8})", text, re.I):
        if match.group(1) not in found:
            found.append(match.group(1))
    for match in re.finditer(r"\b(?:\d{6}|\d{8})\b", text):
        if match.group(0) not in found:
            found.append(match.group(0))
    return found


class MailTM:
    def __init__(self, timeout: int = 30) -> None:
        self.timeout = aiohttp.ClientTimeout(total=timeout)

    async def _domains(self, session: aiohttp.ClientSession, api: str) -> list[dict]:
        for attempt in range(3):
            try:
                async with session.get(f"{api}/domains", headers={"Accept": "application/json"}) as response:
                    if response.status >= 400:
                        await response.text()
                        raise RuntimeError(f"mail domains failed ({response.status})")
                    data = await response.json(content_type=None)
                if isinstance(data, list):
                    domains = data
                elif isinstance(data, dict):
                    domains = data.get("hydra:member") or data.get("domains") or []
                else:
                    domains = []
                domains = [d for d in domains if isinstance(d, dict) and d.get("domain")]
                if domains:
                    return domains
            except Exception:
                if attempt == 2:
                    raise
            await asyncio.sleep(1 + attempt)
        return []

    async def new_mailbox(self) -> Mailbox:
        async with aiohttp.ClientSession(timeout=self.timeout) as session:
            last_error: Exception | None = None
            for api in (API, FALLBACK_API):
                try:
                    domains = await self._domains(session, api)
                    if not domains:
                        raise RuntimeError("mail domains empty")
                    domain = next((d.get("domain") for d in domains if d.get("isActive")), None) or domains[0]["domain"]
                    for _ in range(5):
                        mailbox = Mailbox(
                            email=f"ig{random_text(10)}@{domain}",
                            password=random_text(18) + "Aa1",
                            api=api,
                        )
                        async with session.post(
                            f"{api}/accounts",
                            json={"address": mailbox.email, "password": mailbox.password},
                            headers={"Accept": "application/json"},
                        ) as response:
                            if response.status in (200, 201):
                                return mailbox
                            await response.text()
                    raise RuntimeError(f"{api} refused to create a mailbox")
                except Exception as exc:
                    last_error = exc
            raise RuntimeError(f"mail provider unavailable: {last_error}")

    async def _token(self, session: aiohttp.ClientSession, mailbox: Mailbox) -> str:
        async with session.post(
            f"{mailbox.api}/token",
            json={"address": mailbox.email, "password": mailbox.password},
            headers={"Accept": "application/json"},
        ) as response:
            if response.status >= 400:
                raise RuntimeError(f"mail login failed ({response.status})")
            data = await response.json(content_type=None)
            if not isinstance(data, dict):
                raise RuntimeError("mail login returned no token")
            return data.get("token", "")

    async def latest_code(self, mailbox: Mailbox) -> str:
        async with aiohttp.ClientSession(timeout=self.timeout) as session:
            token = await self._token(session, mailbox)
            headers = {"Authorization": f"Bearer {token}", "Accept": "application/json"}
            async with session.get(f"{mailbox.api}/messages", headers=headers) as response:
                data = await response.json(content_type=None)
            if isinstance(data, list):
                messages = data
            elif isinstance(data, dict):
                messages = data.get("hydra:member") or []
            else:
                messages = []

            for message in messages[:8]:
                text = " ".join(str(message.get(k, "")) for k in ("subject", "intro"))
                try:
                    async with session.get(f"{mailbox.api}/messages/{message['id']}", headers=headers) as response:
                        full = await response.json(content_type=None)
                    if isinstance(full, dict):
                        for key in ("text", "html"):
                            value = full.get(key)
                            if isinstance(value, list):
                                text += " " + " ".join(str(x) for x in value)
                            elif value:
                                text += " " + str(value)
                except Exception:
                    pass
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
