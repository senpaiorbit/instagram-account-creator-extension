# IG Cookie Creator 2.0 Beta

Cookie-only Instagram account creator for Chrome MV3.

## What it does

1. Requests a task from `@Taskl1_bot` or `@taskazk_bot`.
2. Starts an Instagram signup with a mobile number from the number panel.
3. If the phone path fails with an unknown error, retries with a fresh temporary email.
4. Fetches the signup OTP automatically.
5. Captures a fresh Instagram cookie containing `sessionid` and `ds_user_id`.
6. Sends the cookie to the pinned cookie bot and waits for explicit confirmation.
7. Optionally starts the next account.

## Invalid or rejected OTP

The browser cookie is kept. The extension requests a new phone number or a new mailbox and retries. It never reuses the rejected contact.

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

Manifest: `2.0.0.2` (Chrome manifest versions cannot contain letters).  
UI label: `2.0 Beta 1`.
