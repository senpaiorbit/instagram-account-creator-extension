"""Facebook SMS OTP farm for the Render bot.

The farm drives three mobile Facebook signup tabs to the SMS confirmation
screen, requests one three-number batch from the panel bot, and reports the
first OTP. It never submits the OTP or creates an account.
"""

from __future__ import annotations

import asyncio
import random
import re
import time
from typing import Awaitable, Callable

MOBILE_UA = (
    "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 "
    "(KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36"
)
SIGNUP_URL = "https://www.facebook.com/reg/"
FIRST = [
    "Alex", "Mia", "Noah", "Sofia", "Liam", "Emma", "Ethan", "Ava",
    "Lucas", "Chloe", "Daniel", "Nora", "Oliver", "Ella", "James", "Lily",
]
LAST = [
    "Morgan", "Reed", "Bennett", "Carter", "Hayes", "Brooks", "Parker", "Cole",
    "Foster", "Sullivan", "Price", "Bailey", "Turner", "Ward", "Bell", "Ross",
]
REJECT_RE = re.compile(
    r"recently used to verify|try a different number|something went wrong|"
    r"please enter a valid|we couldn.t create your account",
    re.I,
)


def account() -> dict:
    first = random.choice(FIRST)
    last = random.choice(LAST)
    year = random.randint(1987, 2002)
    month = random.randint(1, 12)
    day = random.randint(1, 27)
    return {
        "first": first,
        "last": last,
        "password": first + str(random.randint(1000, 9999)) + "!",
        "birthday": f"{year:04d}-{month:02d}-{day:02d}",
        "gender": random.choice(["Male", "Female"]),
    }


class FacebookOTPFarm:
    def __init__(
        self,
        browser,
        numbers: Callable[[], Awaitable[dict]],
        status: Callable[[], Awaitable[dict]],
        otp: Callable[[set], Awaitable[dict | None]],
        notify: Callable[[str], Awaitable[None]],
        *,
        windows: int = 3,
        otp_timeout: int = 90,
        resend_every: int = 10,
        status_every: int = 30,
    ) -> None:
        self.browser = browser
        self.numbers = numbers
        self.status = status
        self.otp = otp
        self.notify = notify
        self.windows = windows
        self.otp_timeout = otp_timeout
        self.resend_every = resend_every
        self.status_every = status_every
        self.stop = asyncio.Event()
        self.seen: set[str] = set()
        self.batch = 0
        self.last: dict = {"status": "idle", "numbers": [], "otp": None}

    async def _new_context(self):
        await self.browser.ensure()
        context = await self.browser.browser.new_context(
            viewport={"width": 420, "height": 900},
            locale="en-US",
            timezone_id="America/New_York",
            user_agent=MOBILE_UA,
            extra_http_headers={"Accept-Language": "en-US,en;q=0.9"},
        )
        pages = [await context.new_page() for _ in range(self.windows)]
        for page in pages:
            await self.browser._apply_stealth(page)
            await page.goto(SIGNUP_URL, wait_until="domcontentloaded", timeout=60000)
            await page.wait_for_timeout(1200)
        return context, pages

    async def _body(self, page) -> str:
        try:
            return await page.locator("body").inner_text(timeout=5000)
        except Exception:
            return ""

    async def _reject(self, page) -> None:
        match = REJECT_RE.search(await self._body(page))
        if match:
            raise RuntimeError("Facebook rejected the number: " + match.group(0))

    async def _click(self, page, pattern: str, role: str = "button") -> bool:
        locator = page.get_by_role(role, name=re.compile(pattern, re.I))
        try:
            if await locator.count():
                await locator.first.click(timeout=8000)
                await page.wait_for_timeout(700)
                return True
        except Exception:
            pass
        try:
            text = page.get_by_text(re.compile(pattern, re.I), exact=False)
            if await text.count():
                await text.first.click(timeout=8000)
                await page.wait_for_timeout(700)
                return True
        except Exception:
            pass
        return False

    async def _wait(self, page, selector: str, timeout: int = 25000) -> bool:
        try:
            await page.wait_for_selector(selector, state="visible", timeout=timeout)
            return True
        except Exception:
            return False

    async def _wait_role(self, page, pattern: str, timeout: int = 15000) -> bool:
        deadline = time.monotonic() + timeout / 1000
        while time.monotonic() < deadline:
            try:
                if await page.get_by_role("button", name=re.compile(pattern, re.I)).count():
                    return True
            except Exception:
                pass
            await asyncio.sleep(0.3)
        return False

    async def _next(self, page) -> bool:
        return await self._click(page, r"^(next|continue)$")

    async def prepare(self, page, data: dict) -> None:
        await self._click(page, r"^get started$")
        if not await self._wait(page, 'input[placeholder="First name"]'):
            await self._reject(page)
            raise RuntimeError("Name page did not appear")
        await page.locator('input[placeholder="First name"]').fill(data["first"])
        await page.locator('input[placeholder="Last name"]').fill(data["last"])
        await self._next(page)

        if not await self._wait(page, 'input[type="date"]'):
            await self._reject(page)
            raise RuntimeError("Birthday page did not appear")
        await page.locator('input[type="date"]').first.fill(data["birthday"])
        await self._next(page)

        radio = page.locator('[role="radio"][aria-label="' + data["gender"] + '"]')
        if not await self._wait(page, '[role="radio"][aria-label="' + data["gender"] + '"]'):
            await self._reject(page)
            raise RuntimeError("Gender page did not appear")
        await radio.first.click(timeout=8000)
        await self._next(page)

        if not await self._wait(page, 'input[placeholder="Mobile number"]'):
            await self._reject(page)
            raise RuntimeError("Mobile number page did not appear")

    async def submit(self, page, phone: str, data: dict) -> None:
        await page.locator('input[placeholder="Mobile number"]').fill(phone)
        await self._next(page)

        if not await self._wait(page, 'input[type="password"]'):
            await self._reject(page)
            raise RuntimeError("Password page did not appear")
        await page.locator('input[type="password"]').first.fill(data["password"])
        await self._next(page)

        if await self._wait_role(page, r'^not now$', 12000):
            await self._click(page, r"^not now$")
        else:
            await self._next(page)

        if await self._wait_role(page, r'^i agree$', 15000):
            await self._click(page, r"^i agree$")
        else:
            await self._next(page)

        sms = page.locator('[role="radio"][aria-label="Send code via SMS"]')
        if await self._wait(page, '[role="radio"][aria-label="Send code via SMS"]', 18000):
            await sms.first.click(timeout=8000)
            await self._click(page, r"^continue$")
        else:
            await self._reject(page)
            raise RuntimeError("SMS confirmation page did not appear")

        if not await self._wait(page, 'input[placeholder="Confirmation code"]', 18000):
            await self._reject(page)
            raise RuntimeError("Confirmation-code page did not appear")

    async def resend(self, page) -> None:
        if await self._click(page, r"didn.t receive"):
            await self._wait_role(page, r'^resend code to sms$', 5000)
            await self._click(page, r"^resend code to sms$")

    async def _debug_pages(self, pages) -> list[dict]:
        out = []
        for page in pages or []:
            item = {"url": "", "title": "", "body": ""}
            try:
                item["url"] = page.url
                item["title"] = await page.title()
                item["body"] = (await page.locator("body").inner_text())[:800]
                item["inputs"] = await page.eval_on_selector_all(
                    "input",
                    "els => els.map(e => ({name:e.name,type:e.type,placeholder:e.placeholder,aria:e.getAttribute('aria-label'),id:e.id}))",
                )
                item["buttons"] = await page.eval_on_selector_all(
                    "button,[role=button]",
                    "els => els.map(e => ({tag:e.tagName,text:(e.innerText||'').trim().slice(0,80),aria:e.getAttribute('aria-label')}))",
                )
            except Exception as exc:
                item["error"] = str(exc)
            out.append(item)
        return out

    async def run(self) -> None:
        self.last = {"status": "running", "numbers": [], "otp": None}
        while not self.stop.is_set():
            context = None
            pages = []
            self.batch += 1
            try:
                context, pages = await self._new_context()
                accounts = [account() for _ in range(self.windows)]
                await asyncio.gather(*(self.prepare(page, data) for page, data in zip(pages, accounts)))
                await self.notify(f"OTP batch {self.batch}: three windows reached the mobile number page.")

                batch = await self.numbers()
                numbers = list(batch.get("numbers") or [])[: self.windows]
                if len(numbers) < self.windows:
                    raise RuntimeError("The panel returned fewer than three numbers")
                self.last.update({
                    "status": "waiting_otp",
                    "batch": self.batch,
                    "country": batch.get("country"),
                    "numbers": numbers,
                    "status_text": batch.get("status_text", ""),
                })
                await self.notify(
                    f"Batch {self.batch} · {batch.get('country', 'unknown')} · "
                    + ", ".join(numbers)
                    + f"\nSTATUS OTPs: {batch.get('otp_count', 0)}"
                )

                await asyncio.gather(*(self.submit(page, phone, data)
                                       for page, phone, data in zip(pages, numbers, accounts)))
                await self.notify("All three numbers are on the SMS code page. Waiting for the first OTP…")

                deadline = time.monotonic() + self.otp_timeout
                last_resend = 0.0
                last_status = 0.0
                while time.monotonic() < deadline and not self.stop.is_set():
                    found = await self.otp(self.seen)
                    if found:
                        self.last.update({"status": "otp", "otp": found})
                        await self.notify(
                            "OTP received: " + str(found.get("code", ""))
                            + "\nNumber: " + str(found.get("phone", "") or "unknown")
                            + "\nResetting all three windows for a new batch."
                        )
                        break
                    now = time.monotonic()
                    if now - last_resend >= self.resend_every:
                        last_resend = now
                        await asyncio.gather(*(self.resend(page) for page in pages), return_exceptions=True)
                    if now - last_status >= self.status_every:
                        last_status = now
                        try:
                            info = await self.status()
                            await self.notify(
                                "STATUS · OTPs on assigned numbers: "
                                + str(info.get("otp_count", 0))
                                + " · " + ", ".join(info.get("numbers") or [])
                            )
                        except Exception as exc:
                            await self.notify("STATUS check failed: " + str(exc))
                    await asyncio.sleep(1.5)
                else:
                    await self.notify("No OTP in 90 seconds. Resetting all three windows for new numbers.")
            except asyncio.CancelledError:
                raise
            except Exception as exc:
                self.last = {"status": "error", "error": str(exc), "batch": self.batch}
                try:
                    self.last["debug"] = await self._debug_pages(pages)
                except Exception:
                    pass
                await self.notify(f"OTP batch {self.batch} failed: {exc}")
            finally:
                if context is not None:
                    try:
                        await context.close()
                    except Exception:
                        pass
            if not self.stop.is_set():
                await asyncio.sleep(3)
        self.last = {"status": "stopped", "batch": self.batch}
