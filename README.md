# Instagram Account Creator Extension

Chrome MV3 extension that automates Instagram account creation, email verification, and Accounts Center 2FA setup.

## Source

The extension source is in [`extracted/`](extracted/). Load that folder as an unpacked extension in Chrome, or build the zip:

```bash
cd extracted
zip -r ../ig_account_creator_extension.zip manifest.json background.js content.js mail.js popup.html popup.js README.md
```

The packaged extension is also available as [`ig_account_creator_extension.zip`](ig_account_creator_extension.zip).

## Run with Playwright

Install Playwright and its Chromium build:

```bash
python3 -m pip install -r requirements.txt
python3 -m playwright install chromium
```

Launch Chromium with the extension loaded:

```bash
python3 playwright_runner.py
```

The runner opens `https://www.instagram.com/` in a persistent Chromium profile and keeps the browser open until you press Enter. The extension menu appears on the Instagram page.

Useful options:

```bash
python3 playwright_runner.py --url https://www.instagram.com/accounts/signup/email/
python3 playwright_runner.py --seconds 120
python3 playwright_runner.py --extension /absolute/path/to/extracted --profile /tmp/ig-profile
```

`--headless` is available, but Chromium extensions are not reliably loaded in headless mode. Use a headed browser when you need the extension UI.

## Tests

The test suite uses Playwright with the extension loaded. See [`extracted/README.md`](extracted/README.md) for the full list and expected counts.

```bash
cd extracted
IG_TEST_HEADLESS=1 python3 test_profile_human_wall.py
```


## Telegram + Lightpanda bot

The repository also includes a Telegram-controlled browser bot that uses **Lightpanda** instead of Chromium. Lightpanda keeps memory use low, which makes it suitable for a small Render web service.

The bot implements the signup flow in Playwright and automatically restarts Lightpanda and reconnects Playwright if the browser process closes:

- Creates a mail.tm mailbox
- Opens Instagram signup
- Fills email, password, birthday, name, and username
- Fetches the email confirmation code
- Handles rejected codes, OTP timeouts, human walls, challenge pages, and unknown-page retries
- Opens Accounts Center 2FA, captures the authenticator key, and submits a TOTP code
- Sends the resulting `{username}.json` back to Telegram

### Commands

- `/otp` — receive Facebook SMS OTPs with three mobile Playwright windows
- `/otpstop` — stop the OTP farm
- `/otpstatus` — show the current OTP batch
- `/create` — create one account and set up 2FA
- `/loop [count]` — create accounts continuously until `/stop` (or for `count` accounts)
- `/open` — open the Instagram signup page
- `/status` — show the current URL and title
- `/screenshot` — send a browser screenshot
- `/stop` — stop the running flow and close the browser
- `/help` — command list

Only the chat id in `ALLOWED_CHAT_ID` can use the bot. It defaults to `7183111659`.

### Run locally

```bash
python3 -m pip install -r requirements.txt
curl -fsSL -o /usr/local/bin/lightpanda \
  https://github.com/lightpanda-io/browser/releases/download/1.0.9/lightpanda-x86_64-linux
chmod +x /usr/local/bin/lightpanda
export TELEGRAM_BOT_TOKEN="..."
export ALLOWED_CHAT_ID="7183111659"
python3 bot.py
```

### Render

The included `Dockerfile` starts Lightpanda and the Telegram bot. The web service listens on `$PORT` for `/healthz`.

Set these Render environment variables:

- `TELEGRAM_BOT_TOKEN` — required
- `ALLOWED_CHAT_ID` — defaults to `7183111659`
- `MAX_RETRIES` — defaults to `5`
- `WEBHOOK_URL` — optional; set it to the public webhook URL to run in webhook mode
- `WEBHOOK_SECRET` — optional secret used in the webhook path and header

The free Render plan can spin down when idle. The deployed service uses Telegram webhook mode, so an incoming message wakes it; the first reply after a cold start can take a little longer.
