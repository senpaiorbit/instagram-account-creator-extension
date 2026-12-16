"""Playwright signup flow for Instagram, driven through Lightpanda's CDP server."""

from __future__ import annotations

import asyncio
import json
import os
import random
import re
import string
import time
import traceback
from dataclasses import dataclass, field
from pathlib import Path
from typing import Awaitable, Callable

import pyotp
from playwright.async_api import Page

from instatempmail import InstaTempMail
from mailtm import MailTM, Mailbox

SIGNUP_URL = "https://www.instagram.com/accounts/signup/email/"
TWOFA_URL = "https://accountscenter.instagram.com/password_and_security/two_factor/?theme=dark&entry_point=app_settings"
TWOFA_SECRET = re.sub(r"\s+", "", os.environ.get("TWOFA_SECRET", "EHFT AKEF F5OO 5FR2")).upper()
BIRTHDAY = "1993-05-15"
FULL_NAME = "Alex Morgan"

SUCCESS_MARKERS = (
    "you're all set",
    "you’re all set",
    "welcome to instagram",
    "set up extra protection",
    "choose how to confirm",
    "get your code from your authentication app",
)
CODE_REJECTED = re.compile(
    r"confirmation code you entered is invalid or has expired|"
    r"please make sure you entered your confirmation code correctly|"
    r"confirmation code[^.]{0,40}(?:invalid|expired)|code[^.]{0,40}invalid or has expired",
    re.I,
)
HUMAN_WALL = re.compile(
    r"confirm (?:that )?you(?:'|’)?re human|confirm (?:that )?you are human|"
    r"help us confirm (?:it(?:'|’)?s )?you|let us know you(?:'|’)?re human|verify you(?:'|’)?re human|"
    r"complete the confirmation step below|for your security, complete the confirmation step",
    re.I,
)


class RetryFlow(Exception):
    def __init__(self, reason: str, keep_cookies: bool = False) -> None:
        super().__init__(reason)
        self.reason = reason
        self.keep_cookies = keep_cookies


@dataclass
class Account:
    email: str = ""
    username: str = ""
    password: str = ""
    full_name: str = FULL_NAME
    birthday: str = BIRTHDAY
    twofa_secret: str = ""
    attempts: int = 0
    extra: dict = field(default_factory=dict)

    def as_json(self) -> dict:
        data = {
            "email": self.email,
            "username": self.username,
            "password": self.password,
            "fullName": self.full_name,
            "birthday": self.birthday,
            "twofaSecret": self.twofa_secret,
            "twofaKey": " ".join(self.twofa_secret[i:i + 4] for i in range(0, len(self.twofa_secret), 4)),
            "createdAt": __import__("datetime").datetime.utcnow().isoformat() + "Z",
        }
        data.update(self.extra)
        return data


def random_password() -> str:
    chars = string.ascii_letters + string.digits
    return "Ig" + "".join(random.choice(chars) for _ in range(11))


def random_username() -> str:
    first = ["sunny", "quiet", "brave", "cosmic", "lucky", "misty", "rapid", "silver", "urban", "vivid", "wild", "amber", "noble", "frost", "nova", "cedar"]
    second = ["otter", "tiger", "comet", "river", "pixel", "falcon", "cedar", "ember", "koala", "lynx", "orbit", "panda", "raven", "wolf", "yeti", "heron"]
    return random.choice(first) + random.choice(second) + str(100 + random.randrange(900))


class InstagramSignup:
    def __init__(
        self,
        page: Page,
        notify: Callable[[str], Awaitable[None]] | None = None,
        max_retries: int = 5,
        account_dir: Path | None = None,
    ) -> None:
        self.page = page
        self.mail = MailTM()
        self.alt_mail = InstaTempMail()
        self.notify = notify or (lambda _: asyncio.sleep(0))
        self.max_retries = max(1, min(20, max_retries))
        self.account_dir = account_dir or Path("/tmp/instagram-accounts")
        self.account = Account()
        self.mailbox: Mailbox | None = None
        self.stop = asyncio.Event()
        self.code_tried = False
        self.initial_submitted = False
        self.error_since = 0.0
        self.attempt = 0

    async def log(self, message: str) -> None:
        print(message, flush=True)
        try:
            await self.notify(message)
        except Exception:
            pass

    async def body_text(self) -> str:
        try:
            value = await self.page.evaluate("() => (document.body && (document.body.innerText || document.body.textContent)) || ''")
        except Exception:
            value = ""
        return re.sub(r"\s+", " ", value or "").strip().lower()

    async def click(self, *labels: str, exact: bool = True) -> bool:
        for label in labels:
            for role in ("button", "link", "option", "menuitem"):
                try:
                    locator = self.page.get_by_role(role, name=label, exact=exact)
                    if await locator.count():
                        await locator.first.click(timeout=2500)
                        return True
                except Exception:
                    pass
            try:
                locator = self.page.get_by_text(label, exact=exact)
                if await locator.count():
                    await locator.first.click(timeout=2500)
                    return True
            except Exception:
                pass
        return bool(
            await self.page.evaluate(
                """({labels, exact}) => {
                    const norm = (s) => (s || '').replace(/\\s+/g, ' ').trim().toLowerCase();
                    const wanted = labels.map(norm);
                    const nodes = Array.from(document.querySelectorAll(
                        'button, a, [role="button"], [role="option"], [role="menuitem"], input[type="submit"], div, span, label'
                    ));
                    for (const el of nodes) {
                        if (!el || el.disabled || el.getAttribute('aria-disabled') === 'true') continue;
                        const box = el.getBoundingClientRect();
                        if (box.width < 2 || box.height < 2) continue;
                        const text = norm(el.innerText || el.textContent || el.value || '');
                        if (!text || text.length > 120) continue;
                        const hit = exact ? wanted.includes(text) : wanted.some((w) => text.includes(w));
                        if (!hit) continue;
                        try { el.scrollIntoView({block: 'center'}); } catch (e) {}
                        for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup']) {
                            try {
                                const Ctor = type.startsWith('pointer') ? PointerEvent : MouseEvent;
                                el.dispatchEvent(new Ctor(type, {bubbles: true, cancelable: true, pointerId: 1, isPrimary: true}));
                            } catch (e) {}
                        }
                        try { el.click(); } catch (e) { el.dispatchEvent(new MouseEvent('click', {bubbles: true})); }
                        return true;
                    }
                    return false;
                }""",
                {"labels": list(labels), "exact": exact},
            )
        )

    async def submit_form(self) -> bool:
        try:
            return bool(
                await self.page.evaluate(
                    """() => {
                        const nodes = Array.from(document.querySelectorAll('[role="button"], button, input[type="submit"]'))
                            .filter((el) => ((el.innerText || el.value || '').trim().toLowerCase() === 'submit'));
                        const el = nodes[nodes.length - 1];
                        if (el) {
                            el.scrollIntoView({block: 'center'});
                            el.click();
                            return true;
                        }
                        const form = document.querySelector('form');
                        if (form) {
                            if (form.requestSubmit) form.requestSubmit();
                            else form.submit();
                            return true;
                        }
                        return false;
                    }"""
                )
            )
        except Exception:
            return False

    async def input_info(self, kind: str) -> dict:
        return await self.page.evaluate(
            """(kind) => {
                const visible = (el) => {
                    if (!el || !el.isConnected) return false;
                    const r = el.getBoundingClientRect();
                    return r.width > 2 && r.height > 2;
                };
                const inputs = Array.from(document.querySelectorAll('input,textarea,[contenteditable="true"]')).filter(visible);
                const byAttr = (selector) => inputs.find((el) => el.matches(selector));
                let el = null;
                if (kind === 'email') {
                    el = byAttr('input[type="email"], input[name="email"], input[name="emailOrPhone"], input[autocomplete="email"]')
                        || inputs.find((x) => /email|mobile|phone/i.test([x.getAttribute('aria-label'), x.placeholder, x.name].join(' ')))
                        || inputs.find((x) => x.type !== 'password' && x.type !== 'search' && x.type !== 'date');
                } else if (kind === 'password') {
                    el = byAttr('input[type="password"], input[name="password"]');
                } else if (kind === 'code') {
                    el = byAttr('input[name="email_confirmation_code"], input[name="confirmation_code"], input[autocomplete="one-time-code"]')
                        || inputs.find((x) => /confirmation|code|one-time/i.test([x.getAttribute('aria-label'), x.placeholder, x.name, x.autocomplete].join(' ')));
                } else if (kind === 'name') {
                    el = byAttr('input[name="full_name"], input[name="name"], textarea[name="full_name"], textarea[name="name"], [contenteditable="true"][aria-label*="name" i]')
                        || inputs.find((x) => /full name|^name$/i.test([x.getAttribute('aria-label'), x.placeholder].join(' ')));
                } else if (kind === 'username') {
                    el = byAttr('input[name="username"], input[aria-label*="username" i]');
                } else if (kind === 'birthday') {
                    el = byAttr('input[type="date"]')
                        || inputs.find((x) => /birthday|date of birth/i.test([x.getAttribute('aria-label'), x.placeholder].join(' ')))
                        || ((document.body.innerText || '').toLowerCase().includes('birthday') && inputs.length >= 3 ? inputs[2] : null);
                } else if (kind === 'device') {
                    el = inputs.find((x) => /device|name/i.test([x.getAttribute('aria-label'), x.placeholder].join(' ')));
                }
                if (!el) return {found: false, value: '', type: '', maxLength: 0};
                return {found: true, value: (el.value !== undefined ? el.value : (el.innerText || el.textContent || '')) || '', type: el.type || '', maxLength: el.maxLength || 0};
            }""",
            kind,
        )

    async def set_input(self, kind: str, value: str) -> bool:
        return bool(
            await self.page.evaluate(
                """({kind, value}) => {
                    const visible = (el) => {
                        if (!el || !el.isConnected) return false;
                        const r = el.getBoundingClientRect();
                        return r.width > 2 && r.height > 2;
                    };
                    const inputs = Array.from(document.querySelectorAll('input,textarea,[contenteditable="true"]')).filter(visible);
                    const byAttr = (selector) => inputs.find((el) => el.matches(selector));
                    let el = null;
                    if (kind === 'email') {
                        el = byAttr('input[type="email"], input[name="email"], input[name="emailOrPhone"], input[autocomplete="email"]')
                            || inputs.find((x) => /email|mobile|phone/i.test([x.getAttribute('aria-label'), x.placeholder, x.name].join(' ')))
                            || inputs.find((x) => x.type !== 'password' && x.type !== 'search' && x.type !== 'date');
                    } else if (kind === 'password') {
                        el = byAttr('input[type="password"], input[name="password"]');
                    } else if (kind === 'code') {
                        el = byAttr('input[name="email_confirmation_code"], input[name="confirmation_code"], input[autocomplete="one-time-code"]')
                            || inputs.find((x) => /confirmation|code|one-time/i.test([x.getAttribute('aria-label'), x.placeholder, x.name, x.autocomplete].join(' ')));
                    } else if (kind === 'name') {
                        el = byAttr('input[name="full_name"], input[name="name"], textarea[name="full_name"], textarea[name="name"], [contenteditable="true"][aria-label*="name" i]')
                            || inputs.find((x) => /full name|^name$/i.test([x.getAttribute('aria-label'), x.placeholder].join(' ')));
                    } else if (kind === 'username') {
                        el = byAttr('input[name="username"], input[aria-label*="username" i]');
                    } else if (kind === 'birthday') {
                        el = byAttr('input[type="date"]')
                            || inputs.find((x) => /birthday|date of birth/i.test([x.getAttribute('aria-label'), x.placeholder].join(' ')))
                            || ((document.body.innerText || '').toLowerCase().includes('birthday') && inputs.length >= 3 ? inputs[2] : null);
                    } else if (kind === 'device') {
                        el = inputs.find((x) => /device|name/i.test([x.getAttribute('aria-label'), x.placeholder].join(' ')));
                    }
                    if (!el) return false;
                    try { el.scrollIntoView({block: 'center'}); } catch (e) {}
                    el.focus();
                    if (el.isContentEditable) {
                        el.textContent = value;
                    } else {
                        const proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
                        const setter = Object.getOwnPropertyDescriptor(proto, 'value').set;
                        setter.call(el, value);
                    }
                    for (const type of ['input', 'change', 'blur']) el.dispatchEvent(new Event(type, {bubbles: true}));
                    return true;
                }""",
                {"kind": kind, "value": value},
            )
        )

    async def set_birthday(self) -> bool:
        try:
            selects = self.page.locator("select")
            count = await selects.count()
            month = day = year = None
            for index in range(count):
                select = selects.nth(index)
                try:
                    if not await select.is_visible():
                        continue
                    labels = await select.evaluate(
                        "el => Array.from(el.options).map((o) => (o.textContent || '').trim())"
                    )
                except Exception:
                    continue
                if "January" in labels and "May" in labels:
                    month = select
                elif "1" in labels and "31" in labels:
                    day = select
                elif "1993" in labels:
                    year = select
            if month and day and year:
                for select, values in (
                    (month, ("May", "5", "05")),
                    (day, ("15",)),
                    (year, ("1993",)),
                ):
                    await select.evaluate(
                        """(el, values) => {
                            const opt = Array.from(el.options).find((o) =>
                                values.includes((o.textContent || '').trim()) || values.includes(o.value)
                            );
                            if (!opt) return false;
                            el.value = opt.value;
                            for (const type of ['input', 'change', 'blur']) el.dispatchEvent(new Event(type, {bubbles: true}));
                            return true;
                        }""",
                        list(values),
                    )
                return True
        except Exception:
            pass
        text = await self.body_text()
        if "month" in text and "day" in text and "year" in text:
            if await self.click("Month", exact=True):
                await asyncio.sleep(0.4)
                await self.click("May", exact=True)
                await self.click("Day", exact=True)
                await asyncio.sleep(0.3)
                await self.click("15", exact=True)
                await self.click("Year", exact=True)
                await asyncio.sleep(0.3)
                await self.click("1993", exact=True)
                return True
        info = await self.input_info("birthday")
        if info.get("found") and info.get("type") == "date":
            return await self.set_input("birthday", BIRTHDAY)
        if info.get("found"):
            if await self.set_input("birthday", "05/15/1993"):
                return True
        if await self.click("Month", exact=True):
            await asyncio.sleep(0.4)
            await self.click("May", exact=True)
            await self.click("Day", exact=True)
            await asyncio.sleep(0.3)
            await self.click("15", exact=True)
            await self.click("Year", exact=True)
            await asyncio.sleep(0.3)
            await self.click("1993", exact=True)
            return True
        return False

    async def wait_for_code(self) -> str:
        if not self.mailbox:
            return ""
        code = await self.mail.wait_for_code(self.mailbox, timeout=90)
        if code:
            return code
        await self.click("Resend", "Resend code", "I didn't get a code", "I didn’t get a code", exact=False)
        return await self.mail.wait_for_code(self.mailbox, timeout=45)

    async def initial_form(self) -> bool:
        if self.initial_submitted:
            return False
        email = await self.input_info("email")
        if not email.get("found"):
            return False
        await self.set_input("email", self.account.email)
        await self.set_input("password", self.account.password)
        await self.set_birthday()
        if (await self.input_info("name")).get("found"):
            await self.set_input("name", self.account.full_name)
        try:
            name_locator = self.page.get_by_label("Full name", exact=False).first
            if await name_locator.count():
                try:
                    await name_locator.fill(self.account.full_name)
                except Exception:
                    await name_locator.click()
                    await self.page.keyboard.type(self.account.full_name)
                if not await name_locator.input_value():
                    await name_locator.click()
                    await self.page.keyboard.type(self.account.full_name)
        except Exception as exc:
            await self.log(f"name field fill failed: {exc}")
        if (await self.input_info("username")).get("found"):
            await self.set_input("username", self.account.username)
            current = await self.input_info("username")
            if not current.get("value"):
                try:
                    await self.page.fill('input[name="username"]', self.account.username)
                except Exception:
                    pass
        self.initial_submitted = True
        clicked = await self.click("Submit", "Sign up", "Next", "Continue", exact=True)
        await self.submit_form()
        try:
            await self.page.keyboard.press("Enter")
        except Exception:
            pass
        await asyncio.sleep(2.5)
        return True

    async def step(self) -> str | None:
        text = await self.body_text()
        if any(marker in text for marker in SUCCESS_MARKERS):
            return "done"
        if CODE_REJECTED.search(text):
            raise RetryFlow("confirmation code rejected", keep_cookies=True)
        if HUMAN_WALL.search(text):
            raise RetryFlow("human verification wall")
        if "/challenge" in self.page.url or "/suspended" in self.page.url:
            raise RetryFlow("challenge page")

        if re.search(r"enter a correct email|invalid email|email is not valid|something went wrong|please try again", text, re.I):
            if re.search(r"input username is invalid", text, re.I):
                self.account.username = random_username()
            if not self.error_since:
                self.error_since = time.monotonic()
            elif time.monotonic() - self.error_since >= 10:
                raise RetryFlow("page error persisted")
            self.initial_submitted = False
        else:
            self.error_since = 0.0

        if await self.initial_form():
            return None

        code = await self.input_info("code")
        if code.get("found"):
            if self.code_tried:
                raise RetryFlow("email code was not accepted")
            self.code_tried = True
            otp = await self.wait_for_code()
            if not otp:
                raise RetryFlow("OTP timeout")
            await self.set_input("code", otp)
            await asyncio.sleep(0.4)
            if not await self.click("Continue", "Next", "Confirm", "Submit", exact=True):
                await self.page.keyboard.press("Enter")
            await asyncio.sleep(2)
            if CODE_REJECTED.search(await self.body_text()):
                raise RetryFlow("confirmation code rejected", keep_cookies=True)
            return None

        password = await self.input_info("password")
        if password.get("found"):
            await self.set_input("password", self.account.password)
            await asyncio.sleep(0.3)
            await self.click("Next", "Continue", "Submit", exact=True)
            await asyncio.sleep(1.8)
            return None

        birthday = await self.input_info("birthday")
        if birthday.get("found") and not birthday.get("value"):
            await self.set_birthday()
            await self.click("Next", "Continue", "Submit", exact=True)
            await asyncio.sleep(1.8)
            return None

        name = await self.input_info("name")
        if name.get("found"):
            await self.set_input("name", self.account.full_name)
            if not (await self.input_info("username")).get("found"):
                await self.click("Next", "Continue", exact=True)
                await asyncio.sleep(1.8)
                return None

        username = await self.input_info("username")
        if username.get("found"):
            for _ in range(3):
                await self.set_input("username", self.account.username)
                await asyncio.sleep(0.4)
                current = await self.input_info("username")
                if not current.get("value"):
                    try:
                        await self.page.fill('input[name="username"]', self.account.username)
                    except Exception:
                        await self.page.click('input[name="username"]')
                        await self.page.keyboard.type(self.account.username)
                    await asyncio.sleep(0.4)
                await self.click("Submit", "Next", "Continue", exact=True)
                await self.submit_form()
                try:
                    await self.page.keyboard.press("Enter")
                except Exception:
                    pass
                await asyncio.sleep(2)
                text = await self.body_text()
                if re.search(r"input username is invalid|isn.?t available|not available|already (been )?taken|try another|unavailable", text, re.I):
                    self.account.username = random_username()
                    await self.log(f"username rejected; retrying as {self.account.username}")
                    continue
                return None
            raise RetryFlow("username rejected")

        if "agree to instagram" in text or "terms and policies" in text:
            await self.click("I agree", "Create account", "Sign up", "Continue", exact=True)
            await asyncio.sleep(2)
            return None

        if await self.click("Next", "Continue", "I agree", "Agree", "Get started", "Confirm", "Done", exact=False):
            await asyncio.sleep(1.5)
            return None
        return None

    async def _attempt(self) -> Account:
        await self.page.goto(SIGNUP_URL, wait_until="domcontentloaded", timeout=60000)
        await asyncio.sleep(2.5)
        for _ in range(60):
            if self.stop.is_set():
                raise RetryFlow("stopped")
            if await self.step() == "done":
                return self.account
            await asyncio.sleep(1.2)
        raise RetryFlow("signup step limit reached")

    async def clear_browser(self, keep_cookies: bool = False) -> None:
        if not keep_cookies:
            try:
                await self.page.context.clear_cookies()
            except Exception:
                pass
        try:
            await self.page.goto("about:blank", wait_until="domcontentloaded", timeout=15000)
            await self.page.evaluate("() => { try { localStorage.clear(); sessionStorage.clear(); } catch (e) {} }")
        except Exception:
            pass

    async def run(self) -> Account:
        self.account_dir.mkdir(parents=True, exist_ok=True)
        last_error = ""
        for attempt in range(1, self.max_retries + 1):
            self.attempt = attempt
            self.code_tried = False
            self.initial_submitted = False
            self.account = Account(password=random_password(), username=random_username())
            try:
                try:
                    self.mailbox = await self.mail.new_mailbox()
                except Exception as exc:
                    await self.log(f"mail.tm unavailable ({exc}); using instatempmail")
                    self.mail = self.alt_mail
                    self.mailbox = await self.mail.new_mailbox()
                self.account.email = self.mailbox.email
                await self.log(f"attempt {attempt}/{self.max_retries}: {self.account.email}")
                await self._attempt()
                await self.log("account created; setting up 2FA")
                try:
                    self.account.twofa_secret = await self.setup_2fa()
                except Exception as exc:
                    await self.log(f"2FA setup failed: {exc}")
                path = self.account_dir / f"{self.account.username}.json"
                path.write_text(json.dumps(self.account.as_json(), indent=2))
                self.account.extra["jsonPath"] = str(path)
                return self.account
            except RetryFlow as exc:
                if str(exc) == "stopped":
                    raise
                last_error = exc.reason
                await self.log(f"retry: {exc.reason}")
                if attempt >= self.max_retries:
                    break
                await self.clear_browser(keep_cookies=exc.keep_cookies)
                await asyncio.sleep(2)
            except Exception as exc:
                last_error = f"{exc}\n{traceback.format_exc()}"
                await self.log(f"attempt error: {last_error}")
                lowered = str(exc).lower()
                if any(marker in lowered for marker in ("connection closed", "browser has been closed", "target closed", "websocket", "driver")):
                    raise
                if attempt >= self.max_retries:
                    break
                await self.clear_browser()
                await asyncio.sleep(2)
        raise RuntimeError(last_error or "signup failed")

    async def setup_2fa(self) -> str:
        await self.page.goto(TWOFA_URL, wait_until="domcontentloaded", timeout=60000)
        await asyncio.sleep(4)
        deadline = time.monotonic() + 180
        turned_off = False
        key_saved = False
        while time.monotonic() < deadline:
            if self.stop.is_set():
                return self.account.twofa_secret
            await self.handle_reauth()
            text = await self.body_text()
            if "set up extra protection" in text:
                if await self.click("Get started", exact=True):
                    await asyncio.sleep(1)
                    continue
            if "choose how to confirm" in text or "help protect your account" in text:
                await self.click("Authentication app", "Authenticator app", exact=False)
                if await self.click("Continue", "Next", exact=True):
                    await asyncio.sleep(1)
                    continue
            if not turned_off and ("two-factor authentication is on" in text or "two-factor authentication is enabled" in text):
                await self.log("2FA is on — turning it off before setup")
                await self.turn_off_2fa()
                turned_off = True
                await asyncio.sleep(1)
                continue
            if "two-factor authentication is off" in text or "set up two-factor authentication" in text:
                turned_off = True
            if key_saved and ("two-factor authentication is on" in text or "two-factor authentication is enabled" in text):
                return self.account.twofa_secret

            secret = await self.find_secret()
            if not secret and TWOFA_SECRET:
                secret = TWOFA_SECRET
            if secret:
                self.account.twofa_secret = secret
                if await self.input_info("code").get("found"):
                    code = pyotp.TOTP(secret).now()
                    await self.set_input("code", code)
                    await asyncio.sleep(0.3)
                    submitted = await self.click("Next", "Done", "Confirm", "Continue", exact=True)
                    await asyncio.sleep(2)
                    if not submitted:
                        await self.page.keyboard.press("Enter")
                    key_saved = True
                    continue

            if await self.click("Can't scan", "Can’t scan", "Enter key manually", "Enter the key manually", "Show setup key", "Get setup key", exact=False):
                await asyncio.sleep(1)
                continue

            if await self.input_info("device").get("found"):
                await self.set_input("device", "Instagram Account Creator")
                await self.click("Next", "Continue", exact=True)
                await asyncio.sleep(1.5)
                continue

            if await self.click("Add", "Set up", "Set up two-factor authentication", "Get started", "Manage authentication", "Authentication app", "Authenticator app", exact=False):
                await asyncio.sleep(1.5)
                continue
            await asyncio.sleep(1.5)
        return self.account.twofa_secret

    async def handle_reauth(self) -> bool:
        text = await self.body_text()
        if not re.search(r"two step verification|enter the code we sent|check your email", text, re.I):
            return False
        code = await self.wait_for_code()
        if not code:
            return False
        if not await self.set_input("code", code):
            return False
        await self.click("Continue", "Next", "Confirm", exact=True)
        await asyncio.sleep(2)
        return True

    async def turn_off_2fa(self) -> None:
        for _ in range(3):
            await self.click("Manage authentication", "Two-factor authentication", exact=False)
            await asyncio.sleep(1)
            await self.click("Authentication app", "Authenticator app", exact=False)
            await asyncio.sleep(1)
            await self.click("Remove", "Remove app", exact=False)
            await asyncio.sleep(1)
            await self.click("Remove", "Turn off", exact=False)
            await asyncio.sleep(2)
            if "two-factor authentication is off" in await self.body_text():
                return

    async def find_secret(self) -> str:
        try:
            html = await self.page.evaluate("() => document.body ? document.body.innerHTML : ''")
            text = await self.page.evaluate("() => document.body ? (document.body.innerText || document.body.textContent) : ''")
        except Exception:
            return ""
        match = re.search(r"otpauth://totp/[^?]*\?[^\"']*secret=([A-Z2-7]{16,64})", html or "", re.I)
        if match:
            return match.group(1).upper()
        grouped = re.search(r"\b(?:[A-Z2-7]{4}[\s-]){3,}[A-Z2-7]{4}\b", text or "", re.I)
        if grouped:
            return re.sub(r"[\s-]", "", grouped.group(0)).upper()
        match = re.search(r"(?:secret(?:\s*key)?|setup key|manual key|authentication key)\s*[:=]?\s*([A-Z2-7]{16,64})", text or "", re.I)
        return match.group(1).upper() if match else ""
