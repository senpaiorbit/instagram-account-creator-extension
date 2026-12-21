# IG Cookie Creator 2.0 Beta

Email-first Instagram account creator for Chrome MV3.

## What it does

1. Requests a task from `@PayGoeasy_bot`, `@Taskl1_bot`, or `@taskazk_bot`.
2. Uses email signup by default. The **Signup contact** dropdown can switch to a mobile number from the SMS panel.
3. `@PayGoeasy_bot` supplies the `Email` or `Email ref` in its account details. The extension uses that address and asks the bot for the signup code.
4. `@Taskl1_bot` and `@taskazk_bot` supply no email, so the extension creates an Instagram Temp Mail address and reads the code from that inbox.
5. After the account is created, `@PayGoeasy_bot` runs the Accounts Center 2FA setup: turn 2FA off if needed, add a fresh authenticator key, capture the key, send it to the bot for the one-time code, enter the code, and click **Account registered**.
6. Cookie-only bots skip 2FA and receive the fresh Instagram cookie directly.
7. Optionally starts the next account.

## Contact modes

- **Email — default.** Recommended because the number SMS may not arrive. PayGoeasy uses the email from the bot. Cookie bots use a temporary mailbox.
- **Mobile number.** Uses the number panel and the SMS code. The phone path keeps the email preflight that was already in the beta.

## Invalid or expired confirmation code

When Instagram shows:

> The confirmation code you entered is invalid or has expired. Please make sure you entered your confirmation code correctly.

the extension keeps the browser cookies and retries with email. It does not clear the cookie jar for that exact error. Other verification walls still start from a clean state.

## 2FA

The **2FA** tab holds the code source, authenticator secret, digits, key copy, Accounts Center shortcut, and manual setup button. In backend mode the wizard uses the bot for the extra email code and the authenticator one-time code. It never asks for a manual OTP.

The `@PayGoeasy_bot` preset is the default. It sends the captured authenticator key to the bot and confirms **Account registered** when 2FA is on.

## Not included

- No Facebook flow.
- No EasyIncomeX0Bot flow.
- No manual OTP prompt in backend mode.
- No browser userscripts.

## Install

1. Open `chrome://extensions`.
2. Enable Developer mode.
3. Load unpacked and select this `v2/` folder.
4. Open the popup. The default bot is `@PayGoeasy_bot` and the default contact is **Email**.
5. Set the backend URL/X-Key if needed, then press **Run task**.

## Version

Manifest: `2.0.0.5` (Chrome manifest versions cannot contain letters).
UI label: `2.0 Beta 5`.
