# Instagram Account Creator — Browser Extension

Creates Instagram accounts in the browser and finishes Accounts Center 2FA:
signup → email code or mobile code → password → birthday → name → username → terms → 2FA off/on → Instagram cookie copied to the clipboard. The manual **Save JSON** button is still available.

A floating draggable menu works on Instagram desktop and mobile web. A 5-second
page checker resumes after reloads and runs fallback actions when a page stops
changing. After a successful account the optional **Loop** toggle starts another
account with fresh bot details; before restarting it clears Instagram cookies and
site storage (except a rejected-code retry, which keeps cookies), keeps the
render cache, and opens the signup email page directly.
It does not log in or out of an existing account.

## Telegram preset (one click)

**Run preset** asks the bridge bot for a task, reads the reply
`First name / Login / Password / Email`, fills those into the signup, clicks
**Get code** when the email-code box appears, sends the Instagram 2FA key to the
bot for the one-time code, then finds the bot's actual **✅ Account registered**
button (including the emoji), clicks it, and waits for the bot's
**report has been received** reply. After the Instagram cookie is copied, **Loop**
starts the next account with another account info block.

**Open 2FA** opens
`https://accountscenter.instagram.com/?theme=dark&entry_point=app_settings`.

Before each bot action the extension sends **💰 Balance** to verify the bot is
reachable and shows the reply in the menu. The final **✅ Account registered**
click skips that probe because the bot is waiting for the button and a probe can
cancel the pending registration. If the bridge answers
“Another session is awaiting a Telegram reply”, it sends **❌ Cancel**, stops the
stale session and retries. **Cancel** sends **❌ Cancel**; **Force stop** sends the
bot **❌ Cancel** instead of `/force`, stops the session, clears Instagram and
Accounts Center cookies/site storage, and clears all local task state. Render
cache is kept. Every restart opens the signup page directly instead of reusing
the old tab or stopping on the Instagram main page. If the bot does not return
the signup code, the extension asks it again, resends the Instagram email after
**120 seconds**, keeps the page open and, for automatic inboxes, restarts the
signup automatically instead of opening the manual code menu. Custom/manual
mailboxes still get a **10-minute** manual-code window. Backend restarts retry up to
five times, and a successful restart resets the restart budget, so a long AFK
session does not stop at the old limit. Unknown bridge errors are retried with
a fresh session, fresh cookies/site storage and new account details from the
bot. If the bot replies **“⏳ You are making requests too often.
Please wait 7 sec.”**, the extension waits that long plus one second and retries
the request instead of treating the message as a code or answer. Known problems
keep their normal fallbacks (code resend, alternate buttons, 2FA fallback and the
verification-wall retry).

## Install

**Chrome / Edge / Brave**
1. Open `chrome://extensions/`
2. Turn on **Developer mode**
3. **Load unpacked** → select this folder

**Firefox**
1. Open `about:debugging#/runtime/this-firefox`
2. **Load Temporary Add-on** → pick `manifest.json`

## Quick start

1. Click the extension icon → **Create** tab.
2. Set the signup email, or enter a mobile number with the country code and no `+` (example `22898671602`), then tick **Sign up with the mobile number**.
3. Choose **Desktop mode** for a wide window during signup. It returns to the mobile-sized window after 2FA setup finishes.
4. Set the name, optional username/password, retries and wall mode.
5. Press **Create account now** (or **➕ Create account** in the floating menu).

The extension opens the signup page directly, with no stop on the Instagram
main page:

- **Both modes** → `https://www.instagram.com/accounts/signup/email/`

`pagemode.js` detects the current page as mobile or desktop from the window
width, mobile host and user agent. It exposes `window.IGPageMode` to the content
script, so the URL and the form handling follow the actual page.

The newer one-page **“Get started on Instagram with a Meta Account”** form is
supported on both layouts. It fills the unlabeled email field, password,
Month / Day / Year dropdowns, full name and username, then clicks **Submit**.
The older multi-step wizard still works and tries **Confirm**, **Send code**,
**Continue**, and **Next** buttons. Automatic services mint an address and fill
the email code themselves.

## Floating menu

The menu lives in a **Shadow DOM**, so Instagram CSS and click handlers cannot
break it. It opens with one tap and stays open while its buttons are used.

| Item | Action |
|------|--------|
| **➕ Create account** | Run the real Instagram signup |
| **⏹ Stop create** | Stop the current signup or cooldown |
| **🖥️ Desktop mode** | Toggle the wide signup window; returns to mobile after 2FA |
| **Mail service** | Pick the verification inbox (automatic or custom) |
| **2FA** | Live code, **Auto setup**, **Capture**, **Save JSON**, **Copy code**, **Copy key** |
| **📊 Status** | Create/2FA state, verification wall, email and username |
| **⚙ Settings** | Open the popup |
| **✕ Close menu** | Hide the panel |

The ⚙ button is draggable with mouse, touch or pen; dragging never opens or
closes the menu.

## Create account

Popup → **Create** tab:

- **Email** — from the selected mail service, or your own with **Custom**.
- **Full name**, optional **Username** / **Password**. A typed username always
  wins over Instagram's suggestion. If it is taken, the extension retries once
  with two random digits.
- **Retries on a verification wall** — 5 by default, 1–20 allowed.
- **Cooldown between signups** — 0–240 minutes; `0` means no wait.
- **When Instagram asks for verification** — clear data and retry with a new mail,
  or pause and let you solve it in the page.

Wizard steps handled: email, email code, password, birthday, full name, username,
terms, and the post-signup onboarding sheet.

- The email field is checked before and inside the wizard loop, so a delayed
  render does not leave the flow on the email page.
- On the signup email step the extension waits **40 seconds** for the code. If it
  has not arrived, it clicks **I didn't receive the code** and then **Resend
  confirmation code** / **Get a new code**, waiting for Instagram's “We can send
  a new code in 0:06” timer first. It retries twice before asking for a manual
  code. In backend mode it finds the bot's real **📥 Get code** button (emoji
  included) and clicks it first, then clicks the page resend so the bot is
  already watching the mailbox, waits 40 seconds, resends once more if needed,
  and in loop mode starts a new account automatically when the bot never sends the code.
- If Instagram rejects the confirmation code (“The confirmation code you entered
  is invalid or has expired. Please make sure you entered your confirmation code
  correctly.”), the extension clears the Instagram cookies and site storage,
  clears cached OTP codes, and restarts the signup from the first page with the
  same mailbox. The 5-second page checker also catches the message if it appears
  after the wizard’s normal wait. Every restart clears the cookies first.
- “Confirm (that) you're human to use your profile” is treated as a restart
  wall, not a stop. Both the “that” and no-“that” wordings are matched. The
  5-second page checker also detects it as a backup and restarts the signup.
  Other generic “you're human” checks keep the normal wall-mode behavior instead
  of forcing a restart every time.
- Any unknown page error that stays visible for more than 10 seconds restarts
  the flow instead of leaving it stuck, even while the create wizard is busy.
- During 2FA email re-authentication it clicks **Get a new code** when the page
  offers it, waits 10 seconds before asking again, and retries up to three times
  until the code is accepted. The code is typed into the dialog's code field,
  never the device-name field.
- After **I agree**, a generic bot/verification wall stops the flow. The
  “Confirm (that) you're human to use your profile” wall is the exception and
  restarts. Otherwise the extension detects “Save your login info”, “Connect to
  Facebook” or “Add a profile photo”, skips those pages and opens Accounts
  Center 2FA.

## Accounts Center 2FA setup

**Auto setup** opens:

`https://accountscenter.instagram.com/password_and_security/two_factor/?theme=dark&entry_point=app_settings`

It turns 2FA **off first** when an authenticator is already configured, then
turns it **on again** with a fresh key:

1. **Get started** / **Manage authentication**.
2. Remove the existing authenticator (2FA off).
3. Add a new authenticator, name the device.
4. Read the key from the page (or click **Can't scan it?**).
5. Copy the key in four-character groups, e.g. `EHFT AKEF F5OO 5FR2`.
6. Enter the generated 6- or 8-digit code and confirm **Your two-factor
   authentication has been set up**.
7. For `@PayGoeasy_bot`, click **✅ Account registered** and wait for the report.
   For `@Taskl1_bot` and `@taskazk_bot`, the extension sends the complete cookie
   automatically. Then start the next account when **Loop** is on.

The post-signup “Set up extra protection” wizard uses the same steps. Accounts
Center may ask for an email code before changing 2FA. In backend mode the
extension waits up to three minutes for **Get extra email code** and another
three minutes for the code reply, instead of falling back to manual entry after
a few seconds. If the code has not arrived after 10 seconds, it clicks the
page's **Get a new code** / **Resend confirmation code** option and tries again,
up to three times.

Popup → **2FA** tab:

- **Code source** — `auto`, `totp`, `email`, `manual`.
- **Authenticator secret** — base32 or a full `otpauth://` link.
- **Code digits** — 6 or 8.
- **Auto setup 2FA (off → on)** — same Accounts Center wizard from the popup.
- **Generate now**, **Copy key**, **Save 2FA**, **Download {username}.json**.

## `{username}.json`

Written on demand from **Save JSON** or the 2FA capture button. The automatic
completion path copies the Instagram cookie instead of downloading this file:

```json
{
  "username": "alex4646034",
  "firstName": "Alex",
  "fullName": "Alex Morgan",
  "password": "…",
  "email": "…",
  "userId": "…",
  "twoFactorSecret": "EHFTAKEFF5OO5FR2",
  "twoFactorDigits": 6,
  "twoFactorPeriod": 30,
  "twoFactorCode": "123456",
  "twoFactorEnabled": true,
  "savedAt": "2026-01-01T00:00:00.000Z",
  "cookies": [ … ],
  "origins": [{ "origin": "https://www.instagram.com", "localStorage": { … } }]
}
```

The background worker downloads it; if the worker is unavailable, the content
script falls back to a Blob/anchor download.

## 5-second page checker

Every 5 seconds the content script records the URL, visible text and visible
inputs. It then:

- resumes an active create flow after a reload or SPA navigation;
- resumes a 2FA setup after a reload;
- stops only when a verification wall appears after Agree; otherwise retries it;
- after 30 seconds with no page change, dismisses dialogs and tries common
  primary actions (`Next`, `Continue`, `I agree`, `Agree`, `Get started`,
  `Confirm`, `Done`, `Save`);
- ignores changing countdown/live text when measuring page changes, so a timer
  cannot keep resetting the no-progress timer forever;
- retries a verification wall instead of stopping the AFK flow (it still stops
  if the wall appears after Agree);
- reloads the page to resume if the create worker has been stuck for more than
  8 minutes with no page change;
- guards against duplicate resumes with a busy flag, and logs an `alive` line
  once a minute so a stalled checker is visible in the log.

The wizard loop also has broad fallbacks for email, code, password, birthday,
name, username, terms and unknown intermediate pages.

Facebook signup uses **15 May 1993** (`1993-05-15`) as the date of birth. The
Facebook worker fills three-combobox, three-`select`, mobile `input[type=date]`
and free-text date layouts, and types `15/05/1993` where a text field is used.
It also ignores birthday/date fields when looking for the email confirmation
code, so a mobile DOB page cannot be mistaken for the code page. If the birthday
page does not advance, the page checker retries the whole signup from `/reg`.

## Facebook OTP loop (three windows)

The **Facebook → OTP loop** card is a separate, long-running flow for
**@EARNOTPPANELBOT**. It only needs to receive the OTP; it does not create or
submit an account for review.

The extension drives the same mobile wizard shown in the panel screenshots:

1. Opens **three mobile Facebook signup windows** and fills each one with a
   generated name, password, birthday and gender.
2. Fills **What's your name? → What's your birthday? → What's your gender?**
   and stops on **What's your mobile number?** before asking the bot for a batch.
3. Sends **/start**, picks a random country from the country menu, and uses the
   three numbers assigned by that one selection — one number per window.
4. Sends **STATUS** and reads the `📩 OTPs on these numbers` count and the
   `☎️` number list. The status reply verifies which numbers are active for the
   batch. It is checked again every 30 seconds while waiting.
5. Submits each number, fills the password, chooses **Not now** on the save-login
   page, accepts the terms, selects **Send code via SMS**, and waits on
   **Enter the confirmation code**.
6. Presses **I didn't receive the code**, then **Resend code to SMS** in every
   window every **10 seconds**.
7. The first OTP that arrives is entered in the matching window, then **all
   three windows are reset to the mobile signup page** and a new random-country
   batch is requested. No account is created.
8. If no OTP arrives within **90 seconds**, all three windows are reset and a new
   three-number batch is requested. The loop continues until **Stop**.

The three farm tabs use a mobile Chrome user agent, so Facebook serves the
mobile wizard (`Get started → name → birthday → gender → mobile → password →
save login → terms → SMS confirmation → code`).

The panel shows the batch country, countdown, each window's generated identity,
assigned number, and live stage. **Stop** ends the backend session and closes the
farm windows.


## Facebook contact mode

Facebook account details (first name, last name and password) always come from
**@EasyIncomeX0Bot**, like the earlier Facebook flow. The Facebook panel has a
**Signup contact** dropdown:

- **Mobile number (default)** — choose the **Number bot** and **Number country**.
  The bot's **GET NUMBER** menu supplies the country and number. Default country
  is **United Kingdom +44**. The extension strips the copy icon and the trailing
  `V3`/`V4` version marker from buttons such as `📋 +447559500675 V3`, fills the
  country selector, and puts the clean phone number into Facebook.
- **Email / mail service** — choose the mail service from the restored
  **Mail service** dropdown. The extension creates a mailbox and reads the code
  from it.

No proxy is used. The Facebook page opens while the number is being fetched, so
the signup page is ready immediately after the number arrives.

The SMS code is read from the number bot automatically. The reader scans the
whole bot session, so an OTP that arrives while the number is being selected is
not missed. It accepts 4–8 digit codes with or without the word "code", and
reads OTP buttons such as `🔑 04952`. The extension waits **up to 2 minutes** for
the OTP. If it still has no code, it restarts the whole Facebook task with a
fresh backend session and number instead of waiting forever on the code page.

If Facebook opens **Confirm your mobile number**, the extension selects **Send
code via SMS** instead of leaving the default **Send code via WhatsApp**
selected, then presses **Continue**. This works with `role="radio"` rows,
labels with radio inputs, buttons, and plain `div`/`span` rows. After that page
it fills the 5-digit confirmation code and presses **Next**. The code field is
found by name, placeholder, label or `inputmode`, and the value is written with
input/change events; leading-zero codes and split one-digit boxes are handled.

The cookie is **only** read after the code page and signup/confirmation pages
are gone. An old `c_user` cookie from a previous session is never submitted
while the account is still unverified.

After the account is created, the extension
switches back to **@EasyIncomeX0Bot** to send the UID, cookie and finish the
task. The cookie is normalized before sending: every browser cookie is kept,
duplicate `c_user` entries are removed, and `c_user=<UID>` is appended last so
the bot always receives the UID from the created account. The extension clicks
**Ok, done** whenever the button is present, even when the bot's cookie reply
does not contain the words "Ok, done"; it also scans the full session for the
final task-complete message. If that old task session has expired, the created
account is still saved.

### Instagram cookie format

Cookie-only Instagram bots receive one complete `name=value; ...` header. It
includes `datr`, `ig_did`, `mid`, `csrftoken`, `ds_user_id`, `sessionid`, `rur`,
`wd`, and every other `.instagram.com` cookie. `sessionid` is required; the
extension refuses to submit a cookie without it. Example shape:

```text
datr=2voja3oMhAvcsEPRVukTikK4; ig_did=054B767D-4171-4A05-8FA0-60D6B83C001A; mid=ayP62gABAAGBeDen6caNo00tXmGE; csrftoken=spo9y8WbwRhJvrGI9uxm8vnYFrMpZ0iQ; ds_user_id=25226133198; sessionid=...; rur=KND%2C25226133198%2C1798729801%3A01ff8f1d7088c7b0c5a208028073546c8e3a1f4e2d7e2fb04cdf96acdd826f7491061b5f; wd=360x624
```

Popup → **Mail**, or the **Mail service** dropdown in the floating menu:

| Service | Address | Codes |
|---------|---------|-------|
| **Custom** (default) | your own address | auto-fill off; type the code once |
| **Instagram Temp Mail** | `instatempmail.com` Livewire API | fetched and filled automatically |
| **temp.tf** | Outlook inbox API | fetched and filled automatically |
| **mail.tm** | free mailbox API | fetched and filled automatically |
| **mail.cx** | `uqu.me` disposable inbox API | fetched and filled automatically, including 5-digit Facebook codes |

The choice is stored in `ig_mail_provider`; the address and messages live in
`ig_mail_box` / `ig_mail_inbox`. Auto-created addresses use an animal name plus
three digits, for example `panda446@ovento.store` or `bear319@uqu.me`. A retry or
backend restart reuses the existing mailbox instead of minting a new one. If
Instagram Temp Mail cannot mint an animal-name address, the extension falls back
to mail.cx instead of accepting the site's `ig...` random address. Instagram
signup code screens with six single-digit boxes are filled one digit per box
automatically. Automatic providers never pop the manual code menu; a missing
code triggers an automatic restart with the same mailbox.

## Render backend preset

The Create tab and the floating menu include a one-click preset for the Render
bridge at `https://telegram-userbot-bridge-dhcr.onrender.com`.

- **Backend URL** — prefilled with the bridge URL.
- **Flow selector** — Instagram sessions use `?flow=IG`; Facebook sessions use
  `?flow=FB` and target `@EARNOTPPANELBOT`. Both use the same backend URL, X-Key,
  and 2FA key. Both flows send `/start` before opening the bot menu.
- **Instagram task bot** — choose `@PayGoeasy_bot`, `@Taskl1_bot`, or
  `@taskazk_bot`. `@PayGoeasy_bot` supplies the email and keeps the original
  behavior. `@Taskl1_bot` and `@taskazk_bot` are cookie-only: their account
  details contain no email, so the extension creates an Instagram Temp Mail
  address automatically and reads the signup code from it. These two bots skip
  2FA and receive the cookie directly.
- **X-Key** — built into this personal build. Leave the field blank to use it;
  typing a value overrides it. The `rnd_…` value is the backend's default
  **2FA key** (`DEFAULT_TWOFA_KEY`), not the API auth key.
- **2FA key** — prefilled with `rnd_XKCMd5WEk1pekpjGO1uvohiBOEpB`; sent as
  `/key <2fa key>` by the preset.

Starting a preset first calls the bridge's `/api/v1/reset` endpoint, which stops
every active session, including stale Telegram control sessions. It then stops
the known session from the other flow (Facebook vs Instagram) and switches the
target bot to the selected Instagram bot or `@EARNOTPPANELBOT` for Facebook.
This clears the “Another session is awaiting a Telegram reply. Retry shortly.”
lock even when the lock came from a Telegram control session.

If the backend responds with a **Service Suspended** page, the Render service is
offline. Restore or redeploy it, or enter its new URL in the popup. The extension
reports that condition instead of showing the raw HTML error page.

**Run create-task preset** creates a session and drives the bot's real menu:
`📋 Tasks` → `📱 Create Inst (2FA)` → `▶️ Start` → `📥 Get code` → optional
`📧 Get extra email code for 2FA` → send the 2FA key → `✅ Account registered`.
It shows the captured `code`, `code_2fa` and `one_time_code`. The bot often sends
“Searching…” before the actual code, so the extension polls the session messages
for the later code instead of stopping at the first reply. After 2FA the extension
does not guess the button text: it reads the bot message, clicks the real
**✅ Account registered** button, and waits for the report confirmation.
**Balance** sends **💰 Balance**, **Cancel** sends **❌ Cancel**, and **Force stop all**
sends **❌ Cancel**, stops the session, clears cookies/site storage and resets
local task state. It never sends `/force` and keeps the render cache.
**Loop** (on by default) sends **❌ Cancel** to return the bot to its menu, stops
the finished session, clears Instagram cookies and site storage, keeps the render
cache, detaches the old tabs, asks the bot for another account and starts the next
signup directly at the signup email page. Turn it off in the popup or floating menu
to stop after one account.
**Test connection** checks `/health`, and **Stop backend session** calls the
session stop endpoint. The flow can take a few minutes; keep the popup open.

The manifest allows `https://*.onrender.com/*` so the extension can reach the
bridge directly from the service worker.

## Files

| File | Purpose |
|------|---------|
| `manifest.json` | MV3 manifest; runs on instagram.com and accountscenter.instagram.com |
| `shared.js` | Shared DOM, timing, input, click and log utilities for both site flows |
| `content.js` | Shadow-DOM menu, signup wizard, 2FA setup, 5s page checker |
| `mail.js` | Content script for the `instatempmail.com` inbox tab fallback |
| `background.js` | Service worker: cookies, downloads, logs, temp-mail providers |
| `popup.html` / `popup.js` | Tabbed UI: Create, 2FA, Mail, Log |
| `test_menu.py` | Floating menu, debug log, drag, popup and mobile test (27 checks) |
| `test_create_account.py` | End-to-end signup wizard + resend cooldown (8 checks) |
| `test_create_onboarding.py` | Signup → reloaded onboarding → Accounts Center 2FA (11 checks) |
| `test_post_signup_2fa.py` | Post-signup 2FA wizard and JSON export (13 checks) |
| `test_2fa_setup.py` | Accounts Center 2FA off → on, email reauth, cookie copy (12 checks) |
| `test_page_check.py` | 5-second page checker resumes an active create flow, including old active state (6 checks) |
| `test_mail_autofill.py` | Temp-mail address + automatic signup code (10 checks) |
| `test_mail_api.py` | instatempmail.com API mailbox (11 checks) |
| `test_bot_retry.py` | Verification wall retry, give-up, pause, cooldown (24 checks) |
| `test_backend_preset.py` | Bot account info starts the signup, built-in key, test/stop calls (14 checks) |
| `test_backend_2fa.py` | Bot supplies extra email and one-time codes; key sent once, success screen, Account registered button, report, ❌ Cancel and loop restart (18 checks) |
| `test_backend_code.py` | Backend preset, real 📥 Get code button, rate-limit wait and retry, bot code fills Instagram without a manual box (11 checks) |
| `test_backend_force.py` | 💰 Balance, ❌ Cancel, ❌ Cancel Force stop, cookie clearing, rejected-code cookie retention, retries, restart budget reset and signup-page loop restart (22 checks) |
| `test_code_rejected.py` | Rejected signup code restarts from the first page (5 checks) |
| `test_page_error_restart.py` | Unknown page error visible for 10s restarts the flow (5 checks) |
| `test_profile_human_wall.py` | 5-second checker restarts on the profile human wall (4 checks) |
| `test_facebook_flow.py` | Facebook mobile/desktop signup, page-based fallback, date/error recovery, terms/save prompts, real-style confirmation page, mobile cookie handling, cookie normalization, `Ok, done` without reply text, stuck-signup repair/restart and floating log (20–27 checks) |
| `test_facebook_number_flow.py` | Number-bot button parsing (`📋 +447559500675 V3`), country selector, phone copied into Facebook, **Confirm your mobile number** with WhatsApp default, SMS option selection and Continue, leading-zero 5-digit SMS OTP in a placeholder-only field, stale-cookie protection, cookie submission without "Ok, done" text, and full task completion (10 checks). `FB_NO_OTP=1` adds a 4-check OTP-timeout restart scenario. |
| `test_facebook_otp_farm.py` | Three Facebook windows, random generated identities, one three-number batch, SMS confirmation, 10-second resend, OTP accepted, and a fresh second batch after the first OTP (8 checks) |
| `test_facebook_live_smoke.py` | Real Facebook `/reg` DOM: fills name, birthday, gender, email and password; blocks every POST so no account is created; `FB_LIVE_RETRY=1` proves a stuck page reloads `/reg` and retries the whole signup (16–18 checks) |
| `test_facebook_live_finish.py` | Optional live profile: reads real `c_user`/`xs`, sends the exact UID and full cookie through the bot protocol against a local mock, and completes `Ok, done` (7 checks) |


## Testing

```bash
cd /workspace/project/extracted
IG_TEST_HEADLESS=1 python3 test_menu.py
IG_TEST_HEADLESS=1 python3 test_create_account.py
IG_TEST_HEADLESS=1 python3 test_create_onboarding.py
IG_TEST_HEADLESS=1 IG_TEST_DIGITS=8 python3 test_post_signup_2fa.py
IG_TEST_HEADLESS=1 python3 test_2fa_setup.py
IG_TEST_HEADLESS=1 python3 test_page_check.py
IG_TEST_HEADLESS=1 python3 test_bot_retry.py
IG_TEST_HEADLESS=1 python3 test_mail_autofill.py
IG_TEST_HEADLESS=1 python3 test_mail_api.py
IG_TEST_HEADLESS=1 python3 test_backend_preset.py
IG_TEST_HEADLESS=1 python3 test_backend_2fa.py
IG_TEST_HEADLESS=1 python3 test_backend_code.py
IG_TEST_HEADLESS=1 python3 test_backend_force.py
IG_TEST_HEADLESS=1 python3 test_code_rejected.py
IG_TEST_HEADLESS=1 python3 test_page_error_restart.py
IG_TEST_HEADLESS=1 python3 test_profile_human_wall.py
```

The 2FA tests use the requested test key **`EHFT AKEF F5OO 5FR2`**
(normalised `EHFTAKEFF5OO5FR2`). Expected results:

- `test_menu.py` — 24/24
- `test_create_account.py` — 8/8
- `test_create_onboarding.py` — 11/11
- `test_post_signup_2fa.py` — 12/12
- `test_2fa_setup.py` — 12/12
- `test_page_check.py` — 6/6
- `test_bot_retry.py` — 24/24
- `test_mail_autofill.py` — 10/10
- `test_backend_preset.py` — 14/14
- `test_backend_2fa.py` — 18/18
- `test_backend_code.py` — 11/11
- `test_backend_force.py` — 22/22
- `test_code_rejected.py` — 5/5
- `test_page_error_restart.py` — 5/5
- `test_profile_human_wall.py` — 4/4
- `test_mail_api.py` — 11/11

## Notes

Only use this on accounts you own. Instagram may rate-limit or suspend accounts
that show automated behaviour.
