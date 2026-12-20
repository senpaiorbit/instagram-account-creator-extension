# Instagram Account Creator Extension

Chrome MV3 extension that automates Instagram account creation, email verification, and sending the UID and cookies to the bot. Cookie-only mode; 2FA and Facebook panels are disabled.

## Source

The extension source is in [`extracted/`](extracted/). Load that folder as an unpacked extension in Chrome, or build the zip:

```bash
cd extracted
zip -r ../ig_account_creator_extension.zip manifest.json background.js bridge.js templates.js shared.js content.js facebook.js mail.js pagemode.js popup.html popup.js README.md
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
