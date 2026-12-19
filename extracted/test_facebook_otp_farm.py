import asyncio, json, os, shutil
from playwright.async_api import async_playwright

EXT = os.path.dirname(os.path.abspath(__file__))
PROFILE = "/tmp/opencode/igext_fb_otp_farm_profile"
BASE = "https://telegram-userbot-bridge-dhcr.onrender.com"
CODE = "04952"
PHONES = ["+491111111111", "+491222222222", "+491333333333"]
PHONES_2 = ["+391111111111", "+391222222222", "+391333333333"]

HTML = '''<!doctype html><html><body>
<div id="signup">
  <h1>Create a new account</h1>
  <input name="firstname" placeholder="First name">
  <input name="lastname" placeholder="Last name">
  <input name="reg_email__" placeholder="Mobile number or email">
  <input type="password" name="reg_passwd__" placeholder="New password">
  <select name="birthday_month"><option value="">Month</option><option value="1">January</option><option value="2">February</option><option value="3">March</option><option value="4">April</option><option value="5">May</option><option value="6">June</option><option value="7">July</option><option value="8">August</option><option value="9">September</option><option value="10">October</option><option value="11">November</option><option value="12">December</option></select>
  <select name="birthday_day"><option value="">Day</option><option value="1">1</option><option value="2">2</option><option value="3">3</option><option value="4">4</option><option value="5">5</option><option value="6">6</option><option value="7">7</option><option value="8">8</option><option value="9">9</option><option value="10">10</option><option value="11">11</option><option value="12">12</option><option value="13">13</option><option value="14">14</option><option value="15">15</option><option value="16">16</option><option value="17">17</option><option value="18">18</option><option value="19">19</option><option value="20">20</option><option value="21">21</option><option value="22">22</option><option value="23">23</option><option value="24">24</option><option value="25">25</option><option value="26">26</option><option value="27">27</option></select>
  <select name="birthday_year"><option value="">Year</option><option value="1987">1987</option><option value="1988">1988</option><option value="1989">1989</option><option value="1990">1990</option><option value="1991">1991</option><option value="1992">1992</option><option value="1993">1993</option><option value="1994">1994</option><option value="1995">1995</option><option value="1996">1996</option><option value="1997">1997</option><option value="1998">1998</option><option value="1999">1999</option><option value="2000">2000</option><option value="2001">2001</option><option value="2002">2002</option></select>
  <label><input type="radio" name="sex" value="1"> Female</label>
  <label><input type="radio" name="sex" value="2"> Male</label>
  <button id="next">Next</button>
</div>
<div id="confirm" style="display:none">
  <h1>Confirm your mobile number</h1>
  <div role="radio" aria-label="Send code via WhatsApp" id="whatsapp">Send code via WhatsApp</div>
  <div role="radio" aria-label="Send code via SMS" id="sms">Send code via SMS</div>
  <button id="continue">Continue</button>
</div>
<div id="codeStep" style="display:none">
  <h1>Enter the confirmation code</h1>
  <input placeholder="Confirmation code" inputmode="numeric" maxlength="5">
  <button id="resend">Resend again</button>
  <button id="verify">Next</button>
</div>
<div id="done" style="display:none"><h1>Verified</h1></div>
<script>
window.__step='signup'; window.__phone=''; window.__code=''; window.__sms=false; window.__resends=0; window.__error='';
const first=document.querySelector('input[name=firstname]');
const last=document.querySelector('input[name=lastname]');
const contact=document.querySelector('input[name=reg_email__]');
document.getElementById('next').onclick=()=>{
 if(!first.value||!last.value||!document.querySelector('input[type=password]').value){window.__error='missing details';return;}
 window.__phone=contact.value; document.getElementById('signup').style.display='none'; document.getElementById('confirm').style.display='block'; window.__step='confirm';
};
document.getElementById('sms').onclick=()=>{window.__sms=true;};
document.getElementById('continue').onclick=()=>{
 if(!window.__sms){window.__error='whatsapp selected';return;}
 document.getElementById('confirm').style.display='none'; document.getElementById('codeStep').style.display='block'; window.__step='code';
};
document.getElementById('resend').onclick=()=>{window.__resends+=1;};
document.getElementById('verify').onclick=()=>{
 const input=document.querySelector('input[placeholder="Confirmation code"]'); window.__code=input.value;
 if(window.__code!=='__CODE__'){window.__error='bad code '+window.__code;return;}
 document.getElementById('codeStep').style.display='none'; document.getElementById('done').style.display='block'; window.__step='verified';
};
</script></body></html>'''.replace('__CODE__', CODE)


class B:
    def __init__(self):
        self.seq = 0
        self.messages = []
        self.calls = []
        self.flows = []
        self.batch = 0

    def add(self, text, buttons=None, direction="in"):
        self.seq += 1
        message = {
            "id": "m%d" % self.seq, "sequence": self.seq, "direction": direction,
            "text": text, "html": text, "buttons": buttons or [], "codes": [],
            "status": "received", "created_at": "2026-01-01T00:00:00Z",
        }
        self.messages.append(message)
        return message

    def out(self, text):
        self.add(text, direction="out")

    def reply(self, text):
        if text == "/start":
            self.add("🌍 Select your country:", [["Germany V1 +49 (1708) +0.002 USD"], ["Italy V1 +39 (4060) +0.002 USD"]])
            return
        if text == "STATUS":
            numbers = PHONES if self.batch <= 1 else PHONES_2
            lines = ["FB OTP PANEL ✨:", "📩 YOUR STATUS", ""]
            for number in numbers:
                lines += ["🇩🇪 Germany V1", "☎️ " + number, "⏳ 23m 21s left · 💰 0.002 USD", "⏳ waiting for OTP…", ""]
            lines += ["💵 Balance: 0.01 USD", "📩 OTPs on these numbers: 0"]
            self.add("\n".join(lines), [["🔄 Change Number"], ["🌍 Change Country"]])
            return
        if text == "GET NUMBER":
            self.add("Choose country", [["Germany V1"], ["Italy V1"]])
            return
        if text.startswith("Germany") or text.startswith("Italy"):
            numbers = PHONES if self.batch == 0 else PHONES_2
            self.batch += 1
            self.add(text + " Numbers Assigned:", [["📋 " + number + " V1"] for number in numbers])
            return
        self.add("FB OTP PANEL menu", [["GET NUMBER"], ["Change Country"], ["OTP GROUP"]])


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
                    "session_id": "s_farm_test", "status": "active", "target_bot": "EARNOTPPANELBOT",
                }))
                return
            if "/flows/create-task" in url:
                payload = json.loads(request.post_data or "{}")
                steps = payload.get("steps") or []
                labels = [str(step.get("label", "")) if isinstance(step, dict) else str(step) for step in steps]
                if any("GET NUMBER" in label for label in labels):
                    message = bot.add("Choose country", [["Germany V1"], ["Italy V1"]])
                    body = {
                        "session_id": "s_farm_test", "status": "completed", "captures": {},
                        "next_cursor": message["sequence"],
                        "steps": [{"action": "click", "label": "GET NUMBER", "status": "done", "codes": [], "message": message}],
                        "messages": [message],
                    }
                elif any(label.startswith("Germany") or label.startswith("Italy") for label in labels):
                    numbers = PHONES if bot.batch == 0 else PHONES_2
                    bot.batch += 1
                    label = next(label for label in labels if label.startswith("Germany") or label.startswith("Italy"))
                    message = bot.add(label + " Numbers Assigned:", [["📋 " + number + " V1"] for number in numbers])
                    body = {
                        "session_id": "s_farm_test", "status": "completed", "captures": {},
                        "next_cursor": message["sequence"],
                        "steps": [{"action": "click", "label": label, "status": "done", "codes": [], "message": message}],
                        "messages": [message],
                    }
                else:
                    message = bot.add("FB OTP PANEL menu", [["GET NUMBER"]])
                    body = {
                        "session_id": "s_farm_test", "status": "completed", "captures": {},
                        "next_cursor": message["sequence"],
                        "steps": [{"action": "click", "label": labels[0] if labels else "menu", "status": "done", "codes": [], "message": message}],
                        "messages": [message],
                    }
                await route.fulfill(status=200, content_type="application/json", body=json.dumps(body))
                return
            if url.endswith("/messages") and request.method == "POST":
                text = json.loads(request.post_data or "{}").get("text", "")
                bot.out(text)
                bot.reply(text)
                await route.fulfill(status=201, content_type="application/json", body=json.dumps({
                    "session_id": "s_farm_test", "duplicate": False,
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
                    "session_id": "s_farm_test", "messages": batch, "next_cursor": bot.seq,
                }))
                return
            if url.endswith("/stop"):
                await route.fulfill(status=200, content_type="application/json", body=json.dumps({
                    "session_id": "s_farm_test", "status": "stopped", "message": "stopped",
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

        worker = ctx.service_workers[0]
        extension_id = worker.url.split("/")[2]
        popup = await ctx.new_page()
        await popup.goto("chrome-extension://" + extension_id + "/popup.html")
        await popup.wait_for_timeout(800)
        await popup.evaluate("() => chrome.storage.local.set({fb_farm_country:'random'})")
        result = await popup.evaluate("() => chrome.runtime.sendMessage({action:'fbFarm.start'})")
        print("START", result)

        facebook_pages = []
        for _ in range(120):
            facebook_pages = [page for page in ctx.pages if "facebook.com" in page.url]
            if len(facebook_pages) >= 3:
                break
            await asyncio.sleep(0.5)
        print("WINDOWS", len(facebook_pages), [page.url for page in facebook_pages])
        if len(facebook_pages) < 3:
            print("FAIL  three Facebook windows")
            await ctx.close()
            return

        async def page_state(page):
            for _ in range(20):
                try:
                    return await page.evaluate("() => ({step:window.__step,phone:window.__phone,code:window.__code,input:(document.querySelector('input[placeholder=\"Confirmation code\"]')||{}).value||'',resends:window.__resends,error:window.__error})")
                except Exception:
                    await asyncio.sleep(0.3)
            return {"step": "missing", "phone": "", "code": "", "resends": 0, "error": "page unavailable"}

        for _ in range(120):
            stored = await popup.evaluate("async() => (await chrome.storage.local.get(['fb_farm_last'])).fb_farm_last || {}")
            windows = stored.get("windows") or []
            if len(windows) == 3 and all(window.get("stage") == "waiting_otp" for window in windows):
                break
            await asyncio.sleep(0.5)
        first_state = stored
        await asyncio.sleep(3)
        for _ in range(80):
            states = [await page_state(page) for page in facebook_pages]
            if all(state["step"] == "code" for state in states):
                break
            await asyncio.sleep(0.5)
        first_phones = [window.get("phone") for window in (first_state.get("windows") or [])]
        await asyncio.sleep(11)
        states = [await page_state(page) for page in facebook_pages]

        bot.add("Germany V1 +491111111111 OTP: " + CODE, [["🔑 " + CODE]])
        for _ in range(80):
            stored = await popup.evaluate("async() => (await chrome.storage.local.get(['fb_farm_last'])).fb_farm_last || {}")
            if stored.get("batchId", 0) >= 2:
                break
            await asyncio.sleep(0.5)
        stored2 = stored

        for _ in range(80):
            states2 = [await page_state(page) for page in facebook_pages]
            if all(state["step"] == "code" and state["phone"] in PHONES_2 for state in states2):
                break
            await asyncio.sleep(0.5)
        second_phones = [state.get("phone") for state in states2]

        checks = [
            ("three Facebook windows", len(facebook_pages) >= 3),
            ("first batch numbers filled", sorted(first_phones) == sorted(PHONES)),
            ("all windows reached code page", all(window.get("stage") == "waiting_otp" for window in (first_state.get("windows") or []))),
            ("SMS confirmation selected", all(not state.get("error") for state in states if state.get("step"))),
            ("OTP restarted the batch", stored2.get("batchId", 0) >= 2),
            ("OTP accepted in a window", any("OTP accepted" in line for line in (stored2.get("logs") or []))),
            ("second batch numbers filled", sorted(second_phones) == sorted(PHONES_2)),
            ("resend was requested", any((state.get("resends") or 0) > 0 for state in states) or any((state.get("resends") or 0) > 0 for state in states2)),
        ]
        for name, ok in checks:
            print(("PASS  " if ok else "FAIL  ") + name)
        print("RESULT:", sum(1 for _, ok in checks if ok), "/", len(checks))
        await popup.evaluate("() => chrome.runtime.sendMessage({action:'fbFarm.stop'})")
        await ctx.close()

asyncio.run(main())
