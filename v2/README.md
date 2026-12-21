# IG Cookie Creator 2.0 Beta

Single-page Instagram account creator for Chrome MV3.

## What it does

1. Select a task bot: `@Taskl1_bot` or `@taskazk_bot`.
2. Select the task type: **Cookie only**, **Cookie + 2FA**, or **2FA — no cookie**.
3. Select the mail service. **mail.cx** is the default.
4. Run the task. The extension gets the account details, creates the Instagram account, handles the email code, and finishes the selected task type.
5. Optional loop starts the next account after confirmation.

## Single UI

The popup no longer uses a header or tabs. All controls are on one scrolling page:

- Create account
- Task backend and task type
- Mail inbox
- 2FA
- Live log

## Task types

- **Cookie only** — finish signup and send the fresh Instagram cookie.
- **Cookie + 2FA** — finish 2FA, then send the fresh Instagram cookie.
- **2FA — no cookie** — finish 2FA only; do not send a cookie.

## Mail services

The mail service dropdown uses the selected automatic provider. **mail.cx** is the default. Other options are Instagram Temp Mail, temp.tf, mail.tm, **Duck Mail**, and Custom for manual codes.

### Duck Mail aliases

Select **Duck Mail** to use one of these four `@duck.com` aliases:

- `stand-sly-snowsuit@duck.com`
- `draw-monthly-plaza@duck.com`
- `quake-expand-bust@duck.com`
- `nail-aloha-dice@duck.com`
- `transfer-fog-tug@duck.com`
- `channel-lapel-crop@duck.com`
- `slam-stew-shape@duck.com`
- `hypnoses-zit-cheek@duck.com`
- `evade-clang-human@duck.com`
- `poem-flick-march@duck.com`
- `hurling-perm-wired@duck.com`

The extension picks one at random for each new mailbox. All forwarded mail lands in `tanbirst1st1@uqu.me`, and the code reader polls that inbox, filters for the selected alias and Instagram mail, and extracts only a 6- or 8-digit confirmation code.

If Instagram rejects a code, the retry keeps the existing browser cookies and rotates to a new Duck alias. It does not wipe the cookie jar for an invalid/expired code.

## Instagram task bots

- `@Taskl1_bot` — cookie only.
- `@taskazk_bot` — cookie only, no 2FA.
- `@PayGoeasy_bot` — **email + 2FA**. The bot supplies the email, then the extension sets up 2FA and clicks **✅ Account registered**.
- `@EasyIncomeX0Bot` — **2FA only, no cookie**. Selecting it locks the task type to `2FA — no cookie` and uses the email/Duck mailbox for signup.
- **Custom bot** — cookie only. It fetches a random Indian name from `random-indian-name-generator.vercel.app`, creates a username as `firstname + lastname + 2 digits`, creates the account with the selected mailbox, verifies the Instagram session, and sends only the verified cookie to Telegram user `7183111659` using the built-in custom bot token.

The **User agent** setting defaults to **iPhone**. Desktop remains available as an option. New signups use the mobile/iPhone flow by default.

## 2FA

The 2FA card holds the code source, authenticator secret, digits, key copy, Accounts Center shortcut, and manual setup button. In backend mode the wizard uses the bot for the extra email code and the authenticator one-time code.

## Invalid or expired confirmation code

When Instagram shows:

> The confirmation code you entered is invalid or has expired. Please make sure you entered your confirmation code correctly.

the extension keeps the browser cookies and retries with email. It does not clear the cookie jar for that exact error. Other verification walls still start from a clean state.

## Not included

- No external detail bot.
- No Facebook UI.
- No manual OTP prompt in backend mode.
- No browser userscripts.

## Install

1. Open `chrome://extensions`.
2. Enable Developer mode.
3. Load unpacked and select this `v2/` folder.
4. Open the popup, choose the bot, task type, and mail service, then press **Run task**.

## Version

Manifest: `2.0.0.10` (Chrome manifest versions cannot contain letters).
UI label: `2.0 Beta 10`.
