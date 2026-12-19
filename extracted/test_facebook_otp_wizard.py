import asyncio
import json
import os
import shutil

from playwright.async_api import async_playwright

EXT = os.path.dirname(os.path.abspath(__file__))
PROFILE = "/tmp/opencode/igext_fb_otp_wizard_profile"
BASE = "https://telegram-userbot-bridge-dhcr.onrender.com"
PHONES = ["+491111111111", "+491222222222", "+491333333333"]

HTML = '''<!doctype html><html><body>
<div id="home"><h1>Get started on Facebook with a Meta Account</h1><button id="start">Get started</button></div>
<div id="name" style="display:none"><h1>What's your name?</h1>
  <input placeholder="First name"><input placeholder="Last name"><button id="nameNext">Next</button></div>
<div id="birthday" style="display:none"><h1>What's your birthday?</h1>
  <input type="date" placeholder="Birthday"><button id="dobNext">Next</button></div>
<div id="gender" style="display:none"><h1>What's your gender?</h1>
  <div role="radio" aria-label="Female">Female</div><div role="radio" aria-label="Male">Male</div>
  <button id="genderNext">Next</button></div>
<div id="phone" style="display:none"><h1>What's your mobile number?</h1>
  <input placeholder="Mobile number"><button id="phoneNext">Next</button></div>
<div id="password" style="display:none"><h1>Create a password</h1>
  <input type="password" placeholder="Password"><button id="passwordNext">Next</button></div>
<div id="save" style="display:none"><h1>Save your login info?</h1>
  <button id="save">Save</button><button id="notNow">Not now</button></div>
<div id="terms" style="display:none"><h1>Agree to Facebook's terms and policies</h1>
  <button id="agree">I agree</button></div>
<div id="confirm" style="display:none"><h1>Confirm your mobile number</h1>
  <div role="radio" aria-label="Send code via WhatsApp" id="whatsapp">Send code via WhatsApp</div>
  <div role="radio" aria-label="Send code via SMS" id="sms">Send code via SMS</div>
  <button id="continue">Continue</button></div>
<div id="codeStep" style="display:none"><h1>Enter the confirmation code</h1>
  <input placeholder="Confirmation code" inputmode="numeric" maxlength="5">
  <button id="resend">I didn't receive the code</button>
  <div id="sheet" style="display:none"><button id="resendSms">Resend code to SMS</button></div>
  <button id="verify">Next</button></div>
<script>
window.__step='home'; window.__phone=''; window.__error=''; window.__resends=0;
const show=(id)=>{document.querySelectorAll('body > div').forEach(e=>{if(e.id!=='sheet')e.style.display='none';}); document.getElementById(id).style.display='block'; window.__step=id;};
document.getElementById('start').onclick=()=>show('name');
document.getElementById('nameNext').onclick=()=>{const a=document.querySelectorAll('#name input'); if(!a[0].value||!a[1].value){window.__error='missing name';return;} show('birthday');};
document.getElementById('dobNext').onclick=()=>{const v=document.querySelector('#birthday input').value; if(!v){window.__error='missing birthday';return;} show('gender');};
document.getElementById('genderNext').onclick=()=>{const m=document.querySelector('[aria-label="Male"]'); if(!m){window.__error='missing gender';return;} show('phone');};
document.getElementById('phoneNext').onclick=()=>{const v=document.querySelector('#phone input').value; if(!v){window.__error='missing phone';return;} window.__phone=v; show('password');};
document.getElementById('passwordNext').onclick=()=>{if(!document.querySelector('#password input').value){window.__error='missing password';return;} show('save');};
document.getElementById('notNow').onclick=()=>show('terms');
document.getElementById('agree').onclick=()=>show('confirm');
document.getElementById('sms').onclick=()=>{window.__sms=true;};
document.getElementById('continue').onclick=()=>{if(!window.__sms){window.__error='whatsapp selected';return;} show('codeStep');};
document.getElementById('resend').onclick=()=>{document.getElementById('sheet').style.display='block';};
document.getElementById('resendSms').onclick=()=>{window.__resends+=1;document.getElementById('sheet').style.display='none';};
</script></body></html>'''


class B:
    def __init__(self):
        self.seq = 0
        self.messages = []
        self.calls = []

    def add(self, text, buttons=None, direction="in"):
        self.seq += 1
        message = {
            "id": "m%d" % self.seq, "sequence": self.seq, "direction": direction,
            "text": text, "html": text, "buttons": buttons or [], "codes": [],
            "status": "received", "created_at": "2026-01-01T00:00:00Z",
        }
        self.messages.append(message)

    def reply(self, text):
        if text == "/start":
            self.add("🌍 Select your country:", [["Germany V1 +49 (1708) +0.002 USD"], ["Italy V1 +39 (4060) +0.002 USD"]])
        elif text == "STATUS":
            lines = ["FB OTP PANEL ✨:", "📩 YOUR STATUS", ""]
            for number in PHONES:
                lines += ["🇩🇪 Germany V1", "☎️ " + number, "⏳ waiting for OTP…", ""]
            lines += ["💵 Balance: 0.01 USD", "📩 OTPs on these numbers: 0"]
            self.add("\n".join(lines), [["🔄 Change Number"]])
        elif text.startswith("Germany") or text.startswith("Italy"):
            self.add(text + " Numbers Assigned:", [["📋 " + number + " V1"] for number in PHONES])
        else:
            self.add("FB OTP PANEL menu", [["GET NUMBER"]])


async def main():
    bot = B()
    shutil.rmtree(PROFILE, ignore_errors=True)
    async with async_playwright() as p:
        ctx = await p.chromium.launch_persistent_context(
            PROFILE, headless=True, viewport={"width": 420, "height": 800},
            args=[
                "--disable-extensions-except=" + EXT,
                "--load-extension=" + EXT,
                "--no-first-run", "--no-default-browser-check",
            ],
            executable_path="/usr/bin/chromium",
        )

        async def backend(route):
            request = route.request
            url = request.url
            bot.calls.append((request.method, url, request.post_data))
            if url.split("?")[0].endswith("/api/v1/sessions"):
                await route.fulfill(status=201, content_type="application/json", body=json.dumps({
                    "session_id": "s_wizard_test", "status": "active", "target_bot": "EARNOTPPANELBOT",
                }))
                return
            if "/flows/create-task" in url:
                payload = json.loads(request.post_data or "{}")
                labels = [str(step.get("label", "")) if isinstance(step, dict) else str(step)
                          for step in payload.get("steps") or []]
                label = next((item for item in labels if item.startswith("Germany") or item.startswith("Italy")), "")
                bot.reply(label)
                message = bot.messages[-1]
                await route.fulfill(status=200, content_type="application/json", body=json.dumps({
                    "session_id": "s_wizard_test", "status": "completed", "captures": {},
                    "next_cursor": message["sequence"],
                    "steps": [{"action": "click", "label": label, "status": "done", "codes": [], "message": message}],
                    "messages": [message],
                }))
                return
            if url.endswith("/messages") and request.method == "POST":
                text = json.loads(request.post_data or "{}").get("text", "")
                bot.add(text, direction="out")
                bot.reply(text)
                await route.fulfill(status=201, content_type="application/json", body=json.dumps({
                    "session_id": "s_wizard_test", "duplicate": False,
                    "message": bot.messages[-1], "telegram_message_id": 1,
                    "generation": 0, "expires_at": "2026-01-01T00:05:00Z", "awaiting_reply": True,
                }))
                return
            if "/messages" in url and request.method == "GET":
                from urllib.parse import urlparse, parse_qs
                query = parse_qs(urlparse(url).query)
                after = int((query.get("after") or ["0"])[0])
                batch = [message for message in bot.messages if message["sequence"] > after]
                await route.fulfill(status=200, content_type="application/json", body=json.dumps({
                    "session_id": "s_wizard_test", "messages": batch, "next_cursor": bot.seq,
                }))
                return
            if url.endswith("/stop"):
                await route.fulfill(status=200, content_type="application/json", body=json.dumps({
                    "session_id": "s_wizard_test", "status": "stopped", "message": "stopped",
                }))
                return
            await route.fulfill(status=200, content_type="application/json", body=json.dumps({
                "status": "ok", "telegram": {"connected": True, "target_configured": True, "target_bots": ["EARNOTPPANELBOT"]},
            }))

        async def facebook(route):
            await route.fulfill(status=200, content_type="text/html", body=HTML)

        await ctx.route(BASE + "/**", backend)
        await ctx.route("https://www.facebook.com/**", facebook)
        await ctx.route("https://facebook.com/**", facebook)
        await ctx.route("https://m.facebook.com/**", facebook)

        for _ in range(40):
            if ctx.service_workers:
                break
            await asyncio.sleep(0.25)
        if not ctx.service_workers:
            print("FAIL  service worker loaded")
            await ctx.close()
            return

        extension_id = ctx.service_workers[0].url.split("/")[2]
        popup = await ctx.new_page()
        await popup.goto("chrome-extension://" + extension_id + "/popup.html")
        await popup.wait_for_timeout(800)
        await popup.evaluate("() => chrome.storage.local.set({fb_farm_country:'random'})")
        await popup.evaluate("() => chrome.runtime.sendMessage({action:'fbFarm.start'})")

        pages = []
        for _ in range(120):
            pages = [page for page in ctx.pages if "facebook.com" in page.url]
            if len(pages) >= 3:
                break
            await asyncio.sleep(0.5)

        stored = {}
        for _ in range(160):
            stored = await popup.evaluate("async() => (await chrome.storage.local.get(['fb_farm_last'])).fb_farm_last || {}")
            windows = stored.get("windows") or []
            if len(windows) == 3 and all(window.get("stage") == "waiting_otp" for window in windows):
                break
            await asyncio.sleep(0.5)

        steps = []
        for page in pages:
            try:
                steps.append(await page.evaluate("() => window.__step"))
            except Exception:
                steps.append("missing")

        checks = [
            ("three Facebook windows", len(pages) >= 3),
            ("name page advanced", all(step in ("codeStep", "code") for step in steps)),
            ("password and terms advanced", all(step in ("codeStep", "code") for step in steps)),
            ("all windows reached code page", all(window.get("stage") == "waiting_otp" for window in (stored.get("windows") or []))),
            ("no page errors", all(not window.get("message", "").lower().startswith("error") for window in (stored.get("windows") or []))),
        ]
        for name, ok in checks:
            print(("PASS  " if ok else "FAIL  ") + name)
        print("STEPS", steps)

        print("RESULT:", sum(1 for _, ok in checks if ok), "/", len(checks))
        await popup.evaluate("() => chrome.runtime.sendMessage({action:'fbFarm.stop'})")
        await ctx.close()


asyncio.run(main())
