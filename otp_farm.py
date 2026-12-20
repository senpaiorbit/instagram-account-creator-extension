"""Facebook SMS OTP farm for the Render bot.

The farm drives three mobile Facebook signup tabs to the SMS confirmation
screen, requests one three-number batch from the panel bot, and reports the
first OTP. It never submits the OTP or creates an account.
"""

from __future__ import annotations

import asyncio
import calendar
import random
import re
import time
from typing import Awaitable, Callable

from proxy_pool import ProxyPool, country_code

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
        screenshot: Callable[[bytes, str], Awaitable[None]] | None = None,
        windows: int = 3,
        otp_timeout: int = 240,
        resend_every: int = 30,
        status_every: int = 30,
    ) -> None:
        self.browser = browser
        self.numbers = numbers
        self.status = status
        self.otp = otp
        self.notify = notify
        self.screenshot = screenshot
        self.windows = windows
        self.otp_timeout = otp_timeout
        self.resend_every = resend_every
        self.status_every = status_every
        self.stop = asyncio.Event()
        self.seen: set[str] = set()
        self.batch = 0
        self.pages: list = []
        self.proxies = ProxyPool()
        self.last: dict = {"status": "idle", "numbers": [], "otp": None}

    async def _new_context(self, proxy: str | None = None):
        await self.browser.ensure()
        options = {
            "viewport": {"width": 420, "height": 900},
            "locale": "en-US",
            "timezone_id": "America/New_York",
            "user_agent": MOBILE_UA,
            "extra_http_headers": {"Accept-Language": "en-US,en;q=0.9"},
        }
        if proxy:
            options["proxy"] = {"server": proxy}
        context = await self.browser.browser.new_context(**options)
        pages = []
        try:
            pages = [await context.new_page() for _ in range(self.windows)]
            for page in pages:
                await self.browser._apply_stealth(page)
                await page.goto(SIGNUP_URL, wait_until="domcontentloaded", timeout=60000)
                await page.wait_for_timeout(1200)
            return context, pages
        except Exception:
            try:
                await context.close()
            except Exception:
                pass
            raise

    async def _open_context(self, code: str):
        tried: set[str] = set()
        for _ in range(3):
            proxy = await self.proxies.acquire(code, exclude=tried) if code else None
            if not proxy:
                if not tried:
                    await self.notify(
                        f"No working free {code or 'country'} proxy found; using direct fallback."
                    )
                break
            tried.add(proxy)
            try:
                context, pages = await self._new_context(proxy)
                return context, pages, proxy
            except Exception as exc:
                self.proxies.mark_bad(proxy)
                await self.notify(f"Free proxy {proxy} failed; trying another. {exc}")
        context, pages = await self._new_context(None)
        return context, pages, None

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
            for role in ("button", "radio"):
                try:
                    if await page.get_by_role(role, name=re.compile(pattern, re.I)).count():
                        return True
                except Exception:
                    pass
            try:
                if await page.get_by_text(re.compile(pattern, re.I), exact=False).count():
                    return True
            except Exception:
                pass
            await asyncio.sleep(0.3)
        return False

    async def _next(self, page) -> bool:
        return await self._click(page, r"^(next|continue)$")

    async def _fill(self, page, selector: str, value: str) -> None:
        await page.locator(selector).first.fill(value)

    async def _birthday(self, page, value: str) -> None:
        date = page.locator('input[type="date"]')
        if await date.count():
            await date.first.fill(value)
            return
        year, month, day = (int(part) for part in value.split("-"))
        single = page.locator('input[aria-label^="Birthday"]')
        if await single.count():
            await single.first.fill(f"{month:02d}/{day:02d}/{year:04d}")
            return
        month_box = page.locator('select[aria-label="Month"], [role="combobox"][aria-label="Month"]')
        if await month_box.count():
            await month_box.first.select_option(label=calendar.month_name[month])
        else:
            await self._fill(page, 'input[aria-label="Month"]', str(month))
        for label, number in (("Day", day), ("Year", year)):
            box = page.locator(f'select[aria-label="{label}"], [role="combobox"][aria-label="{label}"]')
            if await box.count():
                await box.first.select_option(label=str(number))
            else:
                await self._fill(page, f'input[aria-label="{label}"]', str(number))

    async def prepare(self, page, data: dict) -> None:
        await self._click(page, r"^get started$")
        name_selector = 'input[aria-label="First name"], input[placeholder="First name"], input[name="first_name"]'
        if not await self._wait(page, name_selector):
            await self._reject(page)
            raise RuntimeError("Name page did not appear")
        await self._fill(page, name_selector, data["first"])
        await self._fill(
            page,
            'input[aria-label="Last name"], input[aria-label="Surname"], '
            'input[placeholder="Last name"], input[placeholder="Surname"], input[name="last_name"]',
            data["last"],
        )
        await self._next(page)

        if not await self._wait(page, 'input[aria-label^="Birthday"], input[type="date"], input[aria-label="Month"], select[aria-label="Month"]'):
            await self._reject(page)
            raise RuntimeError("Birthday page did not appear")
        await self._birthday(page, data["birthday"])
        await self._next(page)

        gender_selector = '[role="radio"][aria-label="' + data["gender"] + '"]'
        if not await self._wait(page, gender_selector):
            await self._reject(page)
            raise RuntimeError("Gender page did not appear")
        await page.locator(gender_selector).first.click(timeout=8000)
        await self._next(page)

        if not await self._wait(page, 'input[aria-label="Mobile number"], input[aria-label="Mobile Number"], input[placeholder="Mobile number"], input[name="phone"], input[type="tel"]'):
            await self._reject(page)
            raise RuntimeError("Mobile number page did not appear")

    async def submit(self, page, phone: str, data: dict) -> None:
        await self._fill(page, 'input[aria-label="Mobile number"], input[aria-label="Mobile Number"], input[placeholder="Mobile number"], input[name="phone"], input[type="tel"]', phone)
        await self._next(page)
        if REJECT_RE.search(await self._body(page)):
            return

        if not await self._wait(page, 'input[type="password"]'):
            return
        await page.locator('input[type="password"]').first.fill(data["password"])
        await self._next(page)

        if await self._wait_role(page, r'^not now$', 12000):
            await self._click(page, r"^not now$")
        else:
            await self._next(page)

        mobile_selector = 'input[aria-label="Mobile number"], input[aria-label="Mobile Number"], input[placeholder="Mobile number"], input[name="phone"], input[type="tel"]'
        if await self._wait_role(page, r'^i agree$', 15000):
            for _ in range(2):
                await self._click(page, r"^i agree$")
                if await self._wait(page, mobile_selector, 12000):
                    break
                await page.wait_for_timeout(3000)
        else:
            await self._next(page)

        if await self._wait_role(page, r"^send code via sms$", 18000):
            for _ in range(2):
                try:
                    await page.get_by_text(re.compile(r"^send code via sms$", re.I)).first.click(timeout=8000)
                except Exception:
                    await self._click(page, r"^send code via sms$", role="radio")
                await page.wait_for_timeout(1500)
                await self._click(page, r"^continue$")
                if await self._wait(page, 'input[aria-label="Confirmation code"], input[placeholder="Confirmation code"]', 20000):
                    return
                await page.wait_for_timeout(3000)
            return

        await self._wait(page, 'input[aria-label="Confirmation code"], input[placeholder="Confirmation code"]', 10000)

    async def resend(self, page) -> None:
        if await self._click(page, r"didn.t receive"):
            await self._wait_role(page, r'^resend code to sms$', 5000)
            await self._click(page, r"^resend code to sms$")

    async def _shot(self, page, caption: str) -> None:
        if not self.screenshot:
            return
        try:
            image = await page.screenshot(type="png", timeout=15000)
            await self.screenshot(image, caption[:1000])
        except Exception:
            pass

    async def _describe(self, page) -> str:
        try:
            body = (await self._body(page))[:320].replace("\n", " / ")
            code_page = await page.locator(
                'input[aria-label="Confirmation code"], input[placeholder="Confirmation code"]'
            ).count()
            return f"code_page={bool(code_page)} | {page.url[:260]} | {body}"
        except Exception as exc:
            return f"page closed or unreadable: {exc}"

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
            proxy = None
            self.batch += 1
            try:
                batch = await self.numbers()
                numbers = list(batch.get("numbers") or [])[: self.windows]
                if not numbers:
                    raise RuntimeError("The panel returned no numbers")
                code = country_code(batch.get("country", ""))
                context, pages, proxy = await self._open_context(code)
                self.pages = pages
                self.last.update({
                    "status": "running",
                    "batch": self.batch,
                    "country": batch.get("country"),
                    "country_code": code,
                    "proxy": proxy,
                    "numbers": numbers,
                    "status_text": batch.get("status_text", ""),
                })
                await self.notify(
                    f"Batch {self.batch} · {batch.get('country', 'unknown')} · "
                    + ", ".join(numbers)
                    + f"\nProxy: {proxy or 'direct fallback'}"
                )

                accounts = [account() for _ in numbers]
                active = []
                for page, data in zip(pages, accounts):
                    try:
                        await self.prepare(page, data)
                        active.append((page, data))
                    except Exception as exc:
                        await self.notify(f"OTP batch {self.batch}: one window failed before a number: {exc}")
                if not active:
                    raise RuntimeError("No window reached the mobile number page")
                pages = [page for page, _ in active]
                accounts = [data for _, data in active]
                numbers = numbers[:len(pages)]
                await self.notify(f"OTP batch {self.batch}: {len(pages)} window(s) reached the mobile number page.")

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

                await asyncio.gather(
                    *(self.submit(page, phone, data) for page, phone, data in zip(pages, numbers, accounts)),
                    return_exceptions=True,
                )
                code_pages = []
                for page in pages:
                    code_pages.append(await page.locator(
                        'input[aria-label="Confirmation code"], input[placeholder="Confirmation code"]'
                    ).count())
                self.last["code_pages"] = sum(1 for count in code_pages if count)
                await self.notify(
                    f"{self.last['code_pages']} of {len(pages)} windows are on the SMS code page. "
                    "Waiting for the first OTP…"
                )
                if not self.last["code_pages"]:
                    await self.notify("No window reached the SMS code page; requesting new numbers.")
                    continue
                for index, page in enumerate(pages):
                    await self._shot(page, f"Batch {self.batch} · window {index + 1}\n" + await self._describe(page))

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
                    await self.notify(
                        f"No OTP in {self.otp_timeout} seconds. Resetting the windows for new numbers."
                    )
            except asyncio.CancelledError:
                raise
            except Exception as exc:
                if proxy:
                    self.proxies.mark_bad(proxy)
                self.last = {"status": "error", "error": str(exc), "batch": self.batch}
                try:
                    self.last["debug"] = await self._debug_pages(pages)
                except Exception:
                    pass
                await self.notify(f"OTP batch {self.batch} failed: {exc}")
                for index, page in enumerate(pages):
                    await self._shot(page, f"Batch {self.batch} · error · window {index + 1}\n" + await self._describe(page))
            finally:
                self.pages = []
                if context is not None:
                    try:
                        await context.close()
                    except Exception:
                        pass
            if not self.stop.is_set():
                await asyncio.sleep(3)
        self.last = {"status": "stopped", "batch": self.batch}
