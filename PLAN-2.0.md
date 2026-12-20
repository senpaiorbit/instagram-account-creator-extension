# Instagram Cookie-Only Extension 2.0 — Beta Plan

## 1. Goal

Build a new, reliable Chrome MV3 extension that does one job:

> Create one Instagram account, capture its fresh session cookie, send that cookie to the selected cookie-only Telegram bot, verify the bot accepted it, then optionally start the next account.

No 2FA, no Facebook, no browser scripts, no manual OTP prompts, no false success.

The existing 1.54.1 extension stays available as rollback until 2.0 passes its beta criteria.

---

## 2. Scope

### In scope

- Instagram signup on desktop or mobile web.
- Cookie-only task bots: `@Taskl1_bot`, `@taskazk_bot`.
- One contact source per run:
  - phone number from the number panel, or
  - automatic temporary email.
- Email or SMS signup code fetched automatically.
- Fresh Instagram cookie capture and validation.
- Cookie submission to the correct bot with explicit confirmation.
- Reload/service-worker restart recovery.
- Automatic loop with stop conditions.
- Popup and floating menu with cookie-only controls.
- Structured logs with secrets redacted.

### Out of scope

- 2FA setup or 2FA codes.
- Facebook account creation.
- EasyIncomeX0Bot and PayGoeasy_bot flows.
- Manual OTP entry in backend mode.
- Multi-account concurrency.
- Browser userscripts, standalone bundles, compact loaders.
- Storing backend secrets in the repository.

---

## 3. Architecture

### 3.1 Principles

1. **One state machine.** Every run has one explicit phase, one run ID, and one persisted record.
2. **Pin the bot.** A run stores its bot ID. Every send verifies the backend target. Target mismatch stops the run.
3. **No fallback target.** Never send a cookie to a previous bot, number bot, or unknown target.
4. **Fresh session only.** Clear Instagram cookies before signup; require a new `sessionid` and `ds_user_id`.
5. **Explicit success only.** Empty replies, timeouts, and ambiguous replies are failures.
6. **Idempotent submission.** A cookie is sent once per run. Retries reuse the same submission ID.
7. **Small permissions.** Only Instagram, the configured backend, and required Chrome APIs.
8. **No build step for v2.0.** Classic scripts with ordered loading and a shared namespace, so the unpacked folder is the release artifact.

### 3.2 Proposed layout

```text
v2/
  manifest.json
  shared/
    constants.js
    errors.js
    state.js
    storage.js
    messaging.js
    logger.js
    redact.js
  background/
    service-worker.js
    bridge-client.js
    task-runner.js
    cookie-service.js
    contact/
      phone-panel.js
      temp-mail.js
    watchdog.js
  content/
    content.js
    signup.js
    ui.js
    selectors.js
  popup/
    popup.html
    popup.js
    popup.css
  assets/
    icon16.png
    icon48.png
    icon128.png
```

### 3.3 Loading model

- Background: classic service worker with `importScripts(...)` for shared and background modules.
- Content script: ordered files from `manifest.json`; each attaches to `globalThis.IG2`.
- Popup: ordered `<script>` tags; same `IG2` namespace.
- No remote code, no eval, no dynamic imports.

---

## 4. Runtime flow

```text
IDLE
  -> PREPARING
  -> REQUESTING_TASK
  -> ACQUIRING_CONTACT
  -> OPENING_SIGNUP
  -> FILLING_SIGNUP
  -> WAITING_OTP
  -> SUBMITTING_SIGNUP
  -> CAPTURING_COOKIE
  -> VALIDATING_COOKIE
  -> SENDING_COOKIE
  -> CONFIRMING_BOT
  -> COMPLETE
  -> COOLDOWN / NEXT_RUN
```

Failure states:

```text
STOPPED
FAILED_RETRYABLE
FAILED_FATAL
PAUSED_FOR_USER (only when explicitly enabled)
```

Every transition writes:

```js
{
  schema: 2,
  runId,
  botId,
  phase,
  attempt,
  contactType,
  contactValue,
  account,
  cookieFingerprint,
  submissionId,
  lastError,
  updatedAt
}
```

---

## 5. Reliability design

### 5.1 State machine and resume

- Persist state in `chrome.storage.local` under `ig2_state`.
- Persist a heartbeat from the content script every 5 seconds.
- Background watchdog runs every 30 seconds using `chrome.alarms`.
- On service-worker restart:
  - if phase is active and heartbeat is fresh, reattach;
  - if stale beyond 90 seconds, resume from the last safe phase;
  - if resume is unsafe, stop and report.
- Use `runId` on every message so old content scripts cannot mutate a new run.

### 5.2 Bot target pinning

- Store `botId` in the run record.
- Before every bot operation:
  - `setTarget(run.botId)`;
  - require `{ ok: true }`;
  - otherwise throw `TARGET_MISMATCH`.
- Never catch-and-ignore target errors.
- Number-panel operations use the number bot only for number/SMS; immediately restore the task bot afterward.
- Cookie submission always restores and verifies the task bot first.

### 5.3 Cookie rules

- Clear Instagram cookies and site storage before each run.
- Capture cookies only from `instagram.com` / `.instagram.com` / `www.instagram.com`.
- Required cookies:
  - `sessionid`
  - `ds_user_id`
- Reject:
  - missing `sessionid`;
  - missing `ds_user_id`;
  - cookie identical to a previous run;
  - cookie older than the run start marker;
  - cookie captured before signup completion.
- Store only a fingerprint in logs; never log cookie values.
- Clear `ig2_cookie` after send, force stop, and reset.

### 5.4 Cookie submission

- Send the cookie once with a stable `submissionId`.
- Require a positive confirmation:
  - success text matching an allowlist, or
  - the bot’s real success button.
- Treat these as failure:
  - empty reply;
  - timeout;
  - `Please send...`;
  - `invalid`, `wrong`, `rejected`, `failed`;
  - target mismatch.
- Do not fabricate a success button label.
- If the bot asks for a UID, send `ds_user_id` once, then retry the cookie.
- Maximum one automatic resend of the same cookie.

### 5.5 OTP handling

Provider interface:

```js
ContactProvider = {
  acquire(run),
  release(run),
  signupValue(),
  requestCode(),
  readCode({ timeout, baseline }),
  classifyFailure(error)
}
```

Phone provider:

- request number from panel;
- set cursor baseline before number assignment;
- poll only messages after the baseline;
- accept direct `STATUS` replies and message/button codes;
- reject phone-number suffixes;
- retry with a new number after timeout.

Email provider:

- create a fresh mailbox per run;
- record address and inbox cursor;
- fetch the signup code;
- resend once if needed;
- fall back to a new mailbox after timeout.

No provider may open a manual code prompt in backend mode.

### 5.6 Retry policy

| Failure | Action |
|---|---|
| Network / 5xx | retry with backoff, max 3 |
| Rate limit | wait the stated time plus 1s |
| Busy session | cancel stale session, retry once |
| Target mismatch | stop immediately |
| Auth/X-Key | stop immediately |
| OTP timeout | new contact, max 3 |
| Verification wall | new contact, max 5 |
| Cookie missing | retry capture once, then new account |
| Cookie rejected | one new account, then stop |
| Confirmation timeout | one resend, then stop |
| Consecutive failures >= 3 | stop the loop |

### 5.7 Loop rules

- Start next account only after explicit confirmation.
- Clean cookies, site data, tab state, and run state between accounts.
- Default delay: 15–30 seconds with jitter.
- Stop after:
  - 3 consecutive failures;
  - configured account limit;
  - user stop;
  - fatal target/auth error.

---

## 6. Bot profiles

```js
const BOTS = {
  Taskl1_bot: {
    label: "@Taskl1_bot — cookie only",
    contact: "phone",       // or "email" after Phase 0 decision
    fallbackContact: "email",
    taskTemplate: "ig.task.taskl1"
  },
  taskazk_bot: {
    label: "@taskazk_bot — cookie only",
    contact: "phone",
    fallbackContact: "email",
    taskTemplate: "ig.task.taskazk"
  }
};
```

No other bots are selectable. Unknown stored bot values are coerced to `Taskl1_bot` and logged.

---

## 7. UI

### Popup

- Status: phase, bot, attempt, elapsed time, last error.
- Start cookie task / Stop.
- Bot select: Taskl1, taskazk.
- Contact mode: Auto / Phone / Email (only if both providers are enabled).
- Loop toggle and account limit.
- Settings:
  - backend URL;
  - X-Key;
  - health test;
  - log export.
- No 2FA, Facebook, or manual mail controls.

### Floating menu

- Run cookie task.
- Stop.
- Status.
- Show log.
- No 2FA section.
- No EasyIncomeX0Bot or PayGoeasy_bot options.
- No `auto` / `twofa` / `twofa+cookies` task modes.

---

## 8. Security

- No hardcoded X-Key in source.
- Require the user to enter the backend key; store it in `chrome.storage.local`.
- HTTPS only.
- Default backend host is an exact host permission.
- Custom backend URLs require `chrome.permissions.request()` for that origin.
- Redact cookies, session IDs, X-Key, and OTP codes from logs.
- Clear cookies and session state on force stop.
- Remove Facebook permissions and content scripts.
- Remove unused permissions: downloads, activeTab, scripting, declarativeNetRequest unless proven necessary.
- Add a confirmation dialog before sending a cookie to a newly entered backend URL.

---

## 9. Testing plan

### Unit tests

- State transitions and resume.
- Cookie validation:
  - missing sessionid;
  - missing ds_user_id;
  - duplicate cookie;
  - valid cookie.
- OTP parser:
  - phone suffix rejection;
  - direct STATUS reply;
  - code-only panel message;
  - old-code cursor rejection.
- Retry classification.
- Target pinning.
- Redaction.

### Integration tests with a mock bridge

Mock HTTP server implementing:

- `/api/v1/target`
- `/api/v1/session`
- `/api/v1/session` messages
- `/api/v1/reset`

Scenarios:

1. Target switch fails -> no cookie request.
2. Empty bot reply -> failure, no loop.
3. Missing ds_user_id -> failure.
4. Bot asks for UID -> UID sent once, then cookie.
5. Cookie accepted -> confirmed exactly once.
6. Cookie rejected -> one new-account retry, then stop.
7. Rate limit -> waits and retries.
8. Busy session -> cancel and retry.
9. OTP timeout -> new contact.
10. Service-worker restart mid-run -> resume without duplicate cookie.

### Playwright extension tests

- Extension loads.
- Popup has no 2FA/Facebook controls.
- Floating menu has only two bots and cookie task.
- Cookie-only mode never opens Accounts Center 2FA.
- Reload after signup resumes cookie submission.
- Force stop clears cookie state.

### Live beta

- 5 accounts with Taskl1.
- 5 accounts with taskazk.
- At least one reload during signup.
- At least one OTP timeout.
- At least one bot busy/rate-limit response.
- Zero wrong-bot sends.
- Zero false confirmations.

---

## 10. Milestones

### M0 — Decisions and skeleton

- Choose phone vs email primary.
- Choose whether to delete legacy 2FA/Facebook code now or later.
- Create `v2/` skeleton and manifest.
- Add shared constants, logger, storage, messaging.

### M1 — Bridge and state

- Implement bridge client with strict target.
- Implement state machine and persistence.
- Implement watchdog and heartbeat.
- Unit tests for target and state.

### M2 — Contact providers

- Implement phone provider.
- Implement email provider.
- Add provider fallback.
- Unit tests for OTP parsing and cursors.

### M3 — Signup and cookie

- Implement signup content script.
- Implement cookie capture and validation.
- Implement cookie submission and confirmation.
- Integration tests with mock bridge.

### M4 — UI

- Build popup.
- Build floating menu.
- Remove all 2FA/Facebook controls.
- Playwright UI tests.

### M5 — Reliability

- Resume after reload.
- Service-worker restart recovery.
- Loop stop conditions.
- Retry classification.
- Soak test with mock failures.

### M6 — Beta release

- Live smoke with both bots.
- Fix beta issues.
- Build `ig_account_creator_extension_2.0.zip`.
- Tag `v2.0.0-beta.1`.
- Keep 1.54.1 available for rollback.

---

## 11. Versioning

Chrome manifest versions cannot contain letters. Use:

- manifest: `2.0.0.1`, `2.0.0.2`, ...
- UI label: `2.0 Beta 1`, `2.0 Beta 2`, ...
- git tag: `v2.0.0-beta.1`, `v2.0.0-beta.2`, ...

---

## 12. Definition of done for 2.0 beta

- Only Taskl1/taskazk selectable.
- No 2FA or Facebook UI or runtime path.
- No manual OTP prompt.
- Fresh cookie required and validated.
- Cookie never sent to the wrong target.
- Empty/timeout reply never counts as success.
- Reload and service-worker restart recover safely.
- Force stop clears cookies and state.
- Mock integration tests pass.
- 10 live accounts complete with explicit bot confirmation.
- Release zip contains only the extension.

---

## 13. Open decisions

1. **Phone or temp mail as the primary contact?**
   - Recommended: provider abstraction with phone primary and email fallback for both cookie bots.
2. **Delete legacy Facebook/2FA code now or after beta?**
   - Recommended: leave 1.54.1 untouched; build `v2/` clean; delete legacy only after beta passes.
3. **Should custom backend URLs be allowed?**
   - Recommended: exact default host plus optional per-origin permission request.
4. **Default loop limit?**
   - Recommended: unlimited with 3 consecutive-failure stop, plus a configurable maximum.
