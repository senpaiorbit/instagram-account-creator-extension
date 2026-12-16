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
ALPHABET = string.ascii_lowercase + string.digits


@dataclass
class Mailbox:
    email: str
    password: str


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

    async def new_mailbox(self) -> Mailbox:
        async with aiohttp.ClientSession(timeout=self.timeout) as session:
            async with session.get(f"{API}/domains", headers={"Accept": "application/json"}) as response:
                data = await response.json(content_type=None)
            domains = data if isinstance(data, list) else data.get("hydra:member", [])
            domain = next((d.get("domain") for d in domains if d.get("isActive")), None) or domains[0]["domain"]

            for _ in range(5):
                mailbox = Mailbox(email=f"ig{random_text(10)}@{domain}", password=random_text(18) + "Aa1")
                async with session.post(
                    f"{API}/accounts",
                    json={"address": mailbox.email, "password": mailbox.password},
                    headers={"Accept": "application/json"},
                ) as response:
                    if response.status in (200, 201):
                        return mailbox
                    await response.text()
            raise RuntimeError("mail.tm refused to create a mailbox")

    async def _token(self, session: aiohttp.ClientSession, mailbox: Mailbox) -> str:
        async with session.post(
            f"{API}/token",
            json={"address": mailbox.email, "password": mailbox.password},
            headers={"Accept": "application/json"},
        ) as response:
            if response.status >= 400:
                raise RuntimeError(f"mail.tm login failed ({response.status})")
            data = await response.json(content_type=None)
            return data.get("token", "")

    async def latest_code(self, mailbox: Mailbox) -> str:
        async with aiohttp.ClientSession(timeout=self.timeout) as session:
            token = await self._token(session, mailbox)
            headers = {"Authorization": f"Bearer {token}", "Accept": "application/json"}
            async with session.get(f"{API}/messages", headers=headers) as response:
                data = await response.json(content_type=None)
            messages = data if isinstance(data, list) else data.get("hydra:member", [])

            for message in messages[:8]:
                text = " ".join(str(message.get(k, "")) for k in ("subject", "intro"))
                try:
                    async with session.get(f"{API}/messages/{message['id']}", headers=headers) as response:
                        full = await response.json(content_type=None)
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
