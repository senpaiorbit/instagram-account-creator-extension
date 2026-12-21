# IG Cookie Creator 2.0 Beta

Cookie-only Instagram account creator for Chrome MV3.

## What it does

1. Requests a task from `@Taskl1_bot` or `@taskazk_bot`.
2. Gets the account details and a mobile number from the number panel, but does not use the number yet.
3. Runs an email preflight: creates a temporary mailbox, fills the email signup form, waits for the email OTP, and submits it.
4. If the email OTP is accepted, keeps the same browser cookies and opens the phone signup with the saved bot number. If it is rejected, clears the cookies first, then opens the phone signup with the saved number.
5. Fetches the SMS OTP automatically and continues the normal signup flow.
6. Captures a fresh Instagram cookie containing `sessionid` and `ds_user_id`.
7. Sends the cookie to the pinned cookie bot and waits for explicit confirmation.
8. Optionally starts the next account.

## Invalid or rejected OTP

An accepted email OTP keeps the cookies. A rejected email OTP clears them before the phone pass. If the phone OTP is rejected, the extension clears the browser cookies, requests a new number, and retries. It never reuses the rejected contact.

## Not included

- No 2FA setup.
- No Facebook flow.
- No EasyIncomeX0Bot or PayGoeasy_bot.
- No manual OTP prompt in backend mode.
- No browser userscripts.

## Install

1. Open `chrome://extensions`.
2. Enable Developer mode.
3. Load unpacked and select this `v2/` folder.
4. Open the popup, set the backend URL/X-Key if needed, choose Taskl1 or taskazk, then run the cookie task.

## Version

Manifest: `2.0.0.4` (Chrome manifest versions cannot contain letters).  
UI label: `2.0 Beta 4`.
