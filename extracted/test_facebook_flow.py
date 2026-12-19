#!/usr/bin/env python3
"""End-to-end Facebook task test with a mocked bridge and a mocked signup page."""

import asyncio
import json
import os
import re
import shutil

from playwright.async_api import async_playwright

EXT = os.path.dirname(os.path.abspath(__file__))
LAYOUT = os.environ.get("FB_LAYOUT", "mobile")
TASK = os.environ.get("FB_TASK", "cookies")
STEPWISE = os.environ.get("FB_STEPWISE") == "1"
MOBILE_STEP = os.environ.get("FB_MOBILE_STEP") == "1"
DATE_INPUT = os.environ.get("FB_DATE_INPUT") == "1"
ERROR_ONCE = os.environ.get("FB_ERROR_ONCE") == "1"
TERMS_AFTER_CODE = os.environ.get("FB_TERMS_AFTER_CODE") == "1"
COOKIE_DOMAIN = os.environ.get("FB_COOKIE_DOMAIN", ".facebook.com")
RETRY_ONCE = os.environ.get("FB_RETRY_ONCE") == "1"
CONFIRM_PAGE = os.environ.get("FB_CONFIRM_PAGE") == "1"
DOB_CODE_CONFLICT = os.environ.get("FB_DOB_CODE_CONFLICT") == "1"
PROFILE = "/tmp/igext_facebook_profile_" + LAYOUT + "_" + TASK
BASE = "https://telegram-userbot-bridge-dhcr.onrender.com"
UID = "61597462061692"
CODE = "123456"

results = []


def check(name, ok, detail=""):
    results.append((name, ok, detail))
    print(("PASS  " if ok else "FAIL  ") + name + ((" :: " + detail) if detail else ""))
    return ok


def summarize():
    passed = sum(1 for _, ok, _ in results if ok)
    print("\n" + "=" * 60)
    print(f"RESULT: {passed}/{len(results)} checks passed")
    print("ALL CHECKS PASSED" if passed == len(results) else "SOME CHECKS FAILED")
    return 0 if passed == len(results) else 1


def build_signup_html(layout):
    values_js = """
const values = {};
window.__values = values;
document.querySelectorAll('input').forEach((input) => {
  input.addEventListener('input', () => {
    values[input.getAttribute('aria-label') || input.autocomplete] = input.value;
  });
});
"""
    code_input = (
        '<input type="text" autocomplete="off">'
        if CONFIRM_PAGE else
        '<input name="email_confirmation_code" inputmode="numeric" maxlength="6">'
    )
    code_js = """
document.getElementById('continue').onclick = () => {
  document.getElementById('codeStep').style.display = 'none';
  document.getElementById('termsStep').style.display = 'block';
};
document.getElementById('agree').onclick = () => {
  window.__agreeClicked = true;
  document.getElementById('termsStep').style.display = 'none';
  document.getElementById('saveStep').style.display = 'block';
};
document.getElementById('notNow').onclick = () => {
  window.__notNowClicked = true;
  document.cookie = 'c_user=__UID__; path=/';
  document.cookie = 'datr=testdatr; path=/';
  document.cookie = 'fr=testfr; path=/';
  document.body.innerHTML = '<h1>Welcome to Facebook</h1>';
};
""" if TERMS_AFTER_CODE else """
document.getElementById('continue').onclick = () => {
  document.cookie = 'c_user=__UID__; path=/';
  document.cookie = 'datr=testdatr; path=/';
  document.cookie = 'fr=testfr; path=/';
  document.body.innerHTML = '<h1>Welcome to Facebook</h1>';
};
"""
    if layout == "desktop":
        month_options = "".join(
            f'<div role="option">{month}</div>'
            for month in ["January", "February", "March", "April", "May", "June",
                          "July", "August", "September", "October", "November", "December"]
        )
        day_options = "".join(f'<div role="option">{day}</div>' for day in range(1, 32))
        year_options = "".join(f'<div role="option">{year}</div>' for year in range(1990, 2006))
        html = f"""<!doctype html><html><head><title>Facebook</title></head><body>
<form id="signupForm">
  <input autocomplete="given-name"><input autocomplete="family-name">
  <div role="combobox" aria-label="Select Month" id="monthCombo">Month</div>
  <div role="combobox" aria-label="Select Day" id="dayCombo">Day</div>
  <div role="combobox" aria-label="Select Year" id="yearCombo">Year</div>
  <div role="combobox" aria-label="Gender" id="genderCombo">Select your gender</div>
  <div id="monthOptions" style="display:none">{month_options}</div>
  <div id="dayOptions" style="display:none">{day_options}</div>
  <div id="yearOptions" style="display:none">{year_options}</div>
  <div id="genderOptions" style="display:none"><div role="option">Female</div><div role="option">Male</div></div>
  <input aria-label="Mobile number or email" autocomplete="email">
  <input aria-label="Password" type="password" autocomplete="new-password">
  <div role="button" id="submit">Submit</div>
</form>
<div id="codeStep" style="display:none">
  <h1>Enter the confirmation code</h1>
  {code_input}
  <button type="button" id="continue">Continue</button>
</div>
<div id="termsStep" style="display:none">
  <h1>Agree to Facebook's terms and policies</h1>
  <div role="button" id="agree">I agree</div>
</div>
<div id="saveStep" style="display:none">
  <h1>Save your login info?</h1>
  <div role="button" id="save">Save</div>
  <div role="button" id="notNow">Not now</div>
</div>
<script>
{values_js}
function setupCombo(comboId, optionsId) {{
  const combo = document.getElementById(comboId);
  const options = document.getElementById(optionsId);
  combo.onclick = () => {{ options.style.display = 'block'; }};
  options.querySelectorAll('[role=option]').forEach((option) => {{
    option.onclick = () => {{
      combo.textContent = option.textContent;
      options.style.display = 'none';
    }};
  }});
}}
setupCombo('monthCombo', 'monthOptions');
setupCombo('dayCombo', 'dayOptions');
setupCombo('yearCombo', 'yearOptions');
setupCombo('genderCombo', 'genderOptions');
document.getElementById('submit').onclick = () => {{
  const values = Array.from(document.querySelectorAll('input')).map((input) => input.value).join(' ');
  const combos = ['monthCombo', 'dayCombo', 'yearCombo', 'genderCombo']
    .map((id) => document.getElementById(id).textContent).join(' ');
  if (!values.includes('Sophie') || !values.includes('Pereira') ||
      !values.includes('sophie.pereira@outlook.com') || !values.includes('rakib@18') ||
      !combos.includes('May') || !combos.includes('15') ||
      !combos.includes('1993') || !combos.includes('Male')) {{
    window.__submitError = {{ values, combos }};
    return;
  }}
  document.getElementById('signupForm').style.display = 'none';
  document.getElementById('codeStep').style.display = 'block';
}};
{code_js}
</script>
</body></html>"""
        return html.replace("__UID__", UID)

    if STEPWISE:
        mobile_html = """<div id="mobileStep" style="display:none">
  <h1>What's your mobile number?</h1>
  <input aria-label="Mobile number" autocomplete="tel">
  <div role="button" id="mobileNext">Next</div>
  <div role="button" id="mobileSwitch">Sign up with email address</div>
</div>""" if MOBILE_STEP else ""
        account_html = mobile_html + """<div id="emailStep" style="display:none">
  <h1>What's your email address?</h1>
  <input aria-label="Email address" autocomplete="email">
  <div role="button" id="emailNext">Next</div>
</div>
<div id="passwordStep" style="display:none">
  <h1>Create a password</h1>
  <input aria-label="Password" type="password" autocomplete="new-password">
  <div role="button" id="passwordNext">Next</div>
</div>"""
    else:
        account_html = """<div id="accountStep" style="display:none">
  <input aria-label="Mobile number or email" autocomplete="email">
  <input aria-label="Password" type="password" autocomplete="new-password">
  <div role="button" id="submit">Submit</div>
</div>"""

    birthday_value = "1993-05-15" if DATE_INPUT else "15/05/1993"
    birthday_conflict = '<input aria-label="Confirmation code" maxlength="6">' if DOB_CODE_CONFLICT else ""
    birthday_pattern = r"/^\d{4}-\d{2}-\d{2}$/" if DATE_INPUT else r"/^\d{2}\/\d{2}\/\d{4}$/"
    html = rf"""<!doctype html><html><head><title>Facebook</title></head><body>
<div id="metaStart">
  <h1>Get started on Facebook with a Meta Account</h1>
  <div role="button" id="getStarted" aria-label="Get started">Get started</div>
  <div role="button" aria-label="Find my account">Find my account</div>
</div>
<div id="nameStep" style="display:none">
  <input aria-label="First name"><input aria-label="Surname">
  <div role="button" id="nameNext">Next</div>
</div>
<div id="birthdayStep" style="display:none">
  <input {'type="date" aria-label="Date of birth (0 years old)"' if DATE_INPUT else 'aria-label="Date of birth (DD/MM/YYYY)"'}>
  {birthday_conflict}
  <div id="birthdayError" style="display:none">Please enter a valid date of birth.</div>
  <div role="button" id="birthdayNext">Next</div>
</div>
<div id="genderStep" style="display:none">
  <div role="radio" aria-label="Female">Female</div>
  <div role="radio" aria-label="Male">Male</div>
  <div role="button" id="genderNext">Next</div>
</div>
{account_html}
<div id="codeStep" style="display:none">
  <h1>Enter the confirmation code</h1>
  {code_input}
  <button type="button" id="continue">Continue</button>
</div>
<div id="termsStep" style="display:none">
  <h1>Agree to Facebook's terms and policies</h1>
  <div role="button" id="agree">I agree</div>
</div>
<div id="saveStep" style="display:none">
  <h1>Save your login info?</h1>
  <div role="button" id="save">Save</div>
  <div role="button" id="notNow">Not now</div>
</div>
<script>
{values_js}
document.getElementById('getStarted').onclick = () => {{
  window.__getStartedClicked = true;
  document.getElementById('metaStart').style.display = 'none';
  document.getElementById('nameStep').style.display = 'block';
}};
document.getElementById('nameNext').onclick = () => {{
  const surname = document.querySelector('input[aria-label="Surname"]');
  if (!surname || !surname.value.trim()) {{
    window.__nameError = 'Surname cannot be empty.';
    return;
  }}
  document.getElementById('nameStep').style.display = 'none';
  document.getElementById('birthdayStep').style.display = 'block';
}};
document.getElementById('birthdayNext').onclick = () => {{
  const birthday = document.querySelector('input[aria-label="Date of birth (0 years old)"], input[aria-label="Date of birth (DD/MM/YYYY)"]');
  const birthdayOk = {birthday_pattern}.test(birthday ? birthday.value : '');
  if (!birthday || !birthdayOk) {{
    window.__birthdayError = 'Enter a valid date of birth.';
    return;
  }}
  if ({str(ERROR_ONCE).lower()} && !window.__birthdayErrorShown) {{
    window.__birthdayErrorShown = true;
    window.__birthdayError = 'Please enter a valid date of birth.';
    document.getElementById('birthdayError').style.display = 'block';
    return;
  }}
  document.getElementById('birthdayError').style.display = 'none';
  document.getElementById('birthdayStep').style.display = 'none';
  document.getElementById('genderStep').style.display = 'block';
}};
document.getElementById('genderNext').onclick = () => {{
  document.getElementById('genderStep').style.display = 'none';
  const nextStep = document.getElementById('mobileStep') || document.getElementById('emailStep') || document.getElementById('accountStep');
  if (nextStep) nextStep.style.display = 'block';
}};
document.querySelectorAll('[role=radio]').forEach((radio) => {{
  radio.onclick = () => {{ window.__gender = radio.getAttribute('aria-label'); }};
}});
const validateAccount = () => {{
  const values = Array.from(document.querySelectorAll('input')).map((input) => input.value).join(' ');
  if (!values.includes('Sophie') || !values.includes('Pereira') ||
      !values.includes('sophie.pereira@outlook.com') || !values.includes('rakib@18') ||
      !values.includes('{birthday_value}') || window.__gender !== 'Male') {{
    window.__submitError = {{ values, gender: window.__gender }};
    return false;
  }}
  return true;
}};
if (document.getElementById('submit')) {{
  document.getElementById('submit').onclick = () => {{
    if (!validateAccount()) return;
    document.getElementById('accountStep').style.display = 'none';
    document.getElementById('codeStep').style.display = 'block';
  }};
}}
if (document.getElementById('mobileSwitch')) {{
  document.getElementById('mobileSwitch').onclick = () => {{
    window.__switchedToEmail = true;
    document.getElementById('mobileStep').style.display = 'none';
    document.getElementById('emailStep').style.display = 'block';
  }};
}}
if (document.getElementById('emailNext')) {{
  document.getElementById('emailNext').onclick = () => {{
    const email = document.querySelector('input[aria-label="Email address"]');
    if (!email || !email.value.includes('@')) return;
    if (!window.__emailNextTried) {{
      window.__emailNextTried = true;
      return;
    }}
    document.getElementById('emailStep').style.display = 'none';
    document.getElementById('passwordStep').style.display = 'block';
  }};
  document.getElementById('passwordNext').onclick = () => {{
    const password = document.querySelector('input[aria-label="Password"]');
    if (!password || !password.value) return;
    if (!window.__passwordNextTried) {{
      window.__passwordNextTried = true;
      return;
    }}
    if (!validateAccount()) return;
    document.getElementById('passwordStep').style.display = 'none';
    document.getElementById('codeStep').style.display = 'block';
  }};
}}
{code_js}
</script>
</body></html>"""
    return html.replace("__UID__", UID)


def build_twofa_html():
    return """<!doctype html><html><head><title>Two-factor authentication</title></head><body>
<div id="intro">
  <h1>Two-factor authentication</h1>
  <div role="button" id="start">Get started</div>
</div>
<div id="method" style="display:none">
  <div role="button" id="auth">Authentication app</div>
  <div role="button" id="continue">Continue</div>
</div>
<div id="keyStep" style="display:none">
  <p>Scan the QR code or enter the key manually.</p>
  <div role="button" id="manual">Can't scan?</div>
  <div id="secret" style="display:none">Secret key: JBSW Y3DP EHPK 3PXP</div>
  <input aria-label="Code" inputmode="numeric" maxlength="6">
  <div role="button" id="next">Next</div>
</div>
<div id="done" style="display:none">Two-factor authentication is on</div>
<script>
document.getElementById('start').onclick = () => {
  document.getElementById('intro').style.display = 'none';
  document.getElementById('method').style.display = 'block';
};
document.getElementById('auth').onclick = () => {};
document.getElementById('continue').onclick = () => {
  document.getElementById('method').style.display = 'none';
  document.getElementById('keyStep').style.display = 'block';
};
document.getElementById('manual').onclick = () => {
  document.getElementById('secret').style.display = 'block';
};
document.getElementById('next').onclick = () => {
  if (document.querySelector("input[aria-label='Code']").value.length === 6) {
    document.getElementById('keyStep').style.display = 'none';
    document.getElementById('done').style.display = 'block';
  }
};
</script>
</body></html>"""


class MockBridge:
    def __init__(self):
        self.sequence = 0
        self.messages = []
        self.calls = []
        self.sent = []
        self.flow_steps = []
        self.task = "cookies"
        self.twofa_key = ""

    def add(self, text, buttons=None):
        self.sequence += 1
        message = {
            "id": "m_" + str(self.sequence),
            "sequence": self.sequence,
            "direction": "in",
            "text": text,
            "html": text,
            "buttons": buttons or [],
            "codes": [],
            "status": "received",
            "client_message_id": None,
            "error": None,
            "created_at": "2026-01-01T00:00:00Z",
            "expires_at": "2026-01-01T00:05:00Z",
        }
        self.messages.append(message)
        return message

    def out(self, text):
        self.sequence += 1
        message = {
            "id": "m_" + str(self.sequence),
            "sequence": self.sequence,
            "direction": "out",
            "text": text,
            "html": text,
            "buttons": [],
            "codes": [],
            "status": "sent",
            "client_message_id": None,
            "error": None,
            "created_at": "2026-01-01T00:00:00Z",
            "expires_at": "2026-01-01T00:05:00Z",
        }
        self.messages.append(message)
        return message

    def reply_to(self, text):
        if text.startswith("💰 Balance"):
            self.add("💰 Balance: 12.50 ৳", [["Tasks ▸", "Report"], ["Withdraw", "Balance"]])
        elif text == UID:
            if self.task == "twofa":
                self.add("🔐 Now enter your Facebook account 2FA Key:", [["Cancel"]])
            else:
                self.add("🍪 Now enter your Facebook account Cookies:", [["Cancel"]])
        elif re.fullmatch(r"[A-Z2-7]{16,}", text or ""):
            self.twofa_key = text
            self.add("🔓 2FA code generated successfully. 👍\n\n123456\n\n🍪 Now enter your Facebook account Cookies:", [["Cancel"]])
        elif "c_user=" in text:
            self.add("✅ Cookies received.", [["Ok, done"], ["Cancel"]])
        elif text == "Ok, done":
            self.add("✅ Your task is complete!\n\nIt is now under review.", [["Tasks ▸", "Report"]])
        elif text == "❌ Cancel":
            self.add("💠Select:", [["Tasks ▸", "Report"], ["Cancel"]])
        else:
            self.add("💠Select:", [["Tasks ▸", "Report"], ["Cancel"]])


async def main():
    bridge = MockBridge()
    bridge.task = TASK
    shutil.rmtree(PROFILE, ignore_errors=True)
    async with async_playwright() as p:
        launch = {
            "headless": True,
            "viewport": {"width": 1280, "height": 900} if LAYOUT == "desktop" else {"width": 420, "height": 760},
            "args": [
                f"--disable-extensions-except={EXT}",
                f"--load-extension={EXT}",
                "--no-first-run",
                "--no-default-browser-check",
            ],
        }
        if os.path.exists("/usr/bin/chromium"):
            launch["executable_path"] = "/usr/bin/chromium"
        else:
            launch["channel"] = "chromium"
        ctx = await p.chromium.launch_persistent_context(PROFILE, **launch)

        async def backend(route):
            request = route.request
            url = request.url
            bridge.calls.append({"method": request.method, "url": url, "body": request.post_data})
            if url.split("?")[0].endswith("/api/v1/sessions"):
                body = {"session_id": "s_fb_test", "status": "active", "target_bot": "EasyIncomeX0Bot"}
                await route.fulfill(status=201, content_type="application/json", body=json.dumps(body))
                return
            if "/flows/create-task" in url:
                payload = json.loads(request.post_data or "{}")
                steps = payload.get("steps") or []
                bridge.flow_steps.append(steps)
                if any(step.get("label") == "Send UID" for step in steps):
                    prompt = bridge.add("📝 Enter your Facebook account 14-16 digit UID:", [["Cancel"]])
                    body = {
                        "session_id": "s_fb_test",
                        "status": "completed",
                        "captures": {},
                        "next_cursor": prompt["sequence"],
                        "steps": [{"action": "click", "label": "Send UID", "status": "done", "codes": [], "message": prompt}],
                        "messages": [prompt],
                    }
                elif any(step.get("label") == "Ok, done" for step in steps):
                    done = bridge.add("✅ Your task is complete!\n\nIt is now under review.", [["Tasks ▸", "Report"]])
                    body = {
                        "session_id": "s_fb_test",
                        "status": "completed",
                        "captures": {},
                        "next_cursor": done["sequence"] - 1,
                        "steps": [{"action": "click", "label": "Ok, done", "status": "done", "codes": [], "message": done}],
                        "messages": [done],
                    }
                else:
                    account = bridge.add(
                        "👤 First name: Sophie\n👤 Last name: Pereira\n🔓 Password: rakib@18",
                        [["Send UID"], ["Cancel"]],
                    )
                    task_label = "0 fnd 2fa+cookies | 5.50 ৳" if bridge.task == "twofa" else "0 fnd cookies | 4.50 ৳"
                    body = {
                        "session_id": "s_fb_test",
                        "status": "completed",
                        "captures": {},
                        "next_cursor": account["sequence"],
                        "steps": [{"action": "click", "label": task_label, "status": "done", "codes": [], "message": account}],
                        "messages": [account],
                    }
                await route.fulfill(status=200, content_type="application/json", body=json.dumps(body))
                return
            if url.endswith("/messages") and request.method == "POST":
                text = json.loads(request.post_data or "{}").get("text", "")
                bridge.sent.append(text)
                bridge.out(text)
                bridge.reply_to(text)
                body = {
                    "session_id": "s_fb_test",
                    "duplicate": False,
                    "message": bridge.messages[-1],
                    "telegram_message_id": 1,
                    "generation": 0,
                    "expires_at": "2026-01-01T00:05:00Z",
                    "awaiting_reply": True,
                }
                await route.fulfill(status=201, content_type="application/json", body=json.dumps(body))
                return
            if "/messages" in url and request.method == "GET":
                from urllib.parse import parse_qs, urlparse
                query = parse_qs(urlparse(url).query)
                after = int((query.get("after") or ["0"])[0])
                batch = [m for m in bridge.messages if m["sequence"] > after]
                body = {"session_id": "s_fb_test", "messages": batch, "next_cursor": bridge.sequence}
                await route.fulfill(status=200, content_type="application/json", body=json.dumps(body))
                return
            if url.endswith("/stop"):
                body = {"session_id": "s_fb_test", "status": "stopped", "message": "stopped"}
                await route.fulfill(status=200, content_type="application/json", body=json.dumps(body))
                return
            body = {
                "status": "ok",
                "service": "telegram-userbot-bridge",
                "telegram": {"connected": True, "target_configured": True, "target_bots": ["EasyIncomeX0Bot"]},
            }
            await route.fulfill(status=200, content_type="application/json", body=json.dumps(body))

        async def temp_tf(route):
            if "/api/account" in route.request.url:
                await route.fulfill(
                    status=200,
                    content_type="application/json",
                    body=json.dumps({"email": "sophie.pereira@outlook.com"}),
                )
                return
            await route.fulfill(
                status=200,
                content_type="application/json",
                body=json.dumps([
                    {"from": "Facebook", "subject": "Your confirmation code", "text": "Your code is " + CODE}
                ]),
            )

        signup_html = build_signup_html(LAYOUT)
        twofa_html = build_twofa_html()
        stuck_html = """<!doctype html><html><head><title>Facebook</title></head><body>
<h1>Facebook</h1><p id="stuck">Please wait...</p>
</body></html>"""
        facebook_requests = {"reg": 0}

        async def facebook(route):
            url = route.request.url
            if "/security/2fac" in url or "accountscenter.facebook.com" in url:
                await route.fulfill(status=200, content_type="text/html", body=twofa_html)
                return
            if RETRY_ONCE and "/reg" in url:
                facebook_requests["reg"] += 1
                if facebook_requests["reg"] == 1:
                    await route.fulfill(status=200, content_type="text/html", body=stuck_html)
                    return
            if LAYOUT == "mobile" and not STEPWISE and "www.facebook.com/reg" in url:
                await route.fulfill(
                    status=302,
                    headers={"Location": "https://m.facebook.com/ig/login_via/app/?lva_source=register"},
                )
                return
            await route.fulfill(status=200, content_type="text/html", body=signup_html)

        await ctx.route(BASE + "/**", backend)
        await ctx.route("https://temp.tf/**", temp_tf)
        await ctx.route("https://www.facebook.com/**", facebook)
        await ctx.route("https://facebook.com/**", facebook)
        await ctx.route("https://m.facebook.com/**", facebook)
        await ctx.route("https://accountscenter.facebook.com/**", facebook)

        for _ in range(40):
            if ctx.service_workers:
                break
            await asyncio.sleep(0.25)
        if not check("service worker loaded", bool(ctx.service_workers)):
            await ctx.close()
            return summarize()

        ext_id = ctx.service_workers[0].url.split("/")[2]
        popup = await ctx.new_page()
        errors = []
        popup.on("pageerror", lambda error: errors.append(str(error)))
        await popup.goto(f"chrome-extension://{ext_id}/popup.html")
        await popup.wait_for_timeout(800)

        check("Facebook tab exists", await popup.locator("nav.tabs button[data-tab='facebook']").count() == 1)
        await popup.locator("nav.tabs button[data-tab='facebook']").click()
        check("Facebook pane opens", await popup.locator("section[data-pane='facebook']").is_visible())
        check("task defaults to cookies", await popup.locator("#fbTask").input_value() == "cookies")
        if TASK == "twofa":
            await popup.locator("#fbTask").select_option("twofa")
            check("2FA task selected", await popup.locator("#fbTask").input_value() == "twofa")
        check("cancel label", (await popup.locator("#backendCancel").inner_text()).strip() == "❌ Cancel")
        check("balance label", (await popup.locator("#backendBalance").inner_text()).strip() == "💰 Balance")
        check("Facebook mail defaults to mail.cx", await popup.locator("#fbMailProvider").input_value() == "mailcx")
        await popup.locator("#fbContactMode").select_option("mail")
        await popup.locator("#fbMailProvider").select_option("tempmail")

        fbpage = await ctx.new_page()
        await fbpage.goto("https://www.facebook.com/reg/")
        await fbpage.wait_for_timeout(500)

        async def seed_cookies():
            if TERMS_AFTER_CODE:
                return
            for _ in range(240):
                if await fbpage.locator("#codeStep").is_visible():
                    await ctx.add_cookies([
                        {"name": "c_user", "value": UID, "domain": COOKIE_DOMAIN, "path": "/"},
                        {"name": "datr", "value": "testdatr", "domain": COOKIE_DOMAIN, "path": "/"},
                        {"name": "fr", "value": "testfr", "domain": COOKIE_DOMAIN, "path": "/"},
                    ])
                    return
                await asyncio.sleep(0.25)

        cookie_task = asyncio.create_task(seed_cookies())
        await popup.locator("#fbRun").click()
        for _ in range(600 if TASK == "twofa" else 600):
            badge = (await popup.locator("#fbBadge").inner_text()).strip()
            if badge in ("done", "error", "cancelled"):
                break
            await popup.wait_for_timeout(250)

        badge_text = (await popup.locator("#fbBadge").inner_text()).strip()
        check("task completes", badge_text == "done")
        if RETRY_ONCE:
            check("stuck signup retried from scratch", facebook_requests["reg"] >= 2,
                  "reg requests=%s" % facebook_requests["reg"])
        result = await popup.locator("#fbResult").inner_text()
        check("account is shown", "Sophie Pereira" in result and "sophie.pereira@outlook.com" in result)
        check("uid is shown", UID in result)
        submit_error = await fbpage.evaluate("window.__submitError || null")
        check("form fields validated", not submit_error, json.dumps(submit_error))
        if LAYOUT == "mobile":
            check("Get Started clicked", await fbpage.evaluate("window.__getStartedClicked === true"))
        if STEPWISE:
            check("email Next fallback retried", await fbpage.evaluate("window.__emailNextTried === true"))
            check("password Next fallback retried", await fbpage.evaluate("window.__passwordNextTried === true"))
        if MOBILE_STEP:
            check("mobile number step switched to email", await fbpage.evaluate("window.__switchedToEmail === true"))
        if ERROR_ONCE:
            check("validation error retried", await fbpage.evaluate("window.__birthdayErrorShown === true"))
        if TERMS_AFTER_CODE:
            check("terms accepted", await fbpage.evaluate("window.__agreeClicked === true"))
            check("save login dismissed", await fbpage.evaluate("window.__notNowClicked === true"))

        session_call = next((call for call in bridge.calls if call["url"].split("?")[0].endswith("/api/v1/sessions")), None)
        session_body = json.loads(session_call["body"]) if session_call and session_call["body"] else {}
        check("session uses FB flow", "flow=FB" in (session_call["url"] if session_call else ""))
        check("session does not send target_bot", "target_bot" not in session_body)

        labels = [step.get("label") for step in (bridge.flow_steps[0] if bridge.flow_steps else [])]
        task_label = "0 fnd 2fa+cookies | 5.50 ৳" if TASK == "twofa" else "0 fnd cookies | 4.50 ৳"
        check(
            "flow follows the Facebook menu",
            labels == ["Tasks ▸", "Facebook Tasks", "Anymail/Number", task_label],
            str(labels),
        )
        check("uid sent to the bot", UID in bridge.sent)
        check("Send UID pressed", any(
            any(step.get("label") == "Send UID" for step in steps) for steps in bridge.flow_steps
        ))
        if TASK == "twofa":
            check("2FA key captured", bridge.twofa_key == "JBSWY3DPEHPK3PXP", bridge.twofa_key)
            check("2FA key sent to bot", bridge.twofa_key in bridge.sent)
        cookie_text = next((text for text in bridge.sent if "c_user=" in text), "")
        check("full cookie sent", "c_user=" + UID in cookie_text and "datr=" in cookie_text)
        check("cookie ends with c_user UID", cookie_text.rstrip().endswith("c_user=" + UID), cookie_text[-80:])
        check("Ok, done pressed", any(
            any(step.get("label") == "Ok, done" for step in steps) for steps in bridge.flow_steps
        ))
        check("no page errors", not errors, "; ".join(errors[:3]))

        await fbpage.locator("#fab").click()
        await fbpage.wait_for_timeout(300)
        check("floating Facebook log controls present", await fbpage.locator("#fb-log-toggle").count() == 1 and await fbpage.locator("#fb-log-refresh").count() == 1)
        await fbpage.locator("#fb-log-toggle").click()
        log_text = await fbpage.locator("#fb-log").inner_text()
        check("floating Facebook log has page entries", "Facebook page" in log_text)
        if STEPWISE:
            check("fallback retry is logged", "page unchanged — retrying" in log_text)

        await cookie_task
        await ctx.close()
    return summarize()


if __name__ == "__main__":
    raise SystemExit(asyncio.run(main()))
