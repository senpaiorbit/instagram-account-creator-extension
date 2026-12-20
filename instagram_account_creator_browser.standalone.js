/* Instagram Account Creator — standalone browser-console edition v1.53.5
 *
 * Paste this whole file into the browser DevTools Console while on
 * https://www.instagram.com/accounts/signup/phone/ (or Facebook).
 * It needs no extension, no userscript manager, no @require and no eval.
 */
(() => {
  "use strict";
  if (window.__igbStandaloneLoaded) return;
  window.__igbStandaloneLoaded = true;

  const VERSION = "1.53.5";
  const igbSleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const POPUP_CSS = "\n  :root {\n    --bg: #0b0b0d;\n    --card: #151517;\n    --card-2: #1b1b1e;\n    --line: #29292e;\n    --line-soft: #232327;\n    --text: #f4f4f6;\n    --muted: #9a9aa1;\n    --dim: #6f6f77;\n    --blue: #0a84ff;\n    --green: #2fd27a;\n    --red: #ff6b6b;\n    --grad: linear-gradient(135deg, #f9ce34, #ee2a7b 52%, #6228d7);\n  }\n  * { box-sizing: border-box; margin: 0; padding: 0; }\n  body {\n    width: 400px;\n    max-height: 600px;\n    display: flex;\n    flex-direction: column;\n    background: var(--bg);\n    color: var(--text);\n    font: 13px/1.45 -apple-system, BlinkMacSystemFont, \"Segoe UI\", Roboto, Helvetica, Arial, sans-serif;\n    -webkit-font-smoothing: antialiased;\n  }\n\n  /* ---------- header ---------- */\n  header {\n    display: flex;\n    align-items: center;\n    gap: 11px;\n    padding: 14px 16px 12px;\n    border-bottom: 1px solid var(--line-soft);\n  }\n  .logo {\n    width: 32px; height: 32px; flex: 0 0 32px;\n    border-radius: 10px;\n    background: #20242b;\n    border: 1px solid #303641;\n    color: #dce5f2;\n    display: grid; place-items: center;\n    font-size: 11px; font-weight: 700; letter-spacing: .3px;\n  }\n  .titles { flex: 1; min-width: 0; }\n  h1 { font-size: 14.5px; font-weight: 700; letter-spacing: -0.2px; }\n  .sub { font-size: 11px; color: var(--dim); margin-top: 1px; }\n  .chip {\n    display: inline-flex; align-items: center; gap: 6px;\n    font-size: 10.5px; font-weight: 600; letter-spacing: .3px;\n    padding: 4px 9px; border-radius: 999px;\n    background: rgba(255,255,255,.06); color: var(--muted);\n    border: 1px solid var(--line);\n  }\n  .chip .dot { width: 6px; height: 6px; border-radius: 50%; background: var(--dim); }\n  .chip.run { color: var(--green); border-color: rgba(47,210,122,.35); background: rgba(47,210,122,.1); }\n  .chip.run .dot { background: var(--green); }\n\n  /* ---------- tabs ---------- */\n  nav.tabs {\n    display: flex;\n    gap: 3px;\n    padding: 8px 12px;\n    border-bottom: 1px solid var(--line-soft);\n    background: #0e0e10;\n  }\n  nav.tabs button {\n    flex: 1;\n    padding: 7px 4px;\n    font: inherit; font-size: 11.5px; font-weight: 600;\n    color: var(--dim);\n    background: transparent;\n    border: 0; border-radius: 8px;\n    cursor: pointer;\n    transition: background .15s ease, color .15s ease;\n  }\n  nav.tabs button:hover { color: var(--muted); background: rgba(255,255,255,.04); }\n  nav.tabs button.active { color: var(--text); background: var(--card-2); }\n\n  /* ---------- panes ---------- */\n  main { flex: 1; overflow-y: auto; padding: 12px; }\n  main::-webkit-scrollbar { width: 8px; }\n  main::-webkit-scrollbar-thumb { background: #2e2e33; border-radius: 8px; }\n  section[data-pane] { display: none; }\n  section[data-pane].active { display: block; }\n\n  .card {\n    background: var(--card);\n    border: 1px solid var(--line);\n    border-radius: 13px;\n    padding: 13px;\n    margin-bottom: 10px;\n  }\n  .card:last-child { margin-bottom: 0; }\n  .card-head {\n    display: flex; align-items: center; gap: 8px;\n    margin-bottom: 11px;\n  }\n  .card-head h2 {\n    font-size: 12px; font-weight: 600;\n    letter-spacing: 0; text-transform: none;\n    color: var(--text);\n  }\n  .badge {\n    font-size: 10px; font-weight: 600;\n    padding: 2px 7px; border-radius: 999px;\n    background: rgba(255,255,255,.07); color: var(--muted);\n  }\n  .badge.green { background: rgba(47,210,122,.14); color: var(--green); }\n  .badge.grey { background: rgba(255,255,255,.07); color: var(--dim); }\n  .spacer { flex: 1; }\n\n  /* ---------- fields ---------- */\n  .field { margin-bottom: 10px; }\n  .field:last-child { margin-bottom: 0; }\n  label.lbl {\n    display: block;\n    font-size: 11px; font-weight: 500;\n    color: var(--muted); margin-bottom: 5px;\n  }\n  input[type=\"text\"], input[type=\"password\"], input[type=\"number\"], textarea, select {\n    width: 100%;\n    padding: 9px 11px;\n    font: inherit; font-size: 12.5px;\n    color: var(--text);\n    background: #0e0e10;\n    border: 1px solid #303036;\n    border-radius: 9px;\n    outline: none;\n    transition: border-color .15s ease, box-shadow .15s ease;\n  }\n  input:focus, textarea:focus, select:focus {\n    border-color: var(--blue);\n    box-shadow: 0 0 0 3px rgba(10,132,255,.16);\n  }\n  input::placeholder, textarea::placeholder { color: #5c5c64; }\n  input:disabled { opacity: .55; }\n  select {\n    appearance: none; -webkit-appearance: none;\n    padding-right: 30px;\n    background-image: url(\"data:image/svg+xml;charset=utf-8,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='6'%3E%3Cpath fill='%239a9aa1' d='M0 0h10L5 6z'/%3E%3C/svg%3E\");\n    background-repeat: no-repeat;\n    background-position: right 11px center;\n    cursor: pointer;\n  }\n  textarea { resize: vertical; font-size: 12px; line-height: 1.5; }\n  .row { display: flex; gap: 8px; }\n  .row > * { flex: 1; min-width: 0; }\n  .row.tight { gap: 6px; }\n\n  /* ---------- buttons ---------- */\n  .btn {\n    display: inline-flex; align-items: center; justify-content: center; gap: 6px;\n    width: 100%; padding: 10px 12px;\n    font: inherit; font-size: 12.5px; font-weight: 600;\n    border: 0; border-radius: 9px;\n    cursor: pointer;\n    transition: filter .15s ease, transform .08s ease, background .15s ease;\n  }\n  .btn:active { transform: scale(.985); }\n  .btn:disabled { opacity: .5; cursor: not-allowed; }\n  .btn-primary { background: var(--blue); color: #fff; }\n  .btn-primary:hover:not(:disabled) { filter: brightness(1.08); }\n  .btn-ghost { background: #26262b; color: var(--text); }\n  .btn-ghost:hover { background: #2f2f35; }\n  .btn-danger { background: rgba(255,107,107,.12); color: var(--red); }\n  .btn-danger:hover { background: rgba(255,107,107,.18); }\n  .btn-outline {\n    background: transparent; color: #66b6ff;\n    border: 1px dashed #34343a;\n  }\n  .btn-outline:hover { border-color: #4a4a52; background: rgba(10,132,255,.06); }\n  .btn-sm { padding: 7px 10px; font-size: 11.5px; width: auto; }\n  .btn-row { display: flex; gap: 8px; margin-top: 9px; }\n  .btn + .btn { margin-top: 8px; }\n  .btn-row .btn + .btn { margin-top: 0; }\n\n  .hint { font-size: 10.5px; line-height: 1.5; color: var(--dim); margin-top: 8px; }\n  .hint b { color: var(--muted); font-weight: 600; }\n  code {\n    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;\n    font-size: 10.5px; color: #b9b9c0;\n    background: rgba(255,255,255,.06);\n    padding: 1px 5px; border-radius: 5px;\n  }\n\n  /* ---------- status strip ---------- */\n  .status {\n    display: none;\n    margin: 0 12px 10px;\n    padding: 9px 11px;\n    font-size: 11.5px; line-height: 1.4;\n    border-radius: 10px;\n    border: 1px solid var(--line);\n  }\n  .status.show { display: block; }\n  .status.ok { background: rgba(47,210,122,.09); border-color: rgba(47,210,122,.3); color: #7be0a8; }\n  .status.err { background: rgba(255,107,107,.09); border-color: rgba(255,107,107,.3); color: #ff9a9a; }\n  .status.warn { background: rgba(255,196,83,.09); border-color: rgba(255,196,83,.3); color: #ffd486; }\n  .status.info { background: rgba(10,132,255,.09); border-color: rgba(10,132,255,.3); color: #7cc0ff; }\n\n  /* ---------- mail ---------- */\n  .addr {\n    display: flex; align-items: center; gap: 8px;\n    margin-top: 8px; padding: 9px 10px;\n    background: #0e0e10;\n    border: 1px solid #303036;\n    border-radius: 9px;\n    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;\n    font-size: 11.5px;\n    word-break: break-all;\n  }\n  .addr.empty { color: var(--dim); font-family: inherit; font-style: italic; }\n\n  /* ---------- totp ---------- */\n  .totp {\n    display: flex; align-items: center; justify-content: center;\n    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;\n    font-size: 22px; letter-spacing: 5px;\n    padding: 10px; border-radius: 10px;\n    color: var(--green);\n    background: rgba(47,210,122,.07);\n    border: 1px solid rgba(47,210,122,.22);\n  }\n  .totp.empty { font-size: 12px; letter-spacing: 1px; color: var(--dim); background: rgba(255,255,255,.03); border-color: var(--line); }\n\n  /* ---------- log ---------- */\n  .log {\n    height: 230px; overflow-y: auto;\n    padding: 9px 10px;\n    font-size: 10.5px; line-height: 1.55;\n    color: var(--muted);\n    background: #0b0b0d;\n    border: 1px solid var(--line);\n    border-radius: 10px;\n  }\n  .log div { white-space: pre-wrap; word-break: break-word; margin-bottom: 2px; }\n  .log::-webkit-scrollbar { width: 8px; }\n  .log::-webkit-scrollbar-thumb { background: #2e2e33; border-radius: 8px; }\n\n\n  .checkline {\n    display: flex; align-items: flex-start; gap: 8px;\n    font-size: 11.5px; color: var(--muted);\n    cursor: pointer; margin: 10px 0 2px;\n  }\n  .checkline input { margin-top: 2px; accent-color: var(--blue); }\n\n  /* ---------- run bar ---------- */\n  footer {\n    display: flex; gap: 8px;\n    padding: 10px 12px 12px;\n    border-top: 1px solid var(--line-soft);\n    background: #0e0e10;\n  }\n\n  /* ---------- OTP farm ---------- */\n  .farm-card { padding: 16px; }\n  .farm-head { align-items: flex-start; }\n  .farm-sub { margin-top: 3px; color: var(--dim); font-size: 11px; }\n  .farm-board {\n    margin-top: 12px; padding: 12px;\n    background: #101114; border: 1px solid var(--line-soft); border-radius: 11px;\n  }\n  .farm-batch-line {\n    display: flex; align-items: center; justify-content: space-between; gap: 12px;\n    color: var(--muted); font-size: 11px;\n  }\n  .farm-clock {\n    color: var(--text); font-family: ui-monospace, SFMono-Regular, Menlo, monospace;\n    font-size: 11px; font-variant-numeric: tabular-nums;\n  }\n  .farm-progress {\n    height: 3px; margin: 10px 0 12px; overflow: hidden;\n    background: #23262c; border-radius: 3px;\n  }\n  .farm-progress i {\n    display: block; width: 0; height: 100%; background: #5b8def;\n    transition: width .4s ease;\n  }\n  .farm-windows { display: grid; gap: 6px; }\n  .farm-window {\n    display: grid; grid-template-columns: 20px minmax(0, 1fr) auto;\n    align-items: center; gap: 9px;\n    padding: 8px 9px; border-radius: 8px; background: #15171b;\n    border: 1px solid #23262c;\n  }\n  .farm-index {\n    color: var(--dim); font-family: ui-monospace, SFMono-Regular, Menlo, monospace;\n    font-size: 10px; font-variant-numeric: tabular-nums;\n  }\n  .farm-main { min-width: 0; }\n  .farm-name { color: var(--text); font-size: 11.5px; line-height: 1.3; }\n  .farm-phone {\n    margin-top: 1px; color: var(--muted); font-size: 10.5px;\n    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;\n    font-variant-numeric: tabular-nums; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;\n  }\n  .farm-state {\n    display: inline-flex; align-items: center; gap: 5px;\n    color: var(--muted); font-size: 10px; white-space: nowrap;\n  }\n  .farm-state::before {\n    content: \"\"; width: 6px; height: 6px; border-radius: 50%;\n    background: #5a5f69;\n  }\n  .farm-state[data-stage=\"waiting_otp\"]::before,\n  .farm-state[data-stage=\"filling\"]::before { background: #d5a84c; }\n  .farm-state[data-stage=\"verified\"]::before { background: var(--green); }\n  .farm-state[data-stage=\"error\"]::before { background: var(--red); }\n  .farm-controls { display: flex; gap: 8px; margin-top: 10px; }\n  .farm-controls .btn { flex: 1; }\n  .farm-controls .btn + .btn { margin-top: 0; }\n  .farm-country { margin-top: 10px; margin-bottom: 0; }\n  .farm-log {\n    display: none; margin-top: 10px; max-height: 130px; overflow: auto;\n    padding: 9px 10px; background: #0d0e11; border: 1px solid var(--line-soft);\n    border-radius: 8px; color: var(--muted);\n    font: 10px/1.55 ui-monospace, SFMono-Regular, Menlo, monospace;\n    white-space: pre-wrap; word-break: break-word;\n  }\n";
  const POPUP_HTML = "<!DOCTYPE html>\n<html lang=\"en\">\n<head>\n<meta charset=\"UTF-8\">\n<meta name=\"viewport\" content=\"width=device-width, initial-scale=1.0\">\n<title>IG Account Creator</title>\n\n</head>\n<body>\n\n<header>\n  <div class=\"logo\" aria-hidden=\"true\">IG</div>\n  <div class=\"titles\">\n    <h1>IG Account Creator</h1>\n    <div class=\"sub\">create account \u2192 2FA \u2192 save JSON</div>\n  </div>\n</header>\n\n<nav class=\"tabs\">\n  <button type=\"button\" data-tab=\"create\" class=\"active\">Create</button>\n  <button type=\"button\" data-tab=\"facebook\">Facebook</button>\n  <button type=\"button\" data-tab=\"twofa\">2FA</button>\n  <button type=\"button\" data-tab=\"mail\">Mail</button>\n  <button type=\"button\" data-tab=\"log\">Log</button>\n</nav>\n\n<div id=\"status\" class=\"status\"></div>\n\n<main>\n  <!-- ============ CREATE ============ -->\n  <section data-pane=\"create\" class=\"active\">\n    <div class=\"card\">\n      <div class=\"card-head\"><h2>Create account</h2></div>\n      <div class=\"field\" id=\"emailField\">\n        <label class=\"lbl\" for=\"suEmail\">Email</label>\n        <div class=\"row tight\">\n          <input type=\"text\" id=\"suEmail\" placeholder=\"you@outlook.com\">\n          <button class=\"btn btn-ghost btn-sm\" id=\"suGenEmail\" style=\"flex:0 0 auto\" title=\"Get a fresh address\">New</button>\n        </div>\n      </div>\n      <div class=\"field\">\n        <label class=\"lbl\" for=\"suMailProvider\">Mail service</label>\n        <select id=\"suMailProvider\"></select>\n        <div class=\"hint\">Automatic inbox used for the Instagram signup code.</div>\n      </div>\n      <div class=\"field\" id=\"mobileField\">\n        <label class=\"lbl\" for=\"suMobile\">Mobile number (optional)</label>\n        <input type=\"text\" id=\"suMobile\" inputmode=\"numeric\" placeholder=\"22898671602\" autocomplete=\"off\">\n        <div class=\"hint\">Country code included, without <b>+</b>. Example: <b>22898671602</b>.</div>\n      </div>\n      <label class=\"checkline\">\n        <input type=\"checkbox\" id=\"suUseMobile\">\n        <span>Sign up with the mobile number and ask me for the SMS code</span>\n      </label>\n      <label class=\"checkline\">\n        <input type=\"checkbox\" id=\"suDesktop\" checked>\n        <span>Desktop mode \u2014 signup only; returns to mobile after 2FA</span>\n      </label>\n      <div class=\"field\">\n        <label class=\"lbl\" for=\"suName\">Full name</label>\n        <input type=\"text\" id=\"suName\" placeholder=\"Alex Morgan\" value=\"Alex Morgan\">\n      </div>\n      <div class=\"row\">\n        <div class=\"field\">\n          <label class=\"lbl\" for=\"suUser\">Username (optional)</label>\n          <input type=\"text\" id=\"suUser\" placeholder=\"auto\">\n        </div>\n        <div class=\"field\">\n          <label class=\"lbl\" for=\"suPass\">Password (optional)</label>\n          <input type=\"text\" id=\"suPass\" placeholder=\"auto\">\n        </div>\n      </div>\n      <div class=\"row\">\n        <div class=\"field\">\n          <label class=\"lbl\" for=\"suRetries\">Retries on a verification wall</label>\n          <input type=\"number\" id=\"suRetries\" min=\"1\" max=\"20\" step=\"1\" value=\"5\">\n        </div>\n        <div class=\"field\">\n          <label class=\"lbl\" for=\"suCooldown\">Cooldown between signups (min)</label>\n          <input type=\"number\" id=\"suCooldown\" min=\"0\" max=\"240\" step=\"1\" value=\"0\">\n        </div>\n      </div>\n      <div class=\"field\">\n        <label class=\"lbl\" for=\"suWallMode\">When Instagram asks for verification</label>\n        <select id=\"suWallMode\">\n          <option value=\"retry\">Clear the session, use a new mail and retry</option>\n          <option value=\"pause\">Pause and let me solve it in the page</option>\n        </select>\n      </div>\n      <label class=\"checkline\">\n        <input type=\"checkbox\" id=\"suAuto\">\n        <span>Use the selected mail service and fetch the signup code automatically</span>\n      </label>\n      <button class=\"btn btn-outline\" id=\"createBtn\" style=\"margin-top:10px\">Create account now</button>\n      <div class=\"hint\" id=\"suHint\">Runs the real Instagram signup. With an automatic mail service the email code is fetched and filled for you; with <b>custom</b> the floating menu asks you for it.</div>\n    </div>\n\n    <div class=\"card\">\n      <div class=\"card-head\">\n        <h2>Render backend preset</h2>\n        <span class=\"spacer\"></span>\n        <span class=\"badge grey\" id=\"backendBadge\">idle</span>\n      </div>\n      <div class=\"field\">\n        <label class=\"lbl\" for=\"backendUrl\">Backend URL</label>\n        <input type=\"text\" id=\"backendUrl\" spellcheck=\"false\" placeholder=\"https://your-service.onrender.com\">\n        <div class=\"hint\">A \u201cService Suspended\u201d page means the Render service is offline. Restore or redeploy it, or enter its new URL.</div>\n      </div>\n      <div class=\"field\">\n        <label class=\"lbl\" for=\"backendKey\">X-Key (built in \u2014 leave blank to use it)</label>\n        <input type=\"password\" id=\"backendKey\" spellcheck=\"false\" placeholder=\"built-in\">\n      </div>\n      <div class=\"field\">\n        <label class=\"lbl\" for=\"backendTwofa\">2FA key sent to <code>/key</code></label>\n        <input type=\"text\" id=\"backendTwofa\" spellcheck=\"false\" placeholder=\"rnd_\u2026\">\n      </div>\n      <div class=\"field\">\n        <label class=\"lbl\" for=\"backendBot\">Instagram task bot</label>\n        <select id=\"backendBot\">\n          <option value=\"EasyIncomeX0Bot\">@EasyIncomeX0Bot \u2014 2FA only, no cookie</option>\n          <option value=\"Taskl1_bot\">@Taskl1_bot \u2014 cookie only, no 2FA</option>\n          <option value=\"taskazk_bot\">@taskazk_bot \u2014 cookie only, no 2FA</option>\n          <option value=\"PayGoeasy_bot\">@PayGoeasy_bot \u2014 email + 2FA</option>\n        </select>\n        <div class=\"hint\">Tasks without an email/number use the default phone signup and the number panel. If Instagram shows a captcha, solve it in the page; the flow waits and resumes.</div>\n      </div>\n      <div class=\"field\">\n        <label class=\"lbl\" for=\"backendTask\">Task mode</label>\n        <select id=\"backendTask\">\n          <option value=\"auto\">Auto \u2014 follow the selected bot</option>\n          <option value=\"twofa\">2FA only \u2014 no cookie</option>\n          <option value=\"cookies\">Cookie only \u2014 no 2FA</option>\n          <option value=\"twofa+cookies\">2FA + full cookie</option>\n        </select>\n        <div class=\"hint\">Auto: EasyIncomeX0Bot = 2FA only; Taskl1_bot = cookie only; PayGoeasy_bot = email + 2FA.</div>\n      </div>\n      <button class=\"btn btn-primary\" id=\"backendRun\">Run create-task preset</button>\n      <div class=\"btn-row\">\n        <button class=\"btn btn-ghost btn-sm\" id=\"backendTest\">Test connection</button>\n        <button class=\"btn btn-ghost btn-sm\" id=\"backendStop\">Stop backend session</button>\n      </div>\n      <div class=\"btn-row\">\n        <button class=\"btn btn-ghost btn-sm\" id=\"backendBalance\">\ud83d\udcb0 Balance</button>\n        <button class=\"btn btn-ghost btn-sm\" id=\"backendCancel\">\u274c Cancel</button>\n        <button class=\"btn btn-ghost btn-sm\" id=\"backendForce\">Force stop all</button>\n      </div>\n      <label class=\"hint\" style=\"display:flex;gap:7px;align-items:center;cursor:pointer;margin-top:8px\">\n        <input type=\"checkbox\" id=\"backendLoop\" checked> Loop: start another account after each one\n      </label>\n      <div class=\"hint\" id=\"backendProbe\">bot: \u2014</div>\n      <div class=\"hint\" id=\"backendStatus\">One click gets the bot account info, starts the Instagram signup, and pulls codes from the bot.</div>\n      <pre id=\"backendResult\" style=\"display:none;margin-top:9px;padding:9px;border:1px solid var(--line);border-radius:9px;background:#0e0e10;color:var(--muted);font:10.5px/1.5 ui-monospace,SFMono-Regular,Menlo,monospace;white-space:pre-wrap;word-break:break-word;max-height:220px;overflow:auto\"></pre>\n    </div>\n  </section>\n\n  <!-- ============ Facebook ============ -->\n  <section data-pane=\"facebook\">\n    <div class=\"card farm-card\">\n      <div class=\"card-head farm-head\">\n        <div>\n          <h2>OTP loop</h2>\n          <div class=\"farm-sub\">Three signup windows share one number batch</div>\n        </div>\n        <span class=\"badge grey\" id=\"fbFarmBadge\">idle</span>\n      </div>\n      <div class=\"farm-board\">\n        <div class=\"farm-batch-line\">\n          <span id=\"fbFarmBatch\">No active batch</span>\n          <span class=\"farm-clock\" id=\"fbFarmClock\">--:--</span>\n        </div>\n        <div class=\"farm-progress\" aria-hidden=\"true\"><i id=\"fbFarmProgress\"></i></div>\n        <div class=\"farm-windows\" id=\"fbFarmWindows\"></div>\n      </div>\n      <div class=\"farm-controls\">\n        <button class=\"btn btn-primary\" id=\"fbFarmStart\">Start OTP loop</button>\n        <button class=\"btn btn-ghost\" id=\"fbFarmStop\">Stop</button>\n      </div>\n      <div class=\"field farm-country\">\n        <label class=\"lbl\" for=\"fbFarmCountry\">Country</label>\n        <select id=\"fbFarmCountry\">\n          <option value=\"random\">Random from the bot</option>\n          <option value=\"United\">United Kingdom</option>\n          <option value=\"Germany\">Germany</option>\n          <option value=\"Italy\">Italy</option>\n          <option value=\"Bangladesh\">Bangladesh</option>\n          <option value=\"Guinea\">Guinea</option>\n        </select>\n      </div>\n      <div class=\"hint\" id=\"fbFarmStatus\" role=\"status\" aria-live=\"polite\">Fills three windows, requests one three-number batch, and restarts with fresh numbers after the first OTP or 90 seconds.</div>\n      <pre id=\"fbFarmLog\" class=\"farm-log\" style=\"display:none\"></pre>\n    </div>\n    <div class=\"card\">\n      <div class=\"card-head\">\n        <h2>Facebook task</h2>\n        <span class=\"spacer\"></span>\n        <span class=\"badge grey\" id=\"fbBadge\">idle</span>\n      </div>\n      <div class=\"field\">\n        <label class=\"lbl\" for=\"fbTask\">Task type</label>\n        <select id=\"fbTask\">\n          <option value=\"cookies\">Cookies \u2014 4.50 \u09f3</option>\n          <option value=\"twofa\">2FA and cookies \u2014 5.50 \u09f3</option>\n        </select>\n      </div>\n      <div class=\"field\">\n        <label class=\"lbl\">Details bot</label>\n        <input type=\"text\" value=\"@EasyIncomeX0Bot\" readonly>\n      </div>\n      <div class=\"field\">\n        <label class=\"lbl\" for=\"fbContactMode\">Signup contact</label>\n        <select id=\"fbContactMode\">\n          <option value=\"number\">Mobile number (default)</option>\n          <option value=\"mail\">Email / mail service</option>\n        </select>\n      </div>\n      <div id=\"fbNumberFields\">\n        <div class=\"field\">\n          <label class=\"lbl\" for=\"fbNumberBot\">Number bot</label>\n          <select id=\"fbNumberBot\">\n            <option value=\"EARNOTPPANELBOT\">@EARNOTPPANELBOT</option>\n          </select>\n          <div class=\"hint\">This bot supplies the number and SMS code.</div>\n        </div>\n        <div class=\"field\">\n          <label class=\"lbl\" for=\"fbNumberCountry\">Number country</label>\n          <select id=\"fbNumberCountry\">\n            <option value=\"United V1\">United Kingdom +44</option>\n            <option value=\"United V3\">United Kingdom +44 (V3)</option>\n            <option value=\"United V4\">United Kingdom +44 (V4)</option>\n            <option value=\"United V6\">United Kingdom +44 (V6)</option>\n            <option value=\"Italy V1\">Italy +39</option>\n            <option value=\"Germany V1\">Germany +49</option>\n            <option value=\"Bangladesh\">Bangladesh +880</option>\n            <option value=\"Guinea\">Guinea +224</option>\n          </select>\n        </div>\n      </div>\n      <div id=\"fbMailFields\" style=\"display:none\">\n        <div class=\"field\">\n          <label class=\"lbl\" for=\"fbMailProvider\">Mail service</label>\n          <select id=\"fbMailProvider\"></select>\n          <div class=\"hint\">Used only when Signup contact is Email.</div>\n        </div>\n      </div>\n      <button class=\"btn btn-primary\" id=\"fbRun\">Start Facebook task</button>\n      <div class=\"btn-row\">\n        <button class=\"btn btn-ghost btn-sm\" id=\"fbTest\">Test backend</button>\n        <button class=\"btn btn-ghost btn-sm\" id=\"fbCancel\">\u274c Cancel</button>\n        <button class=\"btn btn-ghost btn-sm\" id=\"fbForce\">Force reset</button>\n      </div>\n      <div class=\"hint\" id=\"fbStatus\">Details come from @EasyIncomeX0Bot. The selected contact source supplies the number or email; the extension creates the account, sends the UID and cookie, then presses Ok, done.</div>\n      <pre id=\"fbResult\" style=\"display:none;margin-top:9px;padding:9px;border:1px solid var(--line);border-radius:9px;background:#0e0e10;color:var(--muted);font:10.5px/1.5 ui-monospace,SFMono-Regular,Menlo,monospace;white-space:pre-wrap;word-break:break-word;max-height:220px;overflow:auto\"></pre>\n    </div>\n    <div class=\"card\">\n      <div class=\"card-head\">\n        <h2>Facebook contact source</h2>\n      </div>\n      <div class=\"hint\">Details always come from <b>@EasyIncomeX0Bot</b>. The contact source can be a mobile number from the number bot or an email from the selected mail service. Mobile number is the default.</div>\n    </div>\n  </section>\n\n  <!-- ============ 2FA ============ -->\n  <section data-pane=\"twofa\">\n    <div class=\"card\">\n      <div class=\"card-head\">\n        <h2>Auto 2FA</h2>\n        <span class=\"spacer\"></span>\n        <span class=\"badge\" id=\"twofaBadge\">auto</span>\n      </div>\n      <div class=\"field\">\n        <label class=\"lbl\" for=\"twofaMode\">Code source</label>\n        <select id=\"twofaMode\">\n          <option value=\"auto\">Auto \u2014 authenticator, then mail inbox</option>\n          <option value=\"totp\">Authenticator app (TOTP secret)</option>\n          <option value=\"email\">Mail inbox code</option>\n          <option value=\"manual\">Manual \u2014 type every code</option>\n        </select>\n      </div>\n      <div class=\"field\">\n        <label class=\"lbl\" for=\"twofaSecret\">Authenticator secret (base32 or otpauth://)</label>\n        <input type=\"text\" id=\"twofaSecret\" placeholder=\"JBSWY3DPEHPK3PXP\" spellcheck=\"false\">\n      </div>\n      <div class=\"field\">\n        <label class=\"lbl\" for=\"twofaDigits\">Code digits</label>\n        <select id=\"twofaDigits\">\n          <option value=\"6\">6 digits \u2014 standard</option>\n          <option value=\"8\">8 digits</option>\n        </select>\n      </div>\n      <div class=\"totp empty\" id=\"twofaCode\">no secret saved</div>\n      <div class=\"btn-row\">\n        <button class=\"btn btn-ghost btn-sm\" id=\"twofaTest\">Generate now</button>\n        <button class=\"btn btn-ghost btn-sm\" id=\"twofaCopyKey\">Copy key</button>\n        <button class=\"btn btn-ghost btn-sm\" id=\"twofaSave\">Save 2FA</button>\n      </div>\n      <button class=\"btn btn-ghost\" id=\"twofaOpen\">Open Accounts Center 2FA</button>\n      <button class=\"btn btn-primary\" id=\"twofaSetup\">Auto setup 2FA (off \u2192 on)</button>\n      <button class=\"btn btn-outline\" id=\"acctJson\">Download {username}.json</button>\n      <div class=\"hint\">The 2FA setup in the floating menu turns 2FA off first (if it is on), then adds a fresh authenticator key and downloads <code>{username}.json</code>.</div>\n    </div>\n  </section>\n\n  <!-- ============ MAIL ============ -->\n  <section data-pane=\"mail\">\n    <div class=\"card\">\n      <div class=\"card-head\">\n        <h2>Mail service</h2>\n        <span class=\"spacer\"></span>\n        <span class=\"badge green\" id=\"mailBadge\">auto code</span>\n      </div>\n      <div class=\"field\">\n        <label class=\"lbl\" for=\"mailProvider\">Verification inbox</label>\n        <select id=\"mailProvider\"></select>\n      </div>\n      <div class=\"addr empty\" id=\"mailAddr\">no address yet</div>\n      <div class=\"btn-row\">\n        <button class=\"btn btn-ghost btn-sm\" id=\"mailNewBtn\">New address</button>\n        <button class=\"btn btn-ghost btn-sm\" id=\"mailFetchBtn\">Fetch code</button>\n        <button class=\"btn btn-ghost btn-sm\" id=\"mailOpenBtn\">Inbox</button>\n      </div>\n      <div class=\"hint\" id=\"mailStatus\">Codes are fetched and filled automatically.</div>\n    </div>\n  </section>\n\n  <!-- ============ LOG ============ -->\n  <section data-pane=\"log\">\n    <div class=\"card\">\n      <div class=\"card-head\">\n        <h2>Live log</h2>\n        <span class=\"spacer\"></span>\n        <span class=\"badge\" id=\"logCount\">0</span>\n      </div>\n      <div class=\"log\" id=\"log\"></div>\n    </div>\n  </section>\n</main>\n\n\n</body>\n</html>\n";

  const gmFetch = (url, opts = {}) =>
    new Promise((resolve, reject) => {
      if (typeof GM_xmlhttpRequest !== "function") {
        fetch(url, opts).then(resolve, reject);
        return;
      }
      let request = null;
      const headers = {};
      for (const [key, value] of Object.entries(opts.headers || {})) headers[key] = String(value);
      const onAbort = () => { try { request && request.abort(); } catch (e) {} };
      if (opts.signal) {
        if (opts.signal.aborted) {
          reject(Object.assign(new Error("Aborted"), { name: "AbortError" }));
          return;
        }
        opts.signal.addEventListener("abort", onAbort, { once: true });
      }
      request = GM_xmlhttpRequest({
        method: String(opts.method || "GET").toUpperCase(),
        url,
        headers,
        data: opts.body,
        timeout: opts.timeout || 120000,
        responseType: "text",
        anonymous: opts.credentials === "omit",
        onload: (res) => {
          if (opts.signal) opts.signal.removeEventListener("abort", onAbort);
          const text = res.responseText || "";
          resolve({
            ok: res.status >= 200 && res.status < 300,
            status: res.status,
            statusText: res.statusText || "",
            text: async () => text,
            json: async () => JSON.parse(text),
          });
        },
        onerror: () => {
          if (opts.signal) opts.signal.removeEventListener("abort", onAbort);
          reject(new Error("Network error for " + url));
        },
        ontimeout: () => {
          if (opts.signal) opts.signal.removeEventListener("abort", onAbort);
          reject(new Error("Timeout for " + url));
        },
        onabort: () => {
          if (opts.signal) opts.signal.removeEventListener("abort", onAbort);
          reject(Object.assign(new Error("Aborted"), { name: "AbortError" }));
        },
      });
    });

  /* ------------------------------------------------------------------ *
   *  shared storage
   * ------------------------------------------------------------------ */

  const PREFIX = "igb:";
  const storageListeners = [];

  const hasGmStore = () =>
    typeof GM_getValue === "function" && typeof GM_setValue === "function";

  const readStore = () => {
    const out = {};
    try {
      if (hasGmStore() && typeof GM_listValues === "function") {
        for (const key of GM_listValues() || []) {
          if (!key || !key.startsWith(PREFIX)) continue;
          try { out[key.slice(PREFIX.length)] = GM_getValue(key); } catch (e) {}
        }
        return out;
      }
      for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (!key || !key.startsWith(PREFIX)) continue;
        try { out[key.slice(PREFIX.length)] = JSON.parse(localStorage.getItem(key)); } catch (e) {}
      }
    } catch (e) {}
    return out;
  };

  const writeStore = (key, value) => {
    try {
      if (hasGmStore()) {
        if (value === undefined) {
          if (typeof GM_deleteValue === "function") GM_deleteValue(PREFIX + key);
        } else {
          GM_setValue(PREFIX + key, value);
        }
        return;
      }
      if (value === undefined) localStorage.removeItem(PREFIX + key);
      else localStorage.setItem(PREFIX + key, JSON.stringify(value));
    } catch (e) {}
  };

  const storageGet = (keys) => {
    const all = readStore();
    if (keys == null) return all;
    if (typeof keys === "string") {
      const out = {};
      if (all[keys] !== undefined) out[keys] = all[keys];
      return out;
    }
    if (Array.isArray(keys)) {
      const out = {};
      for (const key of keys) if (all[key] !== undefined) out[key] = all[key];
      return out;
    }
    const out = { ...keys };
    for (const key of Object.keys(keys)) if (all[key] !== undefined) out[key] = all[key];
    return out;
  };

  const storageSet = (values) => {
    const changes = {};
    for (const [key, value] of Object.entries(values || {})) {
      const oldValue = readStore()[key];
      writeStore(key, value);
      changes[key] = { oldValue, newValue: value };
    }
    if (Object.keys(changes).length) {
      for (const fn of storageListeners.slice()) {
        try { fn(changes, "local"); } catch (e) {}
      }
    }
    return Promise.resolve();
  };

  const storageRemove = (keys) => {
    const list = Array.isArray(keys) ? keys : [keys];
    const changes = {};
    for (const key of list) {
      const oldValue = readStore()[key];
      if (oldValue === undefined) continue;
      writeStore(key, undefined);
      changes[key] = { oldValue };
    }
    if (Object.keys(changes).length) {
      for (const fn of storageListeners.slice()) {
        try { fn(changes, "local"); } catch (e) {}
      }
    }
    return Promise.resolve();
  };

  const local = {
    get(keys, callback) {
      const promise = Promise.resolve(storageGet(keys));
      if (typeof callback === "function") { promise.then(callback); return undefined; }
      return promise;
    },
    set(values, callback) {
      const promise = storageSet(values);
      if (typeof callback === "function") { promise.then(() => callback()); return undefined; }
      return promise;
    },
    remove(keys, callback) {
      const promise = storageRemove(keys);
      if (typeof callback === "function") { promise.then(() => callback()); return undefined; }
      return promise;
    },
    clear(callback) {
      const keys = Object.keys(readStore());
      const promise = storageRemove(keys);
      if (typeof callback === "function") { promise.then(() => callback()); return undefined; }
      return promise;
    },
  };

  const storage = {
    local,
    onChanged: { addListener: (fn) => storageListeners.push(fn) },
  };

  /* ------------------------------------------------------------------ *
   *  cookies
   * ------------------------------------------------------------------ */

  const documentCookies = () => {
    const out = [];
    for (const part of String(document.cookie || "").split(";")) {
      const index = part.indexOf("=");
      if (index < 0) continue;
      out.push({
        name: part.slice(0, index).trim(),
        value: part.slice(index + 1).trim(),
        domain: location.hostname,
        path: "/",
        secure: location.protocol === "https:",
        httpOnly: false,
        sameSite: "Lax",
      });
    }
    return out;
  };

  const gmCookieList = (details = {}) =>
    new Promise((resolve) => {
      const GM = typeof GM_cookie !== "undefined" ? GM_cookie : null;
      if (GM && typeof GM.list === "function") {
        try {
          const returned = GM.list(details, (cookies, error) => resolve(error ? [] : (cookies || [])));
          if (returned && typeof returned.then === "function") returned.then((cookies) => resolve(cookies || []), () => resolve([]));
          return;
        } catch (e) {}
      }
      let cookies = documentCookies();
      const domain = String(details.domain || "").replace(/^\./, "");
      if (domain) cookies = cookies.filter((cookie) => location.hostname === domain || location.hostname.endsWith("." + domain));
      resolve(cookies);
    });

  const cookies = {
    getAll(details = {}, callback) {
      const promise = gmCookieList(details);
      if (typeof callback === "function") { promise.then(callback); return undefined; }
      return promise;
    },
    get(details = {}, callback) {
      const promise = gmCookieList(details).then((list) => list.find((cookie) => cookie.name === details.name) || null);
      if (typeof callback === "function") { promise.then(callback); return undefined; }
      return promise;
    },
    remove(details = {}, callback) {
      const promise = new Promise((resolve) => {
        const GM = typeof GM_cookie !== "undefined" ? GM_cookie : null;
        if (GM && typeof GM.delete === "function") {
          try {
            GM.delete({ url: details.url, name: details.name }, () => resolve());
            return;
          } catch (e) {}
        }
        try { document.cookie = details.name + "=; Max-Age=0; path=/"; } catch (e) {}
        resolve();
      });
      if (typeof callback === "function") { promise.then(() => callback()); return undefined; }
      return promise;
    },
    set(details = {}, callback) {
      const promise = new Promise((resolve) => {
        const GM = typeof GM_cookie !== "undefined" ? GM_cookie : null;
        if (GM && typeof GM.set === "function") {
          try { GM.set(details, () => resolve()); return; } catch (e) {}
        }
        try {
          document.cookie = details.name + "=" + encodeURIComponent(details.value || "") +
            "; path=" + (details.path || "/") + (details.secure ? "; Secure" : "");
        } catch (e) {}
        resolve();
      });
      if (typeof callback === "function") { promise.then(() => callback()); return undefined; }
      return promise;
    },
  };

  /* ------------------------------------------------------------------ *
   *  tabs / windows / downloads
   * ------------------------------------------------------------------ */

  let nextTabId = 10;
  const currentTab = () => ({
    id: 1,
    url: location.href,
    title: document.title,
    active: true,
    windowId: 1,
    status: "complete",
  });

  const reply = (value, callback) => {
    if (typeof callback === "function") {
      setTimeout(() => callback(value), 0);
      return undefined;
    }
    return Promise.resolve(value);
  };

  const matchPattern = (pattern, url) => {
    const text = String(pattern || "");
    if (!text || text === "<all_urls>") return true;
    const escaped = text.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*");
    try { return new RegExp("^" + escaped + "$").test(url); } catch (e) { return false; }
  };

  const tabs = {
    query(info = {}, callback) {
      let list = [currentTab()];
      if (info.active) list = list.filter((tab) => tab.active);
      if (info.url) {
        const patterns = Array.isArray(info.url) ? info.url : [info.url];
        list = list.filter((tab) => patterns.some((pattern) => matchPattern(pattern, tab.url)));
      }
      return reply(list, callback);
    },
    get(id, callback) {
      if (id === 1) return reply(currentTab(), callback);
      return reply(currentTab(), callback);
    },
    create(info = {}, callback) {
      const url = info.url || "about:blank";
      const tab = { id: nextTabId++, url, active: !!info.active, windowId: 1, status: "complete" };
      try {
        if (/^https:\/\/(www\.)?instagram\.com\//.test(url) || /^https:\/\/accountscenter\.instagram\.com\//.test(url)) location.href = url;
        else window.open(url, "_blank");
      } catch (e) {}
      return reply(tab, callback);
    },
    update(id, info = {}, callback) {
      try {
        if (info.url) {
          if (/^https:\/\/(www\.)?instagram\.com\//.test(info.url) || /^https:\/\/accountscenter\.instagram\.com\//.test(info.url)) location.href = info.url;
          else window.open(info.url, "_blank");
        }
      } catch (e) {}
      return reply(currentTab(), callback);
    },
    reload(id, callback) {
      try { location.reload(); } catch (e) {}
      return reply(undefined, callback);
    },
    remove(id, callback) {
      try { window.close(); } catch (e) {}
      return reply(undefined, callback);
    },
    sendMessage(id, message, callback) {
      return dispatch(contentListeners.concat(popupListeners), message, { tab: currentTab(), id: "browser-script" }, callback);
    },
    onRemoved: { addListener: () => {} },
    onUpdated: { addListener: () => {} },
    onActivated: { addListener: () => {} },
  };

  const windows = {
    create(info = {}, callback) {
      const width = info.width || 480;
      const height = info.height || 900;
      try { window.open(info.url || "about:blank", "_blank", "width=" + width + ",height=" + height); } catch (e) {}
      return reply({ id: 1, width, height, tabs: [currentTab()] }, callback);
    },
    update(id, info = {}, callback) {
      try { window.resizeTo(info.width || window.outerWidth, info.height || window.outerHeight); } catch (e) {}
      return reply({ id: 1, width: info.width || window.outerWidth, height: info.height || window.outerHeight }, callback);
    },
    remove(id, callback) {
      try { window.close(); } catch (e) {}
      return reply(undefined, callback);
    },
    getCurrent(callback) { return reply({ id: 1 }, callback); },
  };

  const downloads = {
    download(options = {}, callback) {
      try {
        const anchor = document.createElement("a");
        anchor.href = options.url;
        anchor.download = options.filename || "account.json";
        anchor.style.display = "none";
        document.body.appendChild(anchor);
        anchor.click();
        anchor.remove();
      } catch (e) {}
      return reply(1, callback);
    },
  };

  /* ------------------------------------------------------------------ *
   *  browsing data
   * ------------------------------------------------------------------ */

  const clearSiteData = async (details = {}, options = {}) => {
    if (options.cookies) {
      const list = await gmCookieList({ domain: location.hostname });
      for (const cookie of list) {
        await cookies.remove({
          url: location.protocol + "//" + location.hostname + (cookie.path || "/"),
          name: cookie.name,
        });
      }
    }
    if (options.localStorage) {
      try {
        for (let i = localStorage.length - 1; i >= 0; i--) {
          const key = localStorage.key(i);
          if (key && !key.startsWith(PREFIX)) localStorage.removeItem(key);
        }
      } catch (e) {}
    }
    if (options.sessionStorage) { try { sessionStorage.clear(); } catch (e) {} }
    if (options.indexedDB) {
      try {
        const databases = await indexedDB.databases();
        for (const database of databases || []) {
          if (database && database.name) indexedDB.deleteDatabase(database.name);
        }
      } catch (e) {}
    }
    if (options.cacheStorage) {
      try {
        const keys = await caches.keys();
        await Promise.all(keys.map((key) => caches.delete(key)));
      } catch (e) {}
    }
  };

  const browsingData = {
    remove(details, options, callback) {
      const promise = clearSiteData(details, options);
      if (typeof callback === "function") { promise.then(() => callback()); return undefined; }
      return promise;
    },
  };

  /* ------------------------------------------------------------------ *
   *  scripting / DNR
   * ------------------------------------------------------------------ */

  const executeScript = async (options = {}) => {
    if (options.files) return [];
    if (typeof options.func !== "function") return [];
    const ua = options.args && options.args[0];
    if (typeof ua === "string" && /Mozilla|iPhone/.test(ua)) {
      const win = (typeof unsafeWindow !== "undefined" && unsafeWindow) || window;
      try { Object.defineProperty(win.Navigator.prototype, "userAgent", { get: () => ua, configurable: true }); } catch (e) {}
      try {
        Object.defineProperty(win.Navigator.prototype, "platform", {
          get: () => (/iPhone/.test(ua) ? "iPhone" : ""), configurable: true,
        });
      } catch (e) {}
      return [{ result: null }];
    }
    try { return [{ result: options.func(...(options.args || [])) }]; } catch (e) { return []; }
  };

  const scripting = { executeScript };
  const declarativeNetRequest = { updateSessionRules: async () => ({}) };

  /* ------------------------------------------------------------------ *
   *  runtime message bridge
   * ------------------------------------------------------------------ */

  const backgroundListeners = [];
  const contentListeners = [];
  const popupListeners = [];
  let currentRuntimeListener = null;

  const dispatch = (listeners, message, sender, callback, exclude = null) => {
    return new Promise((resolve) => {
      let settled = false;
      let pending = 0;
      const finish = (value) => {
        if (settled) return;
        settled = true;
        if (typeof callback === "function") {
          try { callback(value); } catch (e) {}
        }
        resolve(value);
      };
      const timer = setTimeout(() => finish(undefined), 180000);
      const done = (value) => { clearTimeout(timer); finish(value); };
      for (const listener of listeners.slice()) {
        if (listener === exclude) continue;
        let responded = false;
        const sendResponse = (value) => { responded = true; done(value); };
        let returned = undefined;
        const previous = currentRuntimeListener;
        currentRuntimeListener = listener;
        try { returned = listener(message, sender, sendResponse); }
        catch (e) { currentRuntimeListener = previous; continue; }
        currentRuntimeListener = previous;
        if (returned === true) {
          pending++;
        } else if (returned && typeof returned.then === "function") {
          pending++;
          returned.then(sendResponse).catch(() => {});
        } else if (!responded) {
          // Synchronous listeners that return false simply decline this message.
        }
      }
      if (!pending) setTimeout(() => done(undefined), 0);
    });
  };

  const makeRuntime = (role) => {
    const own = role === "background" ? backgroundListeners : role === "popup" ? popupListeners : contentListeners;
    const target = role === "background" ? contentListeners.concat(popupListeners) : backgroundListeners;
    return {
      lastError: null,
      onMessage: {
        addListener: (fn) => own.push(fn),
        removeListener: (fn) => {
          const index = own.indexOf(fn);
          if (index >= 0) own.splice(index, 1);
        },
      },
      onInstalled: { addListener: () => {} },
      onStartup: { addListener: () => {} },
      onConnect: { addListener: () => {} },
      connect: () => ({ onMessage: { addListener: () => {} }, postMessage: () => {}, disconnect: () => {} }),
      sendMessage: (message, callback) =>
        dispatch(target, message, { id: "browser-script", tab: currentTab() }, callback, currentRuntimeListener),
      getURL: (path) => path,
      getManifest: () => ({ version: "1.53.5" }),
    };
  };

  const makeChrome = (role) => ({
    storage,
    runtime: makeRuntime(role),
    tabs,
    windows,
    cookies,
    downloads,
    browsingData,
    scripting,
    declarativeNetRequest,
    action: {
      onClicked: { addListener: () => {} },
      openPopup: async () => { throw new Error("openPopup is unavailable in the browser script"); },
    },
    commands: { onCommand: { addListener: () => {} } },
    alarms: { create: () => {}, clear: async () => true, onAlarm: { addListener: () => {} } },
    permissions: { request: async () => false, contains: async () => false },
  });

  const contentChrome = makeChrome("content");
  globalThis.__igbChromeBackground = makeChrome("background");
  globalThis.__igbChromeContent = contentChrome;
  globalThis.__igbChromePopup = makeChrome("popup");
  globalThis.__igbChrome = contentChrome;
  globalThis.__igbFetch = gmFetch;
  globalThis.importScripts = () => {};
  try { globalThis.chrome = contentChrome; } catch (e) {}


/**
 * Shared content-script utilities.
 *
 * Loaded before content.js and facebook.js so both flows use the same DOM,
 * timing, input and log primitives instead of keeping near-identical copies.
 */
(() => {
  const U = {};

  U.sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  U.$ = (selector, root = document) => root.querySelector(selector);
  U.$$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

  U.visible = (element) => {
    if (!element) return false;
    const rect = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    return rect.width > 0 && rect.height > 0 && style.visibility !== "hidden" && style.display !== "none";
  };

  U.textOf = (element) =>
    String((element && element.innerText) || (element && element.textContent) || "")
      .replace(/\s+/g, " ")
      .trim();

  U.norm = (value) => U.textOf(value).toLowerCase();

  U.waitFor = async (probe, timeout = 20000, interval = 300) => {
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
      const value = probe();
      if (value) return value;
      await U.sleep(interval);
    }
    return null;
  };

  U.setInput = async (element, value) => {
    if (!element) return false;
    element.focus();
    const proto = element instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, "value");
    if (setter && setter.set) setter.set.call(element, value);
    else element.value = value;
    element.dispatchEvent(new Event("input", { bubbles: true }));
    element.dispatchEvent(new Event("change", { bubbles: true }));
    element.blur();
    await U.sleep(120);
    return true;
  };

  U.setSelect = async (element, value) => {
    if (!element) return false;
    element.value = value;
    element.dispatchEvent(new Event("input", { bubbles: true }));
    element.dispatchEvent(new Event("change", { bubbles: true }));
    await U.sleep(120);
    return true;
  };

  U.clickElement = async (element) => {
    if (!element) return false;
    element.scrollIntoView({ block: "center" });
    const rect = element.getBoundingClientRect();
    const base = {
      bubbles: true,
      cancelable: true,
      view: window,
      clientX: rect.left + rect.width / 2,
      clientY: rect.top + rect.height / 2,
    };
    for (const type of ["pointerdown", "mousedown", "pointerup", "mouseup"]) {
      element.dispatchEvent(new MouseEvent(type, base));
    }
    element.click();
    await U.sleep(250);
    return true;
  };

  U.buttonByText = (pattern, root = document) =>
    U.$$("button, [role='button'], input[type='submit'], input[type='button'], a", root)
      .filter(U.visible)
      .find((element) => pattern.test(U.textOf(element) || element.value || "")) || null;

  U.createLogStore = (limit = 300) => {
    const lines = [];
    return {
      lines,
      push(line) {
        lines.push(line);
        if (lines.length > limit) lines.shift();
      },
      clear() {
        lines.length = 0;
      },
      text() {
        return lines.join("\n");
      },
    };
  };

  U.copyText = async (text) => {
    try {
      await navigator.clipboard.writeText(String(text || ""));
      return true;
    } catch (e) {
      try {
        const area = document.createElement("textarea");
        area.value = String(text || "");
        area.style.cssText = "position:fixed;left:-9999px;top:0";
        document.body.appendChild(area);
        area.select();
        const ok = document.execCommand("copy");
        area.remove();
        return ok;
      } catch (err) {
        return false;
      }
    }
  };

  window.IGShared = U;
})();


/* Page mode detection for Instagram signup.
 * Runs before content.js. Exposes window.IGPageMode. */
(() => {
  const URLS = {
    mobileEmail: "https://www.instagram.com/accounts/signup/email/",
    mobilePhone: "https://www.instagram.com/accounts/signup/phone/",
    desktop: "https://www.instagram.com/accounts/signup/email/",
  };

  const detect = () => {
    const width = window.innerWidth || document.documentElement.clientWidth || 0;
    const ua = navigator.userAgent || "";
    const mobileUA = /Android|iPhone|iPad|iPod|Mobile|Opera Mini|IEMobile|Windows Phone/i.test(ua);
    const mobileHost = /^(m|mobile)\./i.test(location.hostname);
    const narrow = width > 0 && width <= 767;
    const mobile = mobileHost || narrow || (mobileUA && width <= 900);
    return {
      mode: mobile ? "mobile" : "desktop",
      mobile,
      desktop: !mobile,
      width,
      height: window.innerHeight || 0,
      mobileUA,
      reason: mobileHost ? "mobile-host" : narrow ? "narrow-window" : mobileUA ? "mobile-ua" : "desktop-window",
    };
  };

  const signupUrl = () => {
    const mode = detect();
    return mode.desktop ? URLS.desktop : URLS.mobileEmail;
  };

  const isSignupUrl = (href = location.href) =>
    /\/accounts\/(signup|emailsignup)(\/|$|\?)/.test(href);

  window.IGPageMode = { detect, signupUrl, isSignupUrl, URLS };
})();


/**
 * Generic extension-side bridge client.
 *
 * The Render backend only creates sessions, stores opaque templates and
 * forwards one text/button action at a time. All flow logic lives here and in
 * templates.js. A legacy fallback keeps older backend deployments working.
 */
(() => {
  const chrome = globalThis.__igbChromeBackground || globalThis.chrome;
  const igFetch = globalThis.__igbFetch || globalThis.fetch;
  const DEFAULT_URL = "https://telegram-userbot-bridge-dhcr.onrender.com";
  const DEFAULT_KEY = "gbdgHI98RD7cDhts6uzlrjcr_aL-aLe60LaYJhUjh9jZL5o0lZj3uY-7gaONq_YE";
  const DEFAULT_TWOFA = "rnd_XKCMd5WEk1pekpjGO1uvohiBOEpB";
  const LEGACY_TWOFA = "rnd_jzIfJRf9nWnzP4sQ1pW1Ax4ErMLv";
  const TEMPLATE_KEY = "bridge_templates";
  const API_KEY = "bridge_api";

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  const log = (message) => {
    chrome.runtime.sendMessage({ action: "log", msg: "[bridge] " + message }).catch(() => {});
  };
  const storageGet = async (keys) => {
    try { return await chrome.storage.local.get(keys); } catch (e) { return {}; }
  };
  const storageSet = async (values) => {
    try { await chrome.storage.local.set(values); } catch (e) {}
  };

  const config = async ({ user, flow, sessionKey, cursorKey }) => {
    const r = await storageGet([
      "ig_backend_url", "ig_backend_key", "ig_backend_twofa", sessionKey, cursorKey, API_KEY,
    ]);
    const storedTwofa = String(r.ig_backend_twofa || "").trim();
    const twofa = !storedTwofa || storedTwofa === LEGACY_TWOFA ? DEFAULT_TWOFA : storedTwofa;
    return {
      url: String(r.ig_backend_url || DEFAULT_URL).replace(/\/+$/, ""),
      key: String(r.ig_backend_key || DEFAULT_KEY),
      twofa, user, flow,
      sessionId: String(r[sessionKey] || ""),
      sessionKey, cursorKey,
      cursor: Number(r[cursorKey]) || 0,
      api: String(r[API_KEY] || ""),
    };
  };

  const rateSeconds = (text) => {
    const s = String(text || "");
    if (!/too\s+many\s+requests|requests?\s+too\s+often|rate\s*limit|flood\s*wait|slow\s+down/i.test(s)) return 0;
    const m = s.match(/wait\s+(\d+)\s*(?:sec|s\b|second)/i);
    return m ? Math.max(1, Number(m[1])) : 8;
  };
  const busy = (text) => /another session is awaiting|awaiting a telegram reply|retry shortly/i.test(String(text || ""));
  const errorText = (data, status) => {
    if (!data) return "HTTP " + status;
    if (typeof data === "string") return data;
    if (typeof data.error === "string") return data.error;
    if (data.detail && typeof data.detail === "string") return data.detail;
    if (data.detail && typeof data.detail.error === "string") return data.detail.error;
    if (data.detail) return JSON.stringify(data.detail);
    return "HTTP " + status;
  };

  const request = async (cfg, path, opts = {}) => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), opts.timeout || 120000);
    try {
      const headers = {
        Accept: "application/json", "X-Key": cfg.key,
        User: cfg.user, "X-Client-Id": cfg.user,
      };
      if (opts.flow) headers.Flow = opts.flow;
      if (opts.sessionId) headers.Session = opts.sessionId;
      if (opts.cursor !== undefined) headers.Cursor = String(opts.cursor);
      if (opts.type) headers.Type = opts.type;
      if (opts.wait) headers.Wait = String(opts.wait);
      if (opts.msg !== undefined) headers.Msg = encodeURIComponent(String(opts.msg));
      if (opts.body !== undefined) headers["Content-Type"] = "application/json";
      const res = await igFetch(cfg.url + path, {
        method: opts.method || "GET",
        headers,
        body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
        cache: "no-store",
        signal: ctrl.signal,
      });
      const text = await res.text();
      let data = null;
      try { data = text ? JSON.parse(text) : null; } catch (e) { data = text; }
      const rate = res.status === 429 ? rateSeconds(text) || 8 : 0;
      if (rate && (opts.rateRetries || 0) < 3) {
        log("rate limit — waiting " + (rate + 1) + "s");
        await sleep((rate + 1) * 1000);
        return await request(cfg, path, { ...opts, rateRetries: (opts.rateRetries || 0) + 1 });
      }
      return { ok: res.ok, status: res.status, data, text };
    } catch (e) {
      if (e && e.name === "AbortError") throw new Error("Bridge request timed out");
      throw e;
    } finally {
      clearTimeout(timer);
    }
  };

  const legacyCreate = async (cfg) => {
    const query = cfg.flow ? "?flow=" + encodeURIComponent(cfg.flow) : "";
    const res = await request(cfg, "/api/v1/sessions" + query, {
      method: "POST", body: { label: cfg.user }, timeout: 45000,
    });
    if (!res.ok) throw new Error(errorText(res.data, res.status));
    const sessionId = res.data && res.data.session_id;
    if (!sessionId) throw new Error("Legacy bridge returned no session id");
    cfg.api = "legacy";
    cfg.sessionId = sessionId;
    await storageSet({ [cfg.sessionKey]: sessionId, [cfg.cursorKey]: 0, [API_KEY]: "legacy" });
    return sessionId;
  };

  const create = async (cfg) => {
    if (cfg.api === "legacy") return legacyCreate(cfg);
    try {
      const res = await request(cfg, "/api/v1/session", {
        method: "POST", flow: cfg.flow, body: {}, timeout: 45000,
      });
      if (res.ok && res.data && res.data.session_id) {
        cfg.api = "new";
        cfg.sessionId = res.data.session_id;
        await storageSet({ [cfg.sessionKey]: cfg.sessionId, [cfg.cursorKey]: 0, [API_KEY]: "new" });
        return cfg.sessionId;
      }
      if (res.status !== 404 && res.status !== 405) {
        throw new Error(errorText(res.data, res.status));
      }
    } catch (e) {
      if (cfg.api === "new") throw e;
    }
    return legacyCreate(cfg);
  };

  const ensureSession = async (cfg) => cfg.sessionId || create(cfg);

  const normalize = (data, cfg) => {
    const messages = Array.isArray(data && data.messages) ? data.messages : [];
    const reply = (data && data.reply) || null;
    return {
      ok: true,
      status: String((data && data.status) || "ok"),
      sessionId: (data && data.session_id) || cfg.sessionId,
      reply,
      text: String((reply && reply.text) || ""),
      messages,
      next_cursor: Number((data && data.next_cursor) || cfg.cursor || 0),
      buttons: (reply && reply.buttons) || (data && data.buttons) || [],
      template: (data && data.template) || null,
      steps: Array.isArray(data && data.steps) ? data.steps : [],
      raw: data,
    };
  };

  const legacyMessages = async (cfg, after = cfg.cursor || 0) => {
    const res = await request(
      cfg,
      `/api/v1/sessions/${cfg.sessionId}/messages?after=${after}&limit=50`,
      { timeout: 30000 }
    );
    if (!res.ok) throw new Error(errorText(res.data, res.status));
    const messages = (res.data && res.data.messages) || [];
    const next = Number((res.data && res.data.next_cursor) || after);
    cfg.cursor = next;
    await storageSet({ [cfg.cursorKey]: next });
    return { messages, next_cursor: next, raw: res.data };
  };

  const legacySend = async (cfg, msg, type, wait) => {
    if (type === "button") {
      const res = await request(cfg, `/api/v1/sessions/${cfg.sessionId}/flows/create-task`, {
        method: "POST",
        body: {
          steps: [{ action: "click", label: msg, wait_seconds: wait || 20, optional: false }],
          timeout_seconds: wait || 20,
          twofa_key: cfg.twofa || "",
          create_button: "Create Task",
        },
        timeout: (wait || 20) * 1000 + 30000,
      });
      if (!res.ok) throw new Error(errorText(res.data, res.status));
      const out = normalize(res.data, cfg);
      cfg.cursor = out.next_cursor;
      await storageSet({ [cfg.cursorKey]: cfg.cursor });
      return out;
    }
    const res = await request(cfg, `/api/v1/sessions/${cfg.sessionId}/messages`, {
      method: "POST", body: { text: msg }, timeout: (wait || 30) * 1000 + 15000,
    });
    if (!res.ok) throw new Error(errorText(res.data, res.status));
    return normalize({ messages: [], status: "sent" }, cfg);
  };

  const send = async (cfg, { msg, type = "text", wait = 30, template, body, retries = 0 }) => {
    await ensureSession(cfg);
    if (template) {
      const all = await templateStore();
      const item = all[template];
      if (item && !Array.isArray(item)) {
        msg = "template/" + template;
        type = item.type === "button" ? "button" : "text";
        if (item.wait_seconds) wait = Number(item.wait_seconds);
      } else if (item && item.msg) {
        msg = String(item.msg);
      }
    }
    if (cfg.api === "legacy") {
      const all = template ? await templateStore() : {};
      const item = template ? all[template] : null;
      return legacySend(cfg, item && item.msg ? item.msg : msg, type, wait);
    }
    const res = await request(cfg, "/api/v1/session", {
      method: "POST", sessionId: cfg.sessionId, msg, type, wait,
      body: body || { msg, type, wait_seconds: wait },
      timeout: (wait || 30) * 1000 + 45000,
    });
    if (!res.ok) {
      if (res.status === 404 && res.data && res.data.code === "session_not_found") {
        cfg.sessionId = "";
        await ensureSession(cfg);
        return send(cfg, { msg, type, wait, body, retries: retries + 1 });
      }
      if ((res.status === 404 || res.status === 405) && cfg.api !== "new") {
        cfg.api = "legacy";
        await storageSet({ [API_KEY]: "legacy" });
        return legacySend(cfg, msg, type, wait);
      }
      if (res.status === 409 && busy(res.text) && retries < 2) {
        await sleep(1500);
        return send(cfg, { msg, type, wait, body, retries: retries + 1 });
      }
      throw new Error(errorText(res.data, res.status));
    }
    if (!res.data || !res.data.session_id) {
      cfg.api = "legacy";
      await storageSet({ [API_KEY]: "legacy" });
      return legacySend(cfg, msg, type, wait);
    }
    const out = normalize(res.data, cfg);
    cfg.cursor = out.next_cursor;
    await storageSet({ [cfg.cursorKey]: cfg.cursor });
    return out;
  };

  const messages = async (cfg, after = cfg.cursor || 0) => {
    await ensureSession(cfg);
    if (cfg.api === "legacy") return legacyMessages(cfg, after);
    const res = await request(cfg, "/api/v1/session", {
      method: "GET", sessionId: cfg.sessionId, cursor: after, timeout: 30000,
    });
    if (!res.ok) {
      if ((res.status === 404 || res.status === 405) && cfg.api !== "new") {
        cfg.api = "legacy";
        await storageSet({ [API_KEY]: "legacy" });
        return legacyMessages(cfg, after);
      }
      throw new Error(errorText(res.data, res.status));
    }
    const data = res.data || {};
    if (!data.session_id || !Array.isArray(data.messages)) {
      cfg.api = "legacy";
      await storageSet({ [API_KEY]: "legacy" });
      return legacyMessages(cfg, after);
    }
    const batch = data.messages;
    const next = Number(data.next_cursor || after);
    cfg.cursor = next;
    await storageSet({ [cfg.cursorKey]: next });
    return { messages: batch, next_cursor: next, raw: data };
  };

  const poll = async (cfg, predicate, timeout = 30000) => {
    const deadline = Date.now() + timeout;
    const seen = [];
    while (Date.now() < deadline) {
      const batch = await messages(cfg);
      if (batch.messages.length) seen.push(...batch.messages);
      const hit = predicate ? predicate(seen, batch.messages) : null;
      if (hit) return { hit, messages: seen };
      await sleep(1000);
    }
    return { hit: null, messages: seen };
  };

  const stop = async (cfg) => {
    if (!cfg.sessionId) return null;
    if (cfg.api !== "legacy") {
      try {
        const res = await request(cfg, "/api/v1/session", {
          method: "POST", sessionId: cfg.sessionId, type: "stop", timeout: 20000,
        });
        if (res.ok && res.data && res.data.session_id) return res.data;
      } catch (e) {}
    }
    const res = await request(cfg, `/api/v1/sessions/${cfg.sessionId}/stop`, {
      method: "POST", timeout: 20000,
    }).catch(() => null);
    return res && res.ok ? res.data : null;
  };

  /** Switch the backend's target bot for the current flow. */
  const setTarget = async (cfg, username) => {
    try {
      const res = await request(cfg, "/api/v1/target", {
        method: "POST", body: { username }, timeout: 20000,
      });
      if (res.ok) return { ok: true, target: (res.data && res.data.target_bot) || username };
      return { ok: false, unsupported: res.status === 404 || res.status === 405, status: res.status };
    } catch (e) {
      return { ok: false, error: e && e.message ? e.message : String(e) };
    }
  };

  /** Stop every active session, including stale Telegram control sessions. */
  const resetAll = async (cfg) => {
    try {
      const res = await request(cfg, "/api/v1/reset", {
        method: "POST", body: {}, timeout: 20000,
      });
      if (res.ok) {
        await storageSet({ [cfg.sessionKey]: "", [cfg.cursorKey]: 0 });
        return { ok: true, stopped: Number((res.data && res.data.stopped) || 0) };
      }
      return { ok: false, unsupported: res.status === 404 || res.status === 405, status: res.status };
    } catch (e) {
      return { ok: false, error: e && e.message ? e.message : String(e) };
    }
  };

  /** Stop every active session owned by this client. */
  const stopAll = async (cfg) => {
    const stopped = [];
    if (cfg.api === "legacy") {
      const one = await stop(cfg);
      return one ? [one] : [];
    }
    const previous = cfg.sessionId;
    cfg.sessionId = "";
    await storageSet({ [cfg.sessionKey]: "", [cfg.cursorKey]: 0 });
    for (let i = 0; i < 8; i++) {
      let res;
      try {
        res = await request(cfg, "/api/v1/session", {
          method: "POST", type: "stop", timeout: 20000,
        });
      } catch (e) {
        break;
      }
      if (!res.ok || !res.data || !res.data.session_id) break;
      stopped.push(res.data.session_id);
      await sleep(120);
    }
    if (!stopped.length && previous) {
      cfg.sessionId = previous;
      const one = await stop(cfg);
      if (one) stopped.push(one.session_id || previous);
      cfg.sessionId = "";
    }
    return stopped;
  };

  const templateStore = async () => {
    const r = await storageGet([TEMPLATE_KEY]);
    return { ...(r[TEMPLATE_KEY] || {}) };
  };
  const installTemplates = async (defaults) => {
    const stored = await templateStore();
    const merged = { ...defaults, ...stored };
    const nav = merged["ig.nav"];
    if (Array.isArray(nav) && !nav.some((step) => step && step.action === "send" && step.text === "/start")) {
      merged["ig.nav"] = [{ action: "send", text: "/start", wait_seconds: 15 }, ...nav];
    }
    for (const key of ["fb.nav.cookies", "fb.nav.twofa"]) {
      const flow = merged[key];
      if (Array.isArray(flow) && !flow.some((step) => /tasks/i.test(String(step && (step.label || step.text) || "")))) {
        merged[key] = defaults[key];
      }
    }
    await storageSet({ [TEMPLATE_KEY]: merged });
    return merged;
  };
  const registerTemplates = async (cfg) => {
    const all = await templateStore();
    for (const [name, value] of Object.entries(all)) {
      if (!value || typeof value !== "object" || Array.isArray(value)) continue;
      const payload = { type: value.type === "button" ? "button" : "text", msg: String(value.msg || "") };
      if (value.wait_seconds) payload.wait_seconds = Number(value.wait_seconds);
      if (!payload.msg) continue;
      try {
        await request(cfg, "/api/v1/templates/" + encodeURIComponent(name), {
          method: "POST", body: payload, timeout: 10000,
        });
      } catch (e) {}
    }
  };

  const interpolate = (value, vars) => {
    if (typeof value !== "string") return value;
    return value.replace(/\{\{\s*([A-Za-z0-9_]+)\s*\}\}/g, (_m, key) =>
      vars && vars[key] !== undefined ? String(vars[key]) : ""
    );
  };
  const codeFrom = (text, digits) => {
    const m = String(text || "").match(new RegExp(`(?:^|\\D)(\\d{${digits}})(?!\\d)`));
    return m ? m[1] : "";
  };
  const findButton = (items, re) => {
    for (const item of Array.isArray(items) ? items : []) {
      if (!item) continue;
      const rows = item.buttons || [];
      for (const row of rows) {
        for (const button of (Array.isArray(row) ? row : [row])) {
          const label = String((button && (button.text || button.label)) || button || "").trim();
          if (label && re.test(label)) return label;
        }
      }
      if (!rows.length) {
        const label = String((item && (item.text || item.label)) || item || "").trim();
        if (label && re.test(label)) return label;
      }
    }
    return "";
  };

  const runFlow = async (cfg, steps, opts = {}) => {
    await ensureSession(cfg);
    if (cfg.api === "legacy") {
      const legacySteps = steps.map((step) => ({
        action: step.action || (step.type === "button" ? "click" : "send"),
        ...(step.label !== undefined ? { label: interpolate(step.label, opts.vars) } : {}),
        ...(step.text !== undefined ? { text: interpolate(step.text, opts.vars) } : {}),
        wait_seconds: step.wait_seconds || step.wait || 20,
        optional: !!step.optional,
      }));
      const res = await request(cfg, `/api/v1/sessions/${cfg.sessionId}/flows/create-task`, {
        method: "POST",
        body: {
          steps: legacySteps,
          timeout_seconds: opts.timeout || 30,
          twofa_key: cfg.twofa || "",
          create_button: "Create Task",
        },
        timeout: 420000,
      });
      if (!res.ok) throw new Error(errorText(res.data, res.status));
      const out = normalize(res.data, cfg);
      cfg.cursor = out.next_cursor;
      await storageSet({ [cfg.cursorKey]: cfg.cursor });
      return out;
    }

    const results = [];
    const captures = {};
    let failed = null;
    for (let index = 0; index < steps.length; index++) {
      const step = steps[index];
      const action = step.action || (step.type === "button" ? "click" : "send");
      const msg = interpolate(
        action === "click" ? (step.label || step.msg || "") : (step.text || step.msg || ""),
        opts.vars
      );
      const wait = Number(step.wait_seconds || step.wait || opts.timeout || 30);
      let out;
      try {
        out = step.template
          ? await send(cfg, { template: step.template, type: action === "click" ? "button" : "text", wait })
          : await send(cfg, { msg, type: action === "click" ? "button" : "text", wait });
      } catch (e) {
        if (step.optional) {
          results.push({
            action, label: action === "click" ? msg : undefined,
            text: action === "send" ? msg : undefined,
            status: "skipped", message: null, codes: [],
          });
          continue;
        }
        throw e;
      }
      const text = String(out.text || "");
      const codes = text.match(/\b\d{4,8}\b/g) || [];
      if (step.capture && codes.length) captures[step.capture] = codes[0];
      results.push({
        action,
        label: action === "click" ? msg : undefined,
        text: action === "send" ? msg : undefined,
        status: out.status === "timeout" ? "timeout" : "done",
        message: out.reply || null,
        codes,
      });
      if (step.capture && !codes.length && !step.optional) {
        failed = index;
        break;
      }
    }
    return {
      ok: failed === null,
      status: failed === null ? "completed" : "incomplete",
      steps: results, captures, failed_step: failed,
      messages: results.map((item) => item.message).filter(Boolean),
      next_cursor: cfg.cursor, template: null,
    };
  };

  const sendTemplate = async (cfg, name, wait = 20) => {
    const all = await templateStore();
    if (!all[name] && globalThis.BRIDGE_TEMPLATES) {
      await installTemplates(globalThis.BRIDGE_TEMPLATES);
    }
    return send(cfg, { template: name, type: "text", wait });
  };

  const runTemplate = async (cfg, name, vars = {}, opts = {}) => {
    const all = await templateStore();
    const template = all[name];
    if (!template) throw new Error("Bridge template not found: " + name);
    const steps = Array.isArray(template) ? template : template.steps;
    if (!Array.isArray(steps)) {
      if (template && template.msg) return send(cfg, { template: name, wait: template.wait_seconds || 20 });
      throw new Error("Bridge template has no steps: " + name);
    }
    return runFlow(cfg, steps, { ...opts, vars });
  };

  const click = async (cfg, label, wait = 20, optional = true) => {
    try {
      return await send(cfg, { msg: label, type: "button", wait });
    } catch (e) {
      if (optional && /button_not_found|No inline button/i.test(e.message || String(e))) {
        return {
          ok: true, status: "skipped", text: "", messages: [],
          steps: [{ action: "click", label, status: "skipped" }],
          next_cursor: cfg.cursor,
        };
      }
      throw e;
    }
  };

  const clickMatching = async (cfg, re, fallback, wait = 20, timeout = 15000) => {
    const batch = await messages(cfg);
    const label = findButton(batch.messages, re) || fallback;
    return click(cfg, label, wait, true);
  };

  const cancel = async (cfg, timeout = 8000) => {
    return send(cfg, { msg: "❌ Cancel", type: "text", wait: timeout / 1000 }).catch(() => null);
  };

  globalThis.Bridge = {
    DEFAULT_URL, DEFAULT_KEY, DEFAULT_TWOFA, TEMPLATE_KEY, API_KEY,
    config, ensureSession, send, sendTemplate, messages, poll, stop, stopAll, resetAll, setTarget, click, clickMatching, cancel,
    runFlow, runTemplate, installTemplates, registerTemplates, templateStore,
    interpolate, codeFrom, findButton, rateSeconds, busy, errorText, sleep,
  };
})();


/**
 * Extension-owned bridge templates.
 *
 * Edit this file to add/change flow steps. The Render backend never needs a
 * deploy for these changes: it only stores the single-message templates and
 * forwards each step.
 */
(() => {
  const steps = (...items) => items;
  const click = (label, wait = 10, optional = true) => ({
    action: "click", label, wait_seconds: wait, optional,
  });
  const send = (text, wait = 30, extra = {}) => ({
    action: "send", text, wait_seconds: wait, ...extra,
  });

  globalThis.BRIDGE_TEMPLATES = {
    "ig.nav": steps(
      click("Tasks", 10, true),
      click("Create Inst", 10, true),
      click("Start", 30, true),
    ),
    "ig.nav.EasyIncomeX0Bot": steps(
      click("Tasks ▸", 10, true),
      click("Instagram Tasks >", 10, true),
      click("Instagram 2fa (0.027 USDT)", 25, true),
    ),
    "ig.nav.PayGoeasy_bot": steps(
      click("Tasks", 10, true),
      click("Create Inst", 10, true),
      click("Start", 30, true),
    ),
    "ig.nav.Taskl1_bot": steps(
      click("📋 Tasks", 10, true),
      click("🍪 ($0.0350)", 12, true),
      click("🍪 Create Inst ($0.0200)", 12, true),
      click("▶️ Start", 30, true),
    ),
    "ig.nav.taskazk_bot": steps(
      click("📜 Terms of Use", 10, true),
      click("🎯 Tasks", 10, true),
      click("Create Inst (No 2FA) ($0.025)", 12, true),
      click("▶️ Start task", 30, true),
    ),
    "ig.emailCode": steps(click("Get code", 45, true)),
    "ig.extraEmailCode": steps(click("Get extra email code", 45, true)),
    "ig.confirm": steps(click("✅ Account registered", 30, true)),

    "fb.nav.cookies": steps(
      click("Tasks ▸", 8, true),
      click("Facebook Tasks", 8, true),
      click("Anymail/Number", 8, true),
      click("0 fnd cookies | 4.50 ৳", 25, true),
    ),
    "fb.nav.twofa": steps(
      click("Tasks ▸", 8, true),
      click("Facebook Tasks", 8, true),
      click("Anymail/Number", 8, true),
      click("0 fnd 2fa+cookies | 5.50 ৳", 25, true),
    ),
    "fb.sendUid": steps(click("Send UID", 25, false)),
    "fb.okDone": steps(click("Ok, done", 25, true)),

    "command.balance": { type: "text", msg: "💰 Balance", wait_seconds: 12 },
    "command.cancel": { type: "text", msg: "❌ Cancel", wait_seconds: 12 },
  };
})();


/**
 * Background service worker.
 *
 * Content scripts cannot use chrome.cookies / chrome.downloads directly,
 * so all privileged work is proxied here. This worker also owns the temp-mail
 * layer: it keeps one inbox per selected provider and normalises every message
 * into `{ codes: [{ code, at }], messages: [...] }` so the Instagram content
 * script only has to ask for "the newest code".
 */

importScripts("bridge.js", "templates.js");

const chrome = globalThis.__igbChromeBackground || globalThis.chrome;
const igFetch = globalThis.__igbFetch || globalThis.fetch;

Bridge.installTemplates(globalThis.BRIDGE_TEMPLATES || {}).catch(() => {});

const logs = [];
const MAX_LOGS = 300;

const pushLog = (msg) => {
  logs.push({ time: new Date().toISOString(), msg });
  if (logs.length > MAX_LOGS) logs.shift();
};

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ------------------------------------------------------------------ *
 *  mail providers
 * ------------------------------------------------------------------ */

const MAIL_PROVIDERS = {
  instatempmail: {
    id: "instatempmail",
    label: "Instagram Temp Mail (instatempmail.com API)",
    short: "instatempmail",
    auto: true,
    kind: "api",
    inboxUrl: "https://instatempmail.com/temp-mail-for-instagram",
  },
  tempmail: {
    id: "tempmail",
    label: "temp.tf — Outlook inbox",
    short: "temp.tf",
    auto: true,
    kind: "api",
  },
  mailtm: {
    id: "mailtm",
    label: "mail.tm — free mailbox",
    short: "mail.tm",
    auto: true,
    kind: "api",
  },
  mailcx: {
    id: "mailcx",
    label: "mail.cx — uqu.me inbox",
    short: "mail.cx",
    auto: true,
    kind: "api",
    inboxUrl: "https://mail.cx/",
  },
  custom: {
    id: "custom",
    label: "Custom — my own email (type codes manually)",
    short: "custom",
    auto: false,
    kind: "manual",
  },
};

const DEFAULT_PROVIDER = "custom";

const MK = {
  provider: "ig_mail_provider",
  box: "ig_mail_box",
  inbox: "ig_mail_inbox",
  tab: "ig_mail_tab",
};

const rand = (n) => {
  const chars = "abcdefghijkmnpqrstuvwxyz23456789";
  let s = "";
  for (let i = 0; i < n; i++) s += chars[Math.floor(Math.random() * chars.length)];
  return s;
};

const MAIL_ANIMALS = [
  "tiger", "lion", "panda", "koala", "otter", "wolf", "fox", "bear",
  "eagle", "hawk", "raven", "lynx", "leopard", "jaguar", "cheetah",
  "dolphin", "whale", "shark", "turtle", "rabbit", "deer", "moose",
  "bison", "camel", "zebra", "giraffe", "hippo", "rhino", "monkey",
  "parrot", "penguin", "owl", "swan", "crane", "heron", "falcon",
];

const animalMailUser = () => {
  const animal = MAIL_ANIMALS[Math.floor(Math.random() * MAIL_ANIMALS.length)];
  return animal + String(100 + Math.floor(Math.random() * 900));
};

const stripHtml = (html) =>
  String(html || "")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/\s+/g, " ")
    .trim();

/** 5- to 8-digit codes, most relevant first. */
const extractCodes = (text) => {
  const out = [];
  const s = String(text || "");
  const subject = s.match(/(\d{5,8})\s+is your\s+(?:facebook\s+|instagram\s+)?(?:(?:confirmation|verification|security|login)\s+)?code/i);
  if (subject && !out.includes(subject[1])) out.push(subject[1]);
  const near = s.matchAll(/(?:code|confirmation|verification|verify|otp|2fa)[^0-9]{0,40}(\d{5,8})/gi);
  for (const m of near) if (!out.includes(m[1])) out.push(m[1]);
  const all = s.match(/\b\d{5,8}\b/g) || [];
  for (const c of all) if (!out.includes(c)) out.push(c);
  return out;
};

const getProviderId = async () => {
  const r = await chrome.storage.local.get([MK.provider]);
  const id = r[MK.provider];
  return MAIL_PROVIDERS[id] ? id : DEFAULT_PROVIDER;
};

const getBox = async () => {
  const r = await chrome.storage.local.get([MK.box]);
  return r[MK.box] || null;
};

const saveBox = async (box) => {
  await chrome.storage.local.set({ [MK.box]: box });
  return box;
};

/**
 * Merge a fresh inbox read into storage. Codes keep the timestamp they were
 * first seen at, so "give me a code newer than X" stays accurate even when the
 * provider keeps returning the same message.
 */
const mergeInbox = async ({ provider, email, messages, codes }) => {
  const r = await chrome.storage.local.get([MK.inbox]);
  const prev = r[MK.inbox] || {};
  const now = Date.now();
  const prevAt = new Map((prev.codes || []).map((c) => [c.code, c.at]));
  const merged = [];

  for (const code of codes || []) {
    if (!code) continue;
    if (merged.some((c) => c.code === String(code))) continue;
    merged.push({ code: String(code), at: prevAt.get(String(code)) || now });
  }
  for (const [code, at] of prevAt) {
    if (!merged.some((c) => c.code === code)) merged.push({ code, at });
  }
  merged.sort((a, b) => b.at - a.at);

  const state = {
    provider,
    email: email || (prev.provider === provider ? prev.email : "") || "",
    codes: merged.slice(0, 25),
    messages: (messages || []).slice(0, 12),
    updatedAt: now,
  };
  await chrome.storage.local.set({ [MK.inbox]: state });
  return state;
};

/* ---------------- instatempmail.com (Livewire JSON API) ---------------- */

const IST = {
  base: "https://instatempmail.com",
  page: "https://instatempmail.com/temp-mail-for-instagram",
  domains: ["ovento.store", "navero.biz"],
};

const istDecode = (s) =>
  String(s || "")
    .replace(/&quot;/g, '"')
    .replace(/&#0?39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&");

/** Livewire serialises arrays as [data, {s:"arr"}]; unwrap that. */
const istUnwrap = (v) => {
  let out = v;
  while (Array.isArray(out) && out.length === 2 && out[1] && typeof out[1] === "object" && out[1].s) {
    out = out[0];
  }
  return out;
};

/** GET the inbox page: CSRF token + one snapshot per Livewire component. */
const istPage = async () => {
  const res = await igFetch(IST.page, {
    credentials: "include",
    cache: "no-store",
    headers: { Accept: "text/html,application/xhtml+xml" },
  });
  if (!res.ok) throw new Error("page HTTP " + res.status);
  const html = await res.text();
  const token = (html.match(/name="csrf-token"\s+content="([^"]+)"/) || [])[1] || "";
  if (!token) throw new Error("no csrf token on the page");

  const comps = {};
  const re = /wire:snapshot="([^"]+)"/g;
  let m;
  while ((m = re.exec(html))) {
    const raw = istDecode(m[1]);
    let snap;
    try { snap = JSON.parse(raw); } catch (e) { continue; }
    const name = snap && snap.memo && snap.memo.name;
    if (name) comps[name] = { raw, snap };
  }
  return { token, comps, html };
};

/** POST /livewire/update — same payload the page's own JS sends. */
const istCall = async (token, comp, updates, method, params) => {
  const body = {
    _token: token,
    components: [
      {
        snapshot: comp.raw,
        updates: updates || {},
        calls: [{ path: "", method, params: params || [] }],
      },
    ],
  };
  const res = await igFetch(IST.base + "/livewire/update", {
    method: "POST",
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      "X-CSRF-TOKEN": token,
      "X-Livewire": "1",
      Referer: IST.page,
    },
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error("livewire HTTP " + res.status);
  return res.json();
};

/** The site reports refusals (daily limit, bad domain) as a showAlert dispatch. */
const istAlert = (payload) => {
  for (const c of payload.components || []) {
    for (const d of (c.effects && c.effects.dispatches) || []) {
      if (d.name === "showAlert" && d.params && d.params[0]) return d.params[0].message || "";
    }
  }
  return "";
};

const istMessages = (payload) => {
  const out = [];
  const rendered = [];

  for (const c of payload.components || []) {
    let snap;
    try { snap = JSON.parse(c.snapshot); } catch (e) { snap = null; }
    const list = snap ? istUnwrap(snap.data && snap.data.messages) : null;

    if (Array.isArray(list)) {
      for (const m of list) {
        if (!m || typeof m !== "object") continue;
        out.push({
          from: String(m.from || m.sender || m.from_email || m.sender_email || m.sender_name || ""),
          subject: String(m.subject || m.title || ""),
          text: [m.subject, m.body, m.text, m.preview, m.snippet, stripHtml(m.content || m.html)]
            .filter(Boolean)
            .join("\n"),
          at: Date.parse(m.date || m.created_at || m.received_at || "") || 0,
        });
      }
    }
    const html = (c.effects && c.effects.html) || "";
    if (html) rendered.push(stripHtml(html));
  }

  // Structured list missing? Fall back to the rendered rows so codes are still found.
  if (!out.length && rendered.length) {
    out.push({ from: "", subject: "", text: rendered.join("\n"), at: Date.now() });
  }
  return out;
};

/** Create a mailbox through the API. Throws with the site's own message on refusal. */
const istNew = async (user, domain) => {
  const first = await istPage();
  const assigned = (p) => {
    const app = p.comps["frontend.app"];
    const v = app && istUnwrap(app.snap.data && app.snap.data.email);
    return v ? String(v) : "";
  };
  const auto = assigned(first);

  const actions = first.comps["frontend.actions"];
  if (!actions) throw new Error("create form not found on the page");

  const domains = istUnwrap(actions.snap.data && actions.snap.data.domains) || [];
  const useDomain = domain || domains[0] || IST.domains[0];
  const useUser = user || animalMailUser();

  let payload = null;
  let alert = "";
  try {
    payload = await istCall(first.token, actions, { user: useUser, domain: useDomain }, "create", []);
    alert = istAlert(payload);
  } catch (e) {
    alert = e.message;
  }

  // The address lives in the Laravel session, so a fresh GET renders it.
  const after = await istPage();
  let email = "";
  if (!alert) {
    email = assigned(after);
    if (!email && payload) {
      for (const c of payload.components || []) {
        let snap;
        try { snap = JSON.parse(c.snapshot); } catch (e) { continue; }
        const v = istUnwrap(snap.data && snap.data.email);
        if (v) { email = String(v); break; }
        const list = istUnwrap(snap.data && snap.data.emails);
        if (Array.isArray(list) && list.length) {
          const last = list[list.length - 1];
          email = typeof last === "string" ? last : (last && (last.email || last.address)) || "";
          if (email) break;
        }
      }
    }
  }

  // A daily limit can leave the site's own "ig..." address in the session.
  // Do not accept that; fall back to the custom-name form in mail.js.
  if (!email && auto) {
    if (/^[a-z]+\d{3}@/i.test(auto)) {
      pushLog("instatempmail api: " + (alert || "no new address") + " — keeping " + auto);
      return { ok: true, email: auto, messages: [], codes: [] };
    }
    throw new Error(alert || "could not create an animal-name address");
  }
  if (!email) throw new Error(alert || "the site returned no address");

  return { ok: true, email, messages: [], codes: [] };
};

/** Read the inbox through the API. */
const istRead = async () => {
  const page = await istPage();
  const app = page.comps["frontend.app"];
  if (!app) throw new Error("inbox component not found on the page");

  let email = "";
  const v = istUnwrap(app.snap.data && app.snap.data.email);
  if (v) email = String(v);
  if (!email) throw new Error("no mailbox on the inbox page");

  let messages = [];
  try {
    // The inbox polls by dispatching its Livewire listener, not by calling a
    // public fetchMessages() method. initial=true is what the site sends on refresh.
    const payload = await istCall(page.token, app, { initial: true }, "__dispatch", ["fetchMessages", {}]);
    messages = istMessages(payload);
  } catch (e) {
    pushLog("instatempmail api: fetchMessages unavailable (" + e.message + "), reading the rendered page");
  }
  if (!messages.length) {
    const text = stripHtml(page.html);
    if (text) messages = [{ from: "", subject: "", text, at: Date.now() }];
  }

  const codes = [];
  for (const m of messages) {
    for (const c of extractCodes([m.subject, m.text].filter(Boolean).join("\n"))) {
      if (!codes.includes(c)) codes.push(c);
    }
  }
  return { ok: true, email, messages, codes };
};

/* ---------------- instatempmail.com (tab scraper fallback) ---------------- */

const ensureMailTab = async () => {
  const tabs = await chrome.tabs.query({ url: ["https://instatempmail.com/*"] });
  if (tabs.length) return tabs[0];

  const r = await chrome.storage.local.get([MK.tab]);
  if (r[MK.tab]) {
    try {
      const t = await chrome.tabs.get(r[MK.tab]);
      if (t) return t;
    } catch (e) { /* tab is gone */ }
  }

  const created = await chrome.tabs.create({
    url: MAIL_PROVIDERS.instatempmail.inboxUrl,
    active: false,
  });
  await chrome.storage.local.set({ [MK.tab]: created.id });
  return created;
};

const waitTabComplete = async (tabId, tries = 50) => {
  for (let i = 0; i < tries; i++) {
    try {
      const t = await chrome.tabs.get(tabId);
      if (t.status === "complete") return t;
    } catch (e) {
      return null;
    }
    await sleep(400);
  }
  try { return await chrome.tabs.get(tabId); } catch (e) { return null; }
};

const sendToTab = (tabId, msg) =>
  new Promise((resolve) => {
    chrome.tabs.sendMessage(tabId, msg, (resp) => {
      if (chrome.runtime.lastError) resolve({ ok: false, error: chrome.runtime.lastError.message });
      else resolve(resp || { ok: false, error: "no response" });
    });
  });

const readInstaTab = async (opts = {}) => {
  const tab = await ensureMailTab();
  if (!tab || !tab.id) return { ok: false, error: "could not open the inbox tab" };

  await waitTabComplete(tab.id);
  await sleep(opts.fresh ? 800 : 400);

  for (let attempt = 0; attempt < 4; attempt++) {
    const resp = await sendToTab(tab.id, { action: opts.fresh ? "mailNew" : "mailRead" });
    if (resp && resp.ok) return resp;
    try {
      await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["mail.js"] });
    } catch (e) { /* already injected or blocked */ }
    await sleep(1200);
  }
  return { ok: false, error: "inbox tab did not answer" };
};

/* ---------------- temp.tf (JSON API) ---------------- */

const tempTfNew = async () => {
  const res = await igFetch("https://temp.tf/api/account?providers=outlook&dot=0&plus=1", {
    headers: { Referer: "https://temp.tf/" },
  });
  const data = await res.json();
  return data.email || "";
};

const tempTfInbox = async (email) => {
  const res = await igFetch("https://temp.tf/api/check", {
    method: "POST",
    headers: { "Content-Type": "application/json", Referer: "https://temp.tf/" },
    body: JSON.stringify({ email, wait: false }),
  });
  const data = await res.json();
  const items = Array.isArray(data) ? data : data.data || [];
  return items.map((m) => ({
    from: m.from || "",
    subject: m.subject || "",
    text: [m.subject, m.text, m.body].filter(Boolean).join("\n"),
  }));
};

/* ---------------- mail.tm (REST API) ---------------- */

const mailTmNew = async () => {
  const res = await igFetch("https://api.mail.tm/domains", { headers: { Accept: "application/json" } });
  const data = await res.json();
  const list = Array.isArray(data) ? data : data["hydra:member"] || [];
  const domain = (list.find((d) => d.isActive) || list[0] || {}).domain;
  if (!domain) throw new Error("mail.tm returned no domain");

  for (let attempt = 0; attempt < 4; attempt++) {
    const address = animalMailUser() + "@" + domain;
    const password = rand(18) + "Aa1";
    const created = await igFetch("https://api.mail.tm/accounts", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ address, password }),
    });
    if (created.ok) return { email: address, password };
  }
  throw new Error("mail.tm refused to create a mailbox");
};

const mailTmToken = async (box) => {
  if (!box || !box.email || !box.password) return "";
  const res = await igFetch("https://api.mail.tm/token", {
    method: "POST",
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify({ address: box.email, password: box.password }),
  });
  if (!res.ok) return "";
  const data = await res.json();
  return data.token || "";
};

const mailTmInbox = async (box) => {
  const token = await mailTmToken(box);
  if (!token) throw new Error("mail.tm login failed");
  const auth = { Authorization: "Bearer " + token, Accept: "application/json" };

  const res = await igFetch("https://api.mail.tm/messages", { headers: auth });
  const data = await res.json();
  const list = Array.isArray(data) ? data : data["hydra:member"] || [];

  const out = [];
  for (const m of list.slice(0, 8)) {
    let text = [m.subject, m.intro].filter(Boolean).join("\n");
    try {
      const full = await (await igFetch("https://api.mail.tm/messages/" + m.id, { headers: auth })).json();
      const html = Array.isArray(full.html) ? full.html.join("\n") : full.html || "";
      const plain = Array.isArray(full.text) ? full.text.join("\n") : full.text || "";
      text += "\n" + plain + "\n" + stripHtml(html);
    } catch (e) { /* keep the preview */ }
    out.push({
      from: (m.from && m.from.address) || "",
      subject: m.subject || "",
      text,
      at: Date.parse(m.createdAt) || 0,
    });
  }
  return out;
};

/* ---------------- mail.cx (same-origin REST API) ---------------- */

const MAILCX = {
  base: "https://mail.cx",
  clientKey: "ig_mailcx_client",
  domains: ["uqu.me", "ddker.com", "9k3r.com"],
};

const mailcxClient = async () => {
  const stored = await chrome.storage.local.get([MAILCX.clientKey]);
  if (stored[MAILCX.clientKey]) return stored[MAILCX.clientKey];
  const id = (crypto.randomUUID && crypto.randomUUID()) || ("ig-" + rand(24));
  await chrome.storage.local.set({ [MAILCX.clientKey]: id });
  return id;
};

const mailcxFetch = async (path, opts = {}, attempt = 0) => {
  const client = await mailcxClient();
  const res = await igFetch(MAILCX.base + path, {
    ...opts,
    cache: "no-store",
    headers: {
      Accept: "application/json",
      "X-Client-ID": client,
      ...(opts.headers || {}),
    },
  });
  if (res.status === 429 && attempt < 2) {
    const wait = Math.min(15, Math.max(3, Number(res.headers.get("Retry-After") || 0) || 5));
    pushLog("mail.cx rate limit — waiting " + wait + "s");
    await sleep(wait * 1000);
    return mailcxFetch(path, opts, attempt + 1);
  }
  if (!res.ok) throw new Error("mail.cx HTTP " + res.status);
  return res.json();
};

const mailcxConfig = async () => {
  try {
    const data = await mailcxFetch("/v1/config");
    const domains = (data.system_domains || []).map((item) => item.domain).filter(Boolean);
    return { domains: domains.length ? domains : MAILCX.domains, defaultDomain: (data.system_domains || []).find((item) => item.default)?.domain || domains[0] || "uqu.me" };
  } catch (e) {
    return { domains: MAILCX.domains, defaultDomain: "uqu.me" };
  }
};

const mailcxNew = async () => {
  const cfg = await mailcxConfig();
  return animalMailUser() + "@" + cfg.defaultDomain;
};

const mailcxText = (value, depth = 0) => {
  if (depth > 4 || value == null) return "";
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value.map((item) => mailcxText(item, depth + 1)).join("\n");
  if (typeof value !== "object") return String(value);
  const keys = ["subject", "from_name", "from_email", "preview_text", "text_body", "html_body", "text", "body", "html"];
  const parts = keys.map((key) => value[key]).filter(Boolean).map((item) => mailcxText(item, depth + 1));
  return parts.join("\n");
};

const MAILCX_CACHE = new Map();

const mailcxInbox = async (email) => {
  const cached = MAILCX_CACHE.get(email);
  const cacheTtl = cached && cached.messages.length ? 10000 : 3000;
  if (cached && Date.now() - cached.at < cacheTtl) return cached.messages;

  const data = await mailcxFetch("/v1/inbox/" + encodeURIComponent(email) + "?wait=0");
  const list = (Array.isArray(data.emails) ? data.emails : []).slice().sort((a, b) => {
    const score = (item) => /\b\d{5,8}\b.*\b(?:confirmation|verification|login|security)\b.*\bcode\b/i.test(String(item.subject || "")) ? 1 : 0;
    return score(b) - score(a);
  });
  const out = [];
  for (const item of list.slice(0, 8)) {
    let text = mailcxText(item);
    if (!extractCodes(text).length && item.id) {
      try {
        text += "\n" + mailcxText(await mailcxFetch("/v1/email/" + encodeURIComponent(item.id)));
      } catch (e) { /* keep preview */ }
    }
    out.push({
      from: item.from_email || item.from_name || "",
      subject: item.subject || "",
      text,
      at: Date.parse(item.created_at || item.createdAt) || 0,
    });
  }
  MAILCX_CACHE.set(email, { at: Date.now(), messages: out });
  return out;
};

/* ---------------- unified inbox read ---------------- */

const readInbox = async (providerOverride = "") => {
  const provider = providerOverride || await getProviderId();

  if (provider === "custom") {
    const r = await chrome.storage.local.get([MK.inbox]);
    const prev = r[MK.inbox] || {};
    return { ok: true, provider, email: prev.email || "", codes: [], messages: [], manual: true };
  }

  if (provider === "instatempmail") {
    let resp = null;
    try {
      resp = await istRead();
      pushLog("instatempmail api: read " + resp.email + " (" + resp.codes.length + " codes)");
    } catch (e) {
      pushLog("instatempmail api read failed (" + e.message + ") — falling back to the inbox tab");
      resp = await readInstaTab();
    }
    if (resp && resp.ok) {
      const state = await mergeInbox({
        provider,
        email: resp.email,
        messages: resp.messages || [],
        codes: resp.codes || [],
      });
      if (resp.email) await saveBox({ provider, email: resp.email });
      return { ok: true, ...state };
    }
    const r = await chrome.storage.local.get([MK.inbox]);
    const prev = r[MK.inbox] || {};
    return {
      ok: true,
      provider,
      stale: true,
      codes: prev.codes || [],
      messages: prev.messages || [],
      email: prev.email || "",
    };
  }

  let box = await getBox();
  if (provider === "tempmail" && (!box || box.provider !== provider || !box.email)) {
    const email = await tempTfNew();
    if (!email) throw new Error("temp.tf returned no address");
    box = await saveBox({ provider, email });
  }
  if (provider === "mailtm" && (!box || box.provider !== provider || !box.email || !box.password)) {
    box = await saveBox({ provider, ...(await mailTmNew()) });
  }
  if (provider === "mailcx" && (!box || box.provider !== provider || !box.email)) {
    box = await saveBox({ provider, email: await mailcxNew() });
  }
  if (!box || !box.email) throw new Error("no mailbox yet — press New address");

  let messages;
  try {
    messages = provider === "tempmail" ? await tempTfInbox(box.email)
      : provider === "mailcx" ? await mailcxInbox(box.email)
      : await mailTmInbox(box);
  } catch (e) {
    if (provider === "mailcx") {
      const r = await chrome.storage.local.get([MK.inbox]);
      const prev = r[MK.inbox] || {};
      pushLog("mail.cx read failed (" + e.message + ") — keeping previous codes");
      return { ok: true, provider, stale: true, codes: prev.codes || [], messages: prev.messages || [], email: box.email };
    }
    throw e;
  }
  const codes = [];
  for (const m of messages) {
    for (const c of extractCodes([m.subject, m.text].filter(Boolean).join("\n"))) {
      if (!codes.includes(c)) codes.push(c);
    }
  }
  const state = await mergeInbox({ provider, email: box.email, messages, codes });
  return { ok: true, ...state };
};

/* ------------------------------------------------------------------ *
 *  message router
 * ------------------------------------------------------------------ */

/** Create a fresh inbox for an automatic provider and store it as the active box. */
const createMailbox = async (provider) => {
  if (provider === "custom") throw new Error("custom provider cannot create a mailbox");
  if (provider === "instatempmail") {
    let resp = null;
    try {
      resp = await istNew();
      pushLog("instatempmail api: new address " + resp.email);
    } catch (e) {
      pushLog("instatempmail api create failed (" + e.message + ") — trying the inbox tab");
    }
    if (!resp || !resp.ok || !resp.email || !/^[a-z]+\d{3}@/i.test(resp.email)) {
      try {
        resp = await readInstaTab({ fresh: true });
      } catch (e) {
        pushLog("instatempmail tab fallback failed (" + e.message + ")");
        resp = null;
      }
    }
    if (!resp || !resp.ok || !resp.email || !/^[a-z]+\d{3}@/i.test(resp.email)) {
      pushLog("instatempmail unavailable — falling back to mail.cx");
      const email = await mailcxNew();
      await saveBox({ provider: "mailcx", email });
      await chrome.storage.local.set({
        ig_mail_provider: "mailcx",
        [MK.inbox]: { provider: "mailcx", email, codes: [], messages: [], updatedAt: Date.now() },
      });
      return { ok: true, email, provider: "mailcx" };
    }
    await saveBox({ provider, email: resp.email });
    await mergeInbox({
      provider,
      email: resp.email,
      messages: resp.messages || [],
      codes: resp.codes || [],
    });
    return { ok: true, email: resp.email, provider };
  }
  if (provider === "tempmail") {
    const email = await tempTfNew();
    if (!email) throw new Error("temp.tf returned no address");
    await saveBox({ provider, email });
    await chrome.storage.local.set({
      [MK.inbox]: { provider, email, codes: [], messages: [], updatedAt: Date.now() },
    });
    return { ok: true, email, provider };
  }
  if (provider === "mailcx") {
    const email = await mailcxNew();
    await saveBox({ provider, email });
    await chrome.storage.local.set({
      [MK.inbox]: { provider, email, codes: [], messages: [], updatedAt: Date.now() },
    });
    return { ok: true, email, provider };
  }
  const box = await saveBox({ provider, ...(await mailTmNew()) });
  await chrome.storage.local.set({
    [MK.inbox]: { provider, email: box.email, codes: [], messages: [], updatedAt: Date.now() },
  });
  return { ok: true, email: box.email, password: box.password, provider };
};


/* ------------------------------------------------------------------ *
 *  render backend preset
 * ------------------------------------------------------------------ */

const BACKEND_CLIENT_ID = "ig-extension";



const IG_BOT_KEY = "ig_bot";
const IG_BOT_DEFAULT = "PayGoeasy_bot";
const IG_TASK_KEY = "ig_task_mode";
const IG_BOTS = {
  EasyIncomeX0Bot: {
    label: "@EasyIncomeX0Bot — 2FA only, no cookie",
    task: "twofa",
    sendCookie: false,
    autoMail: false,
    defaultPhone: true,
    twofaBot: true,
    confirm: "twofa",
  },
  Taskl1_bot: {
    label: "@Taskl1_bot — cookie only, no 2FA",
    task: "cookies",
    sendCookie: true,
    autoMail: false,
    defaultPhone: true,
    twofaBot: false,
    confirm: "cookie",
  },
  taskazk_bot: {
    label: "@taskazk_bot — cookie only, no 2FA",
    task: "cookies",
    sendCookie: true,
    autoMail: false,
    defaultPhone: true,
    twofaBot: false,
    confirm: "cookie",
  },
  PayGoeasy_bot: {
    label: "@PayGoeasy_bot — email + 2FA",
    task: "twofa",
    sendCookie: false,
    autoMail: false,
    defaultPhone: false,
    twofaBot: false,
    confirm: "registered",
  },
};

const backendBot = async () => {
  const r = await chrome.storage.local.get([IG_BOT_KEY]).catch(() => ({}));
  const id = String(r[IG_BOT_KEY] || IG_BOT_DEFAULT).replace(/^@/, "");
  return IG_BOTS[id] ? id : IG_BOT_DEFAULT;
};

const backendTaskMode = async (profile) => {
  const r = await chrome.storage.local.get([IG_TASK_KEY]).catch(() => ({}));
  const override = String(r[IG_TASK_KEY] || "auto");
  if (["twofa", "cookies", "twofa+cookies"].includes(override)) return override;
  return (profile && profile.task) || "twofa";
};

const backendSendCookie = (profile, task) => {
  if (task === "cookies" || task === "twofa+cookies") return true;
  if (task === "twofa") return false;
  return !!(profile && profile.sendCookie);
};

const backendConfig = async () => Bridge.config({
  user: "ig-extension",
  flow: "IG",
  sessionKey: "ig_backend_session",
  cursorKey: "ig_backend_cursor",
});

const backendTextError = (text, status) => {
  const value = String(text || "").trim();
  if (/service has been suspended|service suspended/i.test(value)) {
    return "Backend service is suspended by its owner. Restore or redeploy it, then retry.";
  }
  if (/^<!doctype html|^<html/i.test(value)) {
    return "Backend returned an HTML page instead of JSON (HTTP " + status + "). Check the Backend URL.";
  }
  if (/AuthKeyDuplicatedError/i.test(value)) {
    return "Backend Telegram session is duplicated. Regenerate its session string and restart the backend.";
  }
  return value.length > 400 ? value.slice(0, 400) + "…" : value;
};

const backendErrorText = (data, status) => {
  if (!data) return "HTTP " + status;
  if (typeof data === "string") return backendTextError(data, status);
  if (typeof data.error === "string") return backendTextError(data.error, status);
  const d = data.detail;
  if (typeof d === "string") return backendTextError(d, status);
  if (d && typeof d.error === "string") return backendTextError(d.error, status);
  if (d) return JSON.stringify(d);
  return "HTTP " + status;
};

const backendFetch = async (base, key, path, opts = {}) => {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), opts.timeout || 120000);
  try {
    const headers = { Accept: "application/json", "X-Client-Id": BACKEND_CLIENT_ID };
    if (key) headers["X-Key"] = key;
    if (opts.body !== undefined) headers["Content-Type"] = "application/json";
    const res = await igFetch(base + path, {
      method: opts.method || "GET",
      headers,
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
      cache: "no-store",
      signal: ctrl.signal,
    });
    const text = await res.text();
    let data = null;
    try { data = text ? JSON.parse(text) : null; } catch (e) { data = text; }
    if (res.status === 429 || (!res.ok && backendRateLimitSeconds(text))) {
      const wait = backendRateLimitSeconds(text) || 8;
      if ((opts.rateRetries || 0) < 3) {
        pushLog("backend HTTP rate limit — waiting " + (wait + 1) + "s");
        await sleep((wait + 1) * 1000);
        return await backendFetch(base, key, path, { ...opts, rateRetries: (opts.rateRetries || 0) + 1 });
      }
    }
    if (!res.ok) throw new Error(backendErrorText(data, res.status));
    return data;
  } catch (e) {
    if (e && e.name === "AbortError") throw new Error("Backend request timed out");
    throw e;
  } finally {
    clearTimeout(timer);
  }
};

const backendCode = (text, digits) => {
  const m = String(text || "").match(new RegExp(`(?:^|\\D)(\\d{${digits}})(?!\\d)`));
  return m ? m[1] : "";
};

const backendRunWithRetry = async (cfg, run) => {
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const flow = await run();
      if (await backendWaitRateLimit(backendTexts(flow).join("\n"))) continue;
      return flow;
    } catch (e) {
      if (backendBusyError(e)) {
        await backendCancelBestEffort(cfg, cfg.sessionId);
        await sleep(1500);
        continue;
      }
      if (await backendWaitRateLimit(e && (e.message || String(e)))) continue;
      throw e;
    }
  }
  return await run();
};

const backendFlow = async (cfg, sessionId, steps, opts = {}) => {
  cfg.sessionId = sessionId;
  return await backendRunWithRetry(cfg, () => Bridge.runFlow(cfg, steps, {
    timeout: 30,
    vars: { twofa_key: cfg.twofa },
    ...opts,
  }));
};

const backendMessages = async (cfg, sessionId, after) => {
  cfg.sessionId = sessionId;
  const batch = await Bridge.messages(cfg, after || 0);
  return { messages: batch.messages || [], next_cursor: batch.next_cursor || 0 };
};

const backendSetCursor = async (value, key = "ig_backend_cursor") => {
  try { await chrome.storage.local.set({ [key]: Number(value) || 0 }); } catch (e) {}
};

const backendGetCursor = async (key = "ig_backend_cursor") => {
  try {
    const r = await chrome.storage.local.get([key]);
    return Number(r[key]) || 0;
  } catch (e) { return 0; }
};

const backendBusyText = (text) =>
  /another session is awaiting|awaiting a telegram reply|retry shortly/i.test(String(text || ""));

const backendBusyError = (e) => backendBusyText(e && (e.message || e));

/** Seconds to wait from a bot rate-limit message, or 0 when it is not one. */
const backendRateLimitSeconds = (text) => {
  const s = String(text || "");
  if (!/too\s+many\s+requests|requests?\s+too\s+often|rate\s*limit|flood\s*wait|slow\s+down/i.test(s)) return 0;
  const m = s.match(/wait\s+(\d+)\s*(?:sec|s\b|second)/i);
  return m ? Math.max(1, Number(m[1])) : 8;
};

const backendWaitRateLimit = async (text) => {
  const secs = backendRateLimitSeconds(text);
  if (!secs) return false;
  pushLog("backend rate limit — waiting " + (secs + 1) + "s");
  await sleep((secs + 1) * 1000);
  return true;
};

/** Collect text fields from a flow/message payload for rate-limit detection. */
const backendTexts = (data) => {
  const out = [];
  const walk = (v) => {
    if (v == null) return;
    if (typeof v === "string") { out.push(v); return; }
    if (Array.isArray(v)) { v.forEach(walk); return; }
    if (typeof v === "object") {
      for (const key of ["text", "message", "detail", "error", "reply", "messages", "steps"]) {
        if (v[key] !== undefined) walk(v[key]);
      }
    }
  };
  walk(data);
  return out;
};

const backendSendText = async (cfg, sessionId, text, timeout = 45000) => {
  cfg.sessionId = sessionId;
  return await Bridge.send(cfg, {
    msg: text,
    type: "text",
    wait: Math.max(1, Math.min(60, Math.round(timeout / 1000))),
  });
};

/** Send a bot command and wait for its incoming reply. */
const backendCommand = async (cfg, sessionId, text, timeout = 6000) => {
  cfg.sessionId = sessionId;
  const run = async () => {
    const before = await backendMessages(cfg, sessionId, 0).catch(() => null);
    const seen = new Set(((before && before.messages) || []).map((m) =>
      m && m.sequence != null ? "s:" + m.sequence : "t:" + String((m && m.text) || "")
    ));
    let out;
    if (text === BACKEND_BALANCE_COMMAND) {
      out = await Bridge.sendTemplate(cfg, "command.balance", Math.max(1, timeout / 1000));
    } else if (text === BACKEND_CANCEL_COMMAND) {
      out = await Bridge.sendTemplate(cfg, "command.cancel", Math.max(1, timeout / 1000));
    } else {
      out = await backendSendText(cfg, sessionId, text, timeout);
    }
    const direct = String((out && out.text) || "").trim();
    if (direct) return direct;
    const found = await backendPollMessages(
      cfg,
      sessionId,
      (all, batch) => (batch || []).find((m) => {
        if (!m || !String(m.text || "").trim()) return false;
        if (String(m.direction || "").toLowerCase() === "out") return false;
        const key = m.sequence != null ? "s:" + m.sequence : "t:" + String(m.text || "");
        return !seen.has(key);
      }) || null,
      timeout,
      { waitRateLimit: true }
    );
    return found.hit ? String(found.hit.text || "").trim() : "";
  };
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const reply = await run();
      if (await backendWaitRateLimit(reply)) continue;
      return reply;
    } catch (e) {
      if (await backendWaitRateLimit(e && (e.message || String(e)))) continue;
      throw e;
    }
  }
  return await run();
};

const BACKEND_CANCEL_COMMAND = "❌ Cancel";
const BACKEND_BALANCE_COMMAND = "💰 Balance";
const BACKEND_FORCE_COMMANDS = [BACKEND_CANCEL_COMMAND];

/** Leave the bot's current flow with the cancel button. */
const backendCancelBotFlow = async (cfg, sessionId, timeout = 8000) => {
  let lastError = "";
  for (const command of BACKEND_FORCE_COMMANDS) {
    try {
      const reply = await backendCommand(cfg, sessionId, command, timeout);
      if (reply) return { command, reply, error: "" };
    } catch (e) {
      lastError = e.message || String(e);
    }
  }
  return { command: BACKEND_FORCE_COMMANDS[0], reply: "", error: lastError };
};

const backendCancelBestEffort = async (cfg, sessionId) => {
  if (!cfg || !sessionId) return false;
  try {
    await backendSendText(cfg, sessionId, BACKEND_CANCEL_COMMAND, 5000);
    await sleep(500);
    return true;
  } catch (e) {
    return false;
  }
};

const backendProbe = async (cfg, sessionId, opts = {}) => {
  const command = opts.command || BACKEND_BALANCE_COMMAND;
  const timeout = opts.timeout || 3000;
  const pending = { ok: true, command, reply: "checking…", at: Date.now() };
  try { await chrome.storage.local.set({ ig_backend_probe: pending }); } catch (e) {}
  chrome.runtime.sendMessage({ action: "ig.backend.probe", probe: pending }).catch(() => {});
  let result;
  try {
    let reply = await backendCommand(cfg, sessionId, command, timeout);
    if (backendBusyText(reply)) {
      await backendCancelBestEffort(cfg, sessionId);
      reply = await backendCommand(cfg, sessionId, BACKEND_BALANCE_COMMAND, timeout);
    }
    result = { ok: true, command, reply: reply || "", at: Date.now() };
  } catch (e) {
    result = { ok: false, command, error: e.message || String(e), at: Date.now() };
    if (backendBusyError(e)) await backendCancelBestEffort(cfg, sessionId);
  }
  try { await chrome.storage.local.set({ ig_backend_probe: result }); } catch (e) {}
  chrome.runtime.sendMessage({ action: "ig.backend.probe", probe: result }).catch(() => {});
  return result;
};

const backendFlowCode = (flow, digits) => {
  if (!flow) return "";
  for (const step of flow.steps || []) {
    const code = backendCode(step.message && step.message.text, digits);
    if (code) return code;
  }
  for (const message of flow.messages || []) {
    const code = backendCode(message.text, digits);
    if (code) return code;
  }
  return "";
};

const backendParseAccount = (text) => {
  const pick = (re) => {
    const m = String(text || "").match(re);
    return m ? String(m[1]).replace(/\s+/g, " ").trim() : "";
  };
  return {
    fullName: pick(/(?:First name|Full name):\s*([^\n]+)/i),
    username: pick(/(?:Login|Username|User name):\s*([^\s\n]+)/i),
    password: pick(/Password:\s*([^\s\n]+)/i),
    email: pick(/Email:\s*([^\s\n]+)/i),
  };
};

const backendAccountFromFlow = (flow) => {
  const texts = [];
  for (const step of (flow && flow.steps) || []) {
    if (step.message && step.message.text) texts.push(step.message.text);
  }
  for (const message of (flow && flow.messages) || []) {
    if (message.text) texts.push(message.text);
  }
  for (const text of texts) {
    const account = backendParseAccount(text);
    if (account.username && account.password) return account;
  }
  return null;
};

const backendPollMessages = async (cfg, sessionId, predicate, timeout, opts = {}) => {
  const deadline = Date.now() + timeout;
  const seen = [];
  while (Date.now() < deadline) {
    const after = await backendGetCursor(cfg.cursorKey);
    const data = await backendMessages(cfg, sessionId, after);
    const batch = (data && data.messages) || [];
    if (batch.length) {
      seen.push(...batch);
      await backendSetCursor((data && data.next_cursor) || after, cfg.cursorKey);
      if (opts.waitRateLimit !== false) {
        for (const message of batch) {
          if (await backendWaitRateLimit(message && message.text)) break;
        }
      }
    }
    const hit = predicate ? predicate(seen, batch) : null;
    if (hit) return { hit, messages: seen };
    await sleep(1000);
  }
  return { hit: null, messages: seen };
};

const backendPollCode = async (cfg, sessionId, digits, timeout) => {
  const found = await backendPollMessages(
    cfg,
    sessionId,
    (all) => all.map((m) => backendCode(m.text, digits)).find(Boolean),
    timeout
  );
  return found.hit || "";
};

const backendButtonLabel = (button) => {
  if (typeof button === "string") return button;
  if (!button || typeof button !== "object") return "";
  return String(button.text || button.label || button.title || button.name || "");
};

const backendButtonSeen = (messages, label) => {
  const wanted = String(label || "").toLowerCase();
  return (messages || []).some((message) =>
    (message.buttons || []).some((row) =>
      (Array.isArray(row) ? row : [row]).some((button) =>
        backendButtonLabel(button).toLowerCase().includes(wanted)
      )
    )
  );
};

const backendClick = async (cfg, sessionId, label, wait, optional = true, opts = {}) => {
  cfg.sessionId = sessionId;
  const flow = await backendRunWithRetry(cfg, () => Bridge.click(cfg, label, wait, optional));
  if (flow && flow.next_cursor != null) await backendSetCursor(flow.next_cursor, cfg.cursorKey);
  if (flow && (!flow.steps || !flow.steps.length)) {
    flow.steps = [{
      action: "click",
      label,
      status: flow.status === "skipped" ? "skipped" : "done",
      message: flow.reply || null,
      codes: [],
    }];
  }
  const step = flow && flow.steps && flow.steps[0];
  if (step && step.status === "skipped" && !opts.fuzzy) {
    // Menu labels change (emoji, prices, suffixes). Find the real button by
    // the stable words in the requested label and retry once.
    const words = String(label || "").split(/[^a-z0-9]+/i)
      .filter((word) => word.length >= 3 && !/^\d+$/.test(word)).slice(0, 4);
    if (words.length) {
      const re = new RegExp(words.map((word) =>
        word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")
      ).join(".*"), "i");
      const found = await backendScanSession(
        cfg, sessionId,
        (messages) => backendFindButton(messages, re),
        2500
      );
      if (found.hit) {
        pushLog("backend click: menu fallback '" + found.hit.label + "' for '" + label + "'");
        return await backendClick(cfg, sessionId, found.hit.label, wait, optional, { ...opts, fuzzy: true });
      }
    }
  }
  return flow;
};

const backendClickWhenReady = async (cfg, sessionId, label, wait, timeout, opts = {}) => {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const flow = await backendClick(cfg, sessionId, label, wait, true, opts);
    const step = flow && flow.steps && flow.steps[0];
    if (step && step.status !== "skipped") return flow;
    const seen = await backendPollMessages(
      cfg,
      sessionId,
      (all) => backendButtonSeen(all, label),
      3000
    );
    if (seen.hit) continue;
    await sleep(1000);
  }
  return null;
};

const backendFindButton = (messages, re) => {
  for (const message of messages || []) {
    for (const row of message.buttons || []) {
      for (const button of (Array.isArray(row) ? row : [row])) {
        const label = backendButtonLabel(button).trim();
        if (label && re.test(label)) return { label, message };
      }
    }
  }
  return null;
};

const backendScanSession = async (cfg, sessionId, predicate, timeout) => {
  const deadline = Date.now() + timeout;
  let seenCount = 0;
  while (Date.now() < deadline) {
    const data = await backendMessages(cfg, sessionId, 0).catch(() => null);
    const messages = (data && data.messages) || [];
    if (messages.length > seenCount) {
      for (const message of messages.slice(seenCount)) {
        if (await backendWaitRateLimit(message && message.text)) break;
      }
      seenCount = messages.length;
    }
    const hit = predicate ? predicate(messages) : null;
    if (hit) {
      if (data && data.next_cursor != null) await backendSetCursor(data.next_cursor, cfg.cursorKey);
      return { hit, messages };
    }
    await sleep(1000);
  }
  return { hit: null, messages: [] };
};

/** Click a bot button by its real label, including emoji prefixes. */
const backendClickMatching = async (cfg, sessionId, re, fallback, wait, timeout) => {
  const found = await backendScanSession(
    cfg,
    sessionId,
    (messages) => backendFindButton(messages, re),
    Math.min(timeout, 3000)
  );
  const label = found.hit ? found.hit.label : fallback;
  if (found.hit) pushLog("backend click: using actual button " + label);
  return await backendClickWhenReady(cfg, sessionId, label, wait, timeout);
};

const IG_COOKIE_ORDER = [
  "datr", "ig_did", "ps_l", "ps_n", "mid", "csrftoken",
  "ds_user_id", "sessionid", "wd", "rur",
];

const backendInstagramCookie = async () => {
  const cookies = await chrome.cookies.getAll({ domain: ".instagram.com" }).catch(() => []);
  const byName = new Map();
  for (const cookie of cookies || []) {
    if (!cookie || !cookie.name || cookie.value == null) continue;
    const domain = String(cookie.domain || "");
    if (!/^(\.)?(www\.)?instagram\.com$/.test(domain)) continue;
    const prev = byName.get(cookie.name);
    const better = !prev ||
      (cookie.domain === ".instagram.com" && prev.domain !== ".instagram.com") ||
      (cookie.domain === prev.domain &&
        (cookie.expirationDate || 0) > (prev.expirationDate || 0));
    if (better) byName.set(cookie.name, cookie);
  }
  const order = (name) => {
    const i = IG_COOKIE_ORDER.indexOf(name);
    return i === -1 ? IG_COOKIE_ORDER.length : i;
  };
  const list = [...byName.values()].sort(
    (a, b) => order(a.name) - order(b.name) || a.name.localeCompare(b.name)
  );
  const text = list.map((c) => c.name + "=" + c.value).join("; ");
  if (!/(^|;\s*)sessionid=/.test(text)) {
    throw new Error("Instagram sessionid cookie is missing");
  }
  return text;
};

const backendSubmitCookie = async (cfg, sessionId, supplied) => {
  const bot = await backendBot();
  await Bridge.setTarget(cfg, bot).catch(() => null);
  let cookie = String(supplied || "").trim();
  if (!cookie || !/(^|;\s*)sessionid=/.test(cookie)) {
    cookie = await backendInstagramCookie();
  }
  if (!cookie) throw new Error("Instagram cookie is empty");
  if (!/(^|;\s*)sessionid=/.test(cookie)) {
    throw new Error("Instagram cookie has no sessionid");
  }
  const reply = await backendCommand(cfg, sessionId, cookie, 60000);
  const rejected = /please send|send the account|invalid|wrong|not valid|rejected|failed|error/i.test(reply || "");
  return {
    ok: !rejected,
    confirmed: !rejected,
    button: "Cookie sent",
    reply: reply || "Cookie sent",
    at: Date.now(),
  };
};

const backendConfirmTwoFa = async (cfg, sessionId) => {
  const bot = await backendBot();
  await Bridge.setTarget(cfg, bot).catch(() => null);
  await backendClickWhenReady(cfg, sessionId, "Ok, done", 25, 12000, { probe: false }).catch(() => null);
  const report = await backendScanSession(
    cfg,
    sessionId,
    (messages) => {
      for (const message of messages.slice().reverse()) {
        if (message.direction !== "in") continue;
        const text = String(message.text || "").trim();
        if (/task (?:is )?complete|report (?:has been )?received|payment will be credited|2fa.*(?:set|enabled)|account.*(?:verified|registered)|success/i.test(text)) {
          return text;
        }
      }
      return null;
    },
    30000
  );
  return {
    ok: true,
    confirmed: true,
    button: "2FA Set",
    reply: report.hit || "2FA submitted",
    at: Date.now(),
  };
};

const backendFinishTask = async (cfg, sessionId, opts = {}) => {
  const bot = await backendBot();
  const profile = IG_BOTS[bot] || IG_BOTS[IG_BOT_DEFAULT];
  const task = opts.task || await backendTaskMode(profile);
  if (task === "twofa" || task === "twofa+cookies") {
    const result = profile.confirm === "registered"
      ? await backendConfirmRegistration(cfg, sessionId)
      : await backendConfirmTwoFa(cfg, sessionId);
    if (!result.ok || task === "twofa") return result;
  }
  return await backendSubmitCookie(cfg, sessionId, opts.cookie);
};

const backendConfirmRegistration = async (cfg, sessionId) => {
  const found = await backendScanSession(
    cfg,
    sessionId,
    (messages) => {
      const report = messages.find((m) => /report has been received|report received/i.test(m.text || ""));
      if (report) return { kind: "text", text: String(report.text || "").trim() };
      const button = backendFindButton(messages, /account registered|confirm registration|confirm the task/i);
      if (button) return { kind: "button", label: button.label };
      const registered = messages.find((m) => /account registered/i.test(m.text || ""));
      if (registered) return { kind: "text", text: String(registered.text || "").trim() };
      const prompt = messages.find((m) =>
        /press the button to confirm registration|confirm registration or cancel|confirm the task/i.test(m.text || "")
      );
      return prompt ? { kind: "prompt", text: String(prompt.text || "").trim() } : null;
    },
    45000
  );
  if (!found.hit) return { ok: false, error: "Bot did not show Account registered" };
  if (found.hit.kind === "text") {
    return { ok: true, confirmed: true, reply: found.hit.text, at: Date.now() };
  }

  // Do not send 💰 Balance here: the bot is waiting for this button, and a probe
  // can be treated as another command and cancel the pending registration.
  let label = found.hit.kind === "button" ? found.hit.label : "";
  let flow = null;
  if (!label) {
    for (const candidate of ["✅ Account registered", "Account registered", "Confirm registration", "Confirm the task"]) {
      const attempt = await backendClickWhenReady(cfg, sessionId, candidate, 30, 15000, { probe: false });
      const step = attempt && attempt.steps && attempt.steps[0];
      if (attempt && (!step || step.status !== "skipped")) {
        label = candidate;
        flow = attempt;
        break;
      }
    }
  }
  if (!label) return { ok: false, error: "Bot confirmation button was not found" };
  if (!flow) flow = await backendClickWhenReady(cfg, sessionId, label, 30, 30000, { probe: false });
  if (!flow) return { ok: false, error: "Bot button was not clickable: " + label };
  const report = await backendScanSession(
    cfg,
    sessionId,
    (messages) => {
      const hit = messages.find((m) => /report has been received|report received/i.test(m.text || ""));
      return hit ? String(hit.text || "").trim() : null;
    },
    45000
  );
  return {
    ok: true,
    confirmed: true,
    button: label,
    reply: report.hit || "Account registered",
    at: Date.now(),
  };
};

const backendFindAccount = async (cfg, sessionId, timeout) => {
  const data = await backendMessages(cfg, sessionId, 0).catch(() => null);
  for (const message of (data && data.messages) || []) {
    const account = backendParseAccount(message.text);
    if (account.username && account.password) {
      await backendSetCursor((data && data.next_cursor) || 0, cfg.cursorKey);
      return account;
    }
  }
  const found = await backendPollMessages(
    cfg,
    sessionId,
    (all) => all.some((message) => {
      const account = backendParseAccount(message.text);
      return account.username && account.password;
    }),
    timeout
  );
  for (const message of found.messages) {
    const account = backendParseAccount(message.text);
    if (account.username && account.password) return account;
  }
  return null;
};

const BACKEND_STATE_KEYS = [
  "ig_backend_session", "ig_backend_cursor", "ig_backend_assist", "ig_backend_account",
  "ig_backend_last", "ig_backend_probe", "ig_backend_restarts",
  "ig_backend_mail", "ig_backend_cookie_only", "ig_backend_task", "ig_backend_send_cookie",
  "ig_backend_twofa_bot", "ig_backend_number", "ig_backend_number_country", "ig_backend_number_bot",
  "ig_sms_cursor",
  "ig_mail_inbox", "ig_create_state", "ig_signup_email", "ig_signup_mobile", "ig_signup_use_mobile",
  "ig_signup_name", "ig_signup_user", "ig_signup_pass", "ig_signup_auto",
  "ig_username", "ig_password",
];

const backendClearState = async () => {
  try { await chrome.storage.local.remove(BACKEND_STATE_KEYS); } catch (e) {}
};

const backendWipeTabs = async (opts = {}) => {
  try {
    const tabs = await chrome.tabs.query({
      url: [
        "https://www.instagram.com/*",
        "https://instagram.com/*",
        "https://accountscenter.instagram.com/*",
      ],
    });
    await Promise.all((tabs || []).map((tab) =>
      chrome.tabs.sendMessage(tab.id, {
        action: "backendWipe",
        keepCookies: !!opts.keepCookies,
      }).catch(() => {})
    ));
  } catch (e) {}
};

const backendClearSiteData = async (opts = {}) => {
  try {
    await chrome.browsingData.remove(
      {
        origins: [
          "https://www.instagram.com",
          "https://instagram.com",
          "https://accountscenter.instagram.com",
        ],
      },
      {
        cookies: !opts.keepCookies,
        fileSystems: true,
        indexedDB: true,
        localStorage: true,
        webSQL: true,
      }
    );
    pushLog(
      opts.keepCookies
        ? "cleared Instagram site storage (cookies and render cache kept)"
        : "cleared Instagram cookies and site storage (render cache kept)"
    );
  } catch (e) {
    pushLog("browsingData clear failed: " + (e.message || e));
  }
};

const backendClearCookies = async () => {
  const seen = new Set();
  for (const url of [
    "https://www.instagram.com/",
    "https://instagram.com/",
    "https://accountscenter.instagram.com/",
  ]) {
    let cookies = [];
    try { cookies = await chrome.cookies.getAll({ url }); } catch (e) { cookies = []; }
    for (const cookie of cookies || []) {
      const host = String(cookie.domain || "").replace(/^\./, "");
      const key = host + "|" + cookie.path + "|" + cookie.name;
      if (!host || seen.has(key)) continue;
      seen.add(key);
      try {
        await chrome.cookies.remove({
          url: `https://${host}${cookie.path || "/"}`,
          name: cookie.name,
        });
      } catch (e) {}
    }
  }
};

const backendStopSession = async (cfg) => {
  if (!cfg || !cfg.sessionId) return null;
  try {
    return await Bridge.stop(cfg);
  } catch (e) {
    return null;
  }
};

const stopInstagramTab = async () => {
  try {
    const tabs = await chrome.tabs.query({ url: ["https://www.instagram.com/*", "https://instagram.com/*"] });
    await Promise.all((tabs || []).map((tab) =>
      chrome.tabs.sendMessage(tab.id, { action: "backendForceStop", keepCookies: true }).catch(() => {})
    ));
  } catch (e) {}
};

const stopFacebookTab = async () => {
  try {
    const tabs = await chrome.tabs.query({
      url: ["https://www.facebook.com/*", "https://facebook.com/*", "https://m.facebook.com/*"],
    });
    await Promise.all((tabs || []).map((tab) =>
      chrome.tabs.sendMessage(tab.id, { action: "fbStop" }).catch(() => {})
    ));
  } catch (e) {}
};

const backendStopAllSessions = async (cfg) => {
  try {
    const reset = await Bridge.resetAll(cfg);
    if (reset.ok) {
      await chrome.storage.local.remove([
        "ig_backend_session", "ig_backend_cursor", "fb_session", "fb_cursor",
      ]).catch(() => {});
      return ["all"];
    }
    return await Bridge.stopAll(cfg);
  } catch (e) {
    return [];
  }
};

const backendStopStoredSession = async ({ sessionKey, cursorKey, user, flow }) => {
  const stored = await chrome.storage.local.get([sessionKey]).catch(() => ({}));
  const sessionId = String(stored[sessionKey] || "");
  if (!sessionId) return null;
  const cfg = await Bridge.config({ user, flow, sessionKey, cursorKey });
  cfg.sessionId = sessionId;
  try {
    return await Bridge.stop(cfg);
  } catch (e) {
    return null;
  }
};

const backendStopOtherFlow = async (flow) => {
  if (flow === "IG") {
    return backendStopStoredSession({
      sessionKey: "fb_session", cursorKey: "fb_cursor", user: "fb-extension", flow: "FB",
    });
  }
  return backendStopStoredSession({
    sessionKey: "ig_backend_session", cursorKey: "ig_backend_cursor", user: "ig-extension", flow: "IG",
  });
};

const backendForce = async (opts = {}) => {
  const cfg = await backendConfig();
  let reply = "";
  let error = "";
  if (cfg.sessionId) {
    const returned = await backendCancelBotFlow(cfg, cfg.sessionId, 8000);
    reply = returned.reply;
    error = returned.error;
  }
  await backendStopAllSessions(cfg);
  await igClearAllMobileUA();
  await backendWipeTabs(opts);
  if (!opts.keepCookies) await backendClearCookies();
  await backendClearSiteData(opts);
  await backendClearState();
  const result = {
    ok: true,
    forced: true,
    completed: false,
    status: "forced",
    message: reply || "Sent ❌ Cancel to the bot.",
    error,
    at: Date.now(),
  };
  try {
    await chrome.storage.local.set({
      ig_backend_last: result,
      ig_backend_probe: { ok: true, command: BACKEND_FORCE_COMMANDS[0], reply, at: Date.now() },
    });
  } catch (e) {}
  chrome.runtime.sendMessage({ action: "ig.backend.updated", state: result }).catch(() => {});
  const tabs = await chrome.tabs.query({
    url: [
      "https://www.instagram.com/*",
      "https://instagram.com/*",
      "https://accountscenter.instagram.com/*",
    ],
  }).catch(() => []);
  for (const tab of tabs || []) {
    if (!tab.id) continue;
    await chrome.tabs.sendMessage(tab.id, {
      action: "backendForceStop",
      keepCookies: !!opts.keepCookies,
    }).catch(() => {});
  }
  return result;
};

const backendResetForRetry = async () => {
  const cfg = await backendConfig();
  if (cfg.sessionId) {
    await backendCancelBotFlow(cfg, cfg.sessionId, 5000);
  }
  await backendStopAllSessions(cfg);
  await Promise.all([backendWipeTabs(), backendClearCookies(), backendClearSiteData()]);
  await backendClearState();
};

const instagramSignupUrl = async (useMobile = false) =>
  useMobile
    ? "https://www.instagram.com/accounts/signup/phone/"
    : "https://www.instagram.com/accounts/signup/email/";

const ensureInstagramTab = async (useMobile = false) => {
  const signupUrl = await instagramSignupUrl(useMobile);
  const tabs = await chrome.tabs.query({ url: "https://www.instagram.com/*" });
  let tab = (tabs || []).find((item) => item.id) || null;
  if (!tab) {
    tab = await chrome.tabs.create({ url: signupUrl, active: true });
  } else {
    // Open the signup page directly so a cleared tab cannot stop on the
    // Instagram main page.
    try {
      tab = await chrome.tabs.update(tab.id, { url: signupUrl, active: true });
    } catch (e) {
      tab = await chrome.tabs.create({ url: signupUrl, active: true });
    }
  }
  if (!tab || !tab.id) throw new Error("Could not open an Instagram tab");
  if (useMobile) {
    if (!igUaRules.has(tab.id)) {
      await igSetMobileUA(tab.id);
      // The first document was requested before the session rule existed.
      try { await chrome.tabs.reload(tab.id); } catch (e) {}
      await sleep(700);
    }
    await igInjectMobileUA(tab.id);
  } else {
    await igClearMobileUA(tab.id);
  }
  return tab;
};

const sendBackendCreate = async (tabId, account, restarts = 0, opts = {}) => {
  let last = "";
  for (let i = 0; i < 80; i++) {
    try {
      const response = await chrome.tabs.sendMessage(tabId, {
        action: "backendCreate", account, restarts,
        mail: !!opts.mail, cookieOnly: !!opts.cookieOnly,
        useMobile: !!opts.useMobile,
        mobile: opts.mobile || account.mobile || "",
        task: opts.task || "",
        sendCookie: !!opts.sendCookie,
        twofaBot: !!opts.twofaBot,
      });
      if (response && response.ok) return response;
      last = (response && response.error) || "";
    } catch (e) {
      last = e.message || String(e);
    }
    await sleep(500);
  }
  throw new Error("Instagram tab is not ready: " + (last || "no content script"));
};

const backendPresetOnce = async (restarts = 0) => {
  const cfg = await backendConfig();
  if (!cfg.key) throw new Error("Backend X-Key is not configured.");
  await stopFacebookTab();
  const stale = await backendStopAllSessions(cfg);
  const other = await backendStopOtherFlow("IG");
  if (stale.length) pushLog("backend preset: stopped stale sessions " + stale.join(", "));
  if (other) pushLog("backend preset: stopped the Facebook bridge session");
  const bot = await backendBot();
  const profile = IG_BOTS[bot];
  const task = await backendTaskMode(profile);
  const sendCookie = backendSendCookie(profile, task);
  const target = await Bridge.setTarget(cfg, bot);
  if (target.ok) pushLog("backend preset: target bot @" + target.target);
  cfg.sessionId = "";
  const sessionId = await Bridge.ensureSession(cfg);
  await Bridge.registerTemplates(cfg);
  if (stale.length) await backendCancelBotFlow(cfg, sessionId, 5000).catch(() => {});
  await chrome.storage.local.set({
    ig_backend_session: sessionId,
    ig_backend_cursor: 0,
    ig_backend_assist: false,
  });
  pushLog("backend preset: session " + sessionId);
  // Always open the bot's main menu, even if an older saved template is used.
  await Bridge.send(cfg, { msg: "/start", type: "text", wait: 15 }).catch((e) => {
    pushLog("backend preset: /start failed: " + (e.message || e));
  });
  await Bridge.installTemplates(globalThis.BRIDGE_TEMPLATES || {}).catch(() => {});

  const nav = await Bridge.runTemplate(cfg, "ig.nav." + bot, { twofa_key: cfg.twofa });
  await backendSetCursor((nav && nav.next_cursor) || 0, cfg.cursorKey);
  const account = backendAccountFromFlow(nav) || await backendFindAccount(cfg, sessionId, 120000);
  if (!account || !account.username || !account.password) {
    throw new Error("Bot did not send account details (Name/Login/Password)");
  }
  account.fullName = account.fullName || "Alex Morgan";

  if (profile.defaultPhone) {
    const number = await backendGetInstagramNumber(cfg, sessionId);
    account.mobile = number.phone;
    account.phone = number.phone;
    account.country = number.country;
    pushLog("backend preset: default phone signup " + number.phone + " (" + number.country + ")");
  } else if (profile.autoMail) {
    await chrome.storage.local.set({ ig_mail_provider: "instatempmail" });
    const existing = await getBox();
    if (restarts > 0 && existing && existing.email) {
      account.email = existing.email;
      pushLog("backend preset: reusing mailbox " + account.email);
    } else {
      const box = await createMailbox("instatempmail");
      account.email = box.email;
      pushLog("backend preset: " + bot + " mailbox " + box.email);
    }
  }
  if (!account.email && !account.mobile) {
    throw new Error("Bot did not send an email or mobile number");
  }

  await chrome.storage.local.set({
    ig_backend_assist: true,
    ig_backend_account: account,
    ig_backend_bot: bot,
    ig_backend_task: task,
    ig_backend_send_cookie: sendCookie,
    ig_backend_twofa_bot: !!profile.twofaBot,
    ig_backend_mail: !!profile.autoMail,
    ig_backend_cookie_only: task === "cookies",
    ig_signup_email: account.email || "",
    ig_signup_mobile: account.mobile || "",
    ig_signup_use_mobile: !!account.mobile,
    ig_signup_name: account.fullName,
    ig_signup_user: account.username,
    ig_signup_pass: account.password,
    ig_signup_auto: !!profile.autoMail,
  });
  await chrome.storage.local.set({
    ig_wall_mode: "pause",
    ig_desktop_mode: !account.mobile,
  });

  const tab = await ensureInstagramTab(!!account.mobile);
  try {
    await sendBackendCreate(tab.id, account, restarts, {
      mail: profile.autoMail,
      cookieOnly: task === "cookies",
      useMobile: !!account.mobile,
      mobile: account.mobile || "",
      task,
      sendCookie,
      twofaBot: !!profile.twofaBot,
    });
  } catch (e) {
    await chrome.storage.local.set({ ig_backend_assist: false });
    throw e;
  }

  const result = {
    ok: true,
    started: true,
    completed: false,
    sessionId,
    account,
    status: "started",
    at: Date.now(),
  };
  await chrome.storage.local.set({ ig_backend_last: result });
  chrome.runtime.sendMessage({ action: "ig.backend.updated", state: result }).catch(() => {});
  return result;
};

const backendPreset = async (opts = {}) => {
  let last = null;
  for (let attempt = 1; attempt <= 5; attempt++) {
    try {
      return await backendPresetOnce(opts.restarts || 0);
    } catch (e) {
      last = e;
      const msg = e && (e.message || String(e)) || "unknown";
      const busy = backendBusyText(msg);
      const known = busy ||
        /Bot did not send account details|Instagram tab is not ready|Backend returned no session id/i.test(msg);
      pushLog("backend preset attempt " + attempt + " failed: " + msg);
      if (busy) {
        const cfg = await backendConfig();
        if (cfg.sessionId) await backendCancelBotFlow(cfg, cfg.sessionId, 5000).catch(() => {});
        await backendStopAllSessions(cfg);
        await backendStopOtherFlow("IG");
        await chrome.storage.local.remove(["ig_backend_session", "ig_backend_cursor"]).catch(() => {});
        await sleep(2000);
      } else if (!known) {
        pushLog("backend preset: unknown error — clearing session, cookies and state");
        await backendResetForRetry();
      } else {
        await backendStopSession(await backendConfig());
      }
      await sleep(1500);
    }
  }
  throw last;
};

const backendRestart = async (reason, opts = {}) => {
  const stored = await chrome.storage.local.get(["ig_backend_restarts"]).catch(() => ({}));
  let count = Number(stored.ig_backend_restarts) || 0;
  if (count >= 20) {
    pushLog("backend restart limit reached (20) — resetting the counter");
    count = 0;
  }
  pushLog("backend restart " + (count + 1) + "/20: " + (reason || "unknown error"));
  await backendForce(opts);
  await sleep(700);
  await chrome.storage.local.set({ ig_backend_restarts: count + 1 });
  const result = await backendPreset({ restarts: count + 1 });
  // A successful restart starts a fresh account, so the next wall gets a new budget.
  await chrome.storage.local.set({ ig_backend_restarts: 0 });
  return { ...result, restarted: true, restarts: count + 1, reason: reason || "" };
};

const backendDetachTabs = async () => {
  try {
    const tabs = await chrome.tabs.query({
      url: [
        "https://www.instagram.com/*",
        "https://instagram.com/*",
        "https://accountscenter.instagram.com/*",
      ],
    });
    await Promise.all((tabs || []).map((tab) =>
      chrome.tabs.sendMessage(tab.id, { action: "backendDetach" }).catch(() => {})
    ));
  } catch (e) {}
};

const backendNextAccount = async () => {
  const stored = await chrome.storage.local.get(["ig_backend_loop"]).catch(() => ({}));
  if (stored.ig_backend_loop === false) throw new Error("Backend loop is off");
  const cfg = await backendConfig();
  if (cfg.sessionId) {
    // Return the bot to its menu before requesting the next account details.
    await sleep(3000);
    await backendCancelBotFlow(cfg, cfg.sessionId, 5000);
  }
  await backendStopAllSessions(cfg);
  await igClearAllMobileUA();
  await Promise.all([backendWipeTabs(), backendClearCookies(), backendClearSiteData(), backendDetachTabs()]);
  await backendClearState();
  await chrome.storage.local.set({ ig_backend_restarts: 0 });
  await sleep(1500);
  const result = await backendPreset({ restarts: 0 });
  return { ...result, looped: true, at: Date.now() };
};

const backendStop = async () => {
  const cfg = await backendConfig();
  if (!cfg.key) throw new Error("Set the backend X-Key in the popup first.");
  if (!cfg.sessionId) throw new Error("No backend session to stop.");
  const data = await Bridge.stop(cfg);
  await igClearAllMobileUA();
  try { await chrome.storage.local.set({ ig_backend_assist: false }); } catch (e) {}
  return { ok: true, sessionId: cfg.sessionId, message: (data && data.message) || "stopped" };
};

/* ------------------------------------------------------------------ *
 *  Facebook task flow (details: EasyIncomeX0Bot; optional number: EARNOTPPANELBOT)
 * ------------------------------------------------------------------ */

const FB_TARGET_BOT = "EasyIncomeX0Bot";
const FB_NUMBER_BOT = "EARNOTPPANELBOT";
const FB_NUMBER_COUNTRY = "United V1";
const FB_CONTACT_KEY = "fb_contact_mode";
const FB_NUMBER_BOT_KEY = "fb_number_bot";
const FB_SIGNUP_URL = "https://www.facebook.com/reg/";
const FB_TWOFA_URL = "https://www.facebook.com/security/2fac/setup/intro/";
const FB_TASK_LABELS = {
  cookies: "0 fnd cookies | 4.50 ৳",
  twofa: "0 fnd 2fa+cookies | 5.50 ৳",
};
const FB_KEYS = [
  "fb_session", "fb_cursor", "fb_account", "fb_last", "fb_mail",
  "fb_uid", "fb_cookie", "fb_started_at", "fb_2fa_secret", "fb_2fa", "fb_number",
];

const fbConfig = async () => {
  const cfg = await Bridge.config({
    user: BACKEND_CLIENT_ID,
    flow: "FB",
    sessionKey: "fb_session",
    cursorKey: "fb_cursor",
  });
  return cfg;
};

const fbBroadcast = (state) => {
  chrome.runtime.sendMessage({ action: "fb.updated", state }).catch(() => {});
};

const fbSaveLast = async (state) => {
  const stored = await chrome.storage.local.get(["fb_last", "fb_account", "fb_task"]).catch(() => ({}));
  const prev = stored.fb_last || {};
  if (prev.completed && state.completed !== true && !state.forced) return prev;
  const taskAccount = stored.fb_account || (stored.fb_task && stored.fb_task.account) || null;
  const next = { ...prev, ...state, account: state.account || prev.account || taskAccount || undefined };
  await chrome.storage.local.set({ fb_last: next });
  fbBroadcast(next);
  return next;
};

const fbStoredAccount = async () => {
  const stored = await chrome.storage.local.get(["fb_account", "fb_task"]).catch(() => ({}));
  return stored.fb_account || (stored.fb_task && stored.fb_task.account) || null;
};

const fbParseAccount = (text) => {
  const pick = (re) => {
    const m = String(text || "").match(re);
    return m ? String(m[1]).replace(/\s+/g, " ").trim() : "";
  };
  return {
    firstName: pick(/First name:\s*([^\n]+)/i),
    lastName: pick(/Last name:\s*([^\n]+)/i),
    password: pick(/Password:\s*([^\s\n]+)/i),
  };
};

const fbAccountFromFlow = (flow) => {
  const texts = [];
  for (const step of (flow && flow.steps) || []) {
    if (step.message && step.message.text) texts.push(step.message.text);
  }
  for (const message of (flow && flow.messages) || []) {
    if (message.text) texts.push(message.text);
  }
  for (const text of texts) {
    const account = fbParseAccount(text);
    if (account.firstName && account.password) return account;
  }
  return null;
};

const fbFindAccount = async (cfg, sessionId, timeout) => {
  const data = await backendMessages(cfg, sessionId, 0).catch(() => null);
  for (const message of (data && data.messages) || []) {
    const account = fbParseAccount(message.text);
    if (account.firstName && account.password) {
      await backendSetCursor((data && data.next_cursor) || 0, cfg.cursorKey);
      return account;
    }
  }
  const found = await backendPollMessages(
    cfg,
    sessionId,
    (all) => all.some((message) => {
      const account = fbParseAccount(message.text);
      return account.firstName && account.password;
    }),
    timeout
  );
  for (const message of found.messages) {
    const account = fbParseAccount(message.text);
    if (account.firstName && account.password) return account;
  }
  return null;
};

const fbRandomPassword = () =>
  "Fb" + Math.random().toString(36).slice(2, 10) + "Aa1!";

const fbContactMode = async () => {
  const stored = await chrome.storage.local.get([FB_CONTACT_KEY]).catch(() => ({}));
  return stored[FB_CONTACT_KEY] === "mail" ? "mail" : "number";
};

const fbNumberBot = async () => {
  const stored = await chrome.storage.local.get([FB_NUMBER_BOT_KEY]).catch(() => ({}));
  return String(stored[FB_NUMBER_BOT_KEY] || FB_NUMBER_BOT).replace(/^@/, "");
};

const fbNumberLabel = async () => {
  const stored = await chrome.storage.local.get(["fb_number_country"]).catch(() => ({}));
  return stored.fb_number_country || FB_NUMBER_COUNTRY;
};

const fbGetNumber = async (cfg, sessionId) => {
  cfg.sessionId = sessionId;
  const menu = await Bridge.click(cfg, "GET NUMBER", 12, true);
  const country = await fbNumberLabel(cfg);
  const menuMessages = (menu && menu.messages && menu.messages.length)
    ? menu.messages : (menu && menu.reply ? [menu.reply] : []);
  let batch = { messages: menuMessages };
  let label = Bridge.findButton(batch.messages, new RegExp("^" + country.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), "i"));
  if (!label) label = Bridge.findButton(batch.messages, /^United\b/i);
  if (!label) label = Bridge.findButton(batch.messages, /^Italy\b/i);
  if (!label) throw new Error("The number bot did not show a country");
  const countryReply = await Bridge.click(cfg, label, 12, true);
  const countryMessages = (countryReply && countryReply.messages && countryReply.messages.length)
    ? countryReply.messages : (countryReply && countryReply.reply ? [countryReply.reply] : []);
  batch = { messages: countryMessages };
  const phoneLabel = Bridge.findButton(batch.messages, /\+\d{6,15}\b/);
  if (!phoneLabel) throw new Error("The number bot did not send a phone number");
  await Bridge.send(cfg, { msg: phoneLabel, type: "button", wait: 8 }).catch(() => {});
  // Labels look like "+447559500675 V3" and may include a copy icon. The
  // trailing version marker is not part of the phone number.
  const phoneMatch = phoneLabel.match(/(\+?\d{6,15})\b/);
  const phone = phoneMatch ? phoneMatch[1] : phoneLabel.replace(/\D/g, "");
  return {
    phone,
    phoneDigits: phone.replace(/\D/g, ""),
    country: label,
  };
};

const fbSmsCode = async (cfg, sessionId, timeout) => {
  // Scan from the beginning: the OTP can arrive while the number-selection
  // response is being processed, before the saved cursor moves to it.
  const found = await backendScanSession(
    cfg,
    sessionId,
    (all) => {
      for (const message of all.slice().reverse()) {
        if (message.direction !== "in") continue;
        const text = String(message.text || "").trim();
        const bare = text.match(/^\d{4,8}$/);
        if (bare) return bare[0];
        // SMS panels often send "United V3 +447... 61848" without the word
        // "code", so inspect every standalone 4-8 digit group too.
        const code = backendCode(text, 6) || backendCode(text, 5) || backendCode(text, 4);
        if (code) return code;
        for (const row of message.buttons || []) {
          for (const button of (Array.isArray(row) ? row : [row])) {
            const label = String((button && (button.text || button.label)) || button || "").trim();
            const hit = label.match(/(?:^|\D)(\d{4,8})(?!\d)/);
            if (hit) return hit[1];
          }
        }
      }
      return null;
    },
    timeout
  );
  return found.hit || "";
};

const backendGetInstagramNumber = async (cfg, sessionId) => {
  const taskBot = await backendBot();
  const numberBot = await fbNumberBot();
  const target = await Bridge.setTarget(cfg, numberBot);
  if (!target.ok) throw new Error(target.error || "Could not target the number panel bot");
  await chrome.storage.local.set({
    ig_backend_bot: taskBot,
    ig_backend_number_bot: numberBot,
  });
  await Bridge.send(cfg, { msg: "/start", type: "text", wait: 15 }).catch(() => {});
  // Record where this number's conversation starts. Old OTP messages from a
  // previous number must never be reused as the current code.
  const baseline = await backendMessages(cfg, sessionId, 0).catch(() => null);
  await chrome.storage.local.set({ ig_sms_cursor: (baseline && baseline.next_cursor) || 0 });
  const number = await fbGetNumber(cfg, sessionId);
  await chrome.storage.local.set({
    ig_backend_number: number.phone,
    ig_backend_number_country: number.country,
  });
  return number;
};

const backendPanelSmsCode = (message, phoneDigits) => {
  if (!message || message.direction !== "in") return "";
  const text = String(message.text || "").trim();
  const buttons = (message.buttons || []).flat().map((button) => backendButtonLabel(button));
  const haystack = [text].concat(buttons).join(" ");
  const panelish = /OTP|code|verification|SMS|waiting for OTP|FB OTP PANEL|☎️/i.test(haystack) ||
    (phoneDigits && haystack.replace(/\D/g, "").includes(phoneDigits));
  if (!panelish) return "";

  // Strip assigned numbers before reading a code. A panel line looks like
  // "United V1 +447408967392" followed by "🔑 103870".
  const strip = (value) => String(value || "")
    .replace(/\+?\d[\d\s()-]{8,}\d/g, " ")
    .replace(/\b\d{10,15}\b/g, " ");
  const usable = (code) => {
    const digits = String(code || "").replace(/\D/g, "");
    return digits.length >= 4 && digits.length <= 8 &&
      !(phoneDigits && phoneDigits.includes(digits));
  };

  for (const label of buttons) {
    const hit = strip(label).match(/(?:^|\D)(\d{4,8})(?!\d)/);
    if (hit && usable(hit[1])) return hit[1];
  }
  const cleaned = strip(text);
  for (const digits of [6, 5, 4]) {
    const code = backendCode(cleaned, digits);
    if (code && usable(code)) return code;
  }
  return "";
};

const backendInstagramSmsCode = async (phone, timeout = 45000) => {
  const cfg = await backendConfig();
  if (!cfg.sessionId) throw new Error("No backend session");
  const numberBot = await fbNumberBot();
  await Bridge.setTarget(cfg, numberBot).catch(() => null);
  await backendSendText(cfg, cfg.sessionId, "STATUS", 15000).catch(() => {});
  const phoneDigits = String(phone || "").replace(/\D/g, "");
  const stored = await chrome.storage.local.get(["ig_sms_cursor"]).catch(() => ({}));
  let after = Number(stored.ig_sms_cursor) || 0;
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const data = await backendMessages(cfg, cfg.sessionId, after).catch(() => null);
    const batch = (data && data.messages) || [];
    if (data && data.next_cursor != null) after = Number(data.next_cursor) || after;
    for (const message of batch.slice().reverse()) {
      const code = backendPanelSmsCode(message, phoneDigits);
      if (code) {
        await chrome.storage.local.set({ ig_sms_cursor: after });
        return code;
      }
    }
    await sleep(1000);
  }
  await chrome.storage.local.set({ ig_sms_cursor: after });
  return "";
};

const FB_MAIL_KEY = "fb_mail_provider";

const fbMailbox = async () => {
  const stored = await chrome.storage.local.get([FB_MAIL_KEY]).catch(() => ({}));
  const chosen = MAIL_PROVIDERS[stored[FB_MAIL_KEY]] && MAIL_PROVIDERS[stored[FB_MAIL_KEY]].auto
    ? stored[FB_MAIL_KEY] : "mailcx";
  const candidates = [chosen, "mailcx", "tempmail", "instatempmail"].filter(
    (id, index, list) => MAIL_PROVIDERS[id] && MAIL_PROVIDERS[id].auto && list.indexOf(id) === index
  );
  let lastError = "";
  for (const provider of candidates) {
    try {
      const box = await createMailbox(provider);
      if (box && box.email) return box;
    } catch (e) {
      lastError = e.message || String(e);
      pushLog("fb mailbox " + provider + " failed: " + lastError);
    }
  }
  throw new Error("Could not create an automatic mailbox: " + (lastError || "no provider"));
};

const ensureFacebookTab = async () => {
  const tabs = await chrome.tabs.query({
    url: [
      "https://www.facebook.com/*",
      "https://facebook.com/*",
      "https://m.facebook.com/*",
      "https://*.facebook.com/*",
      "https://accountscenter.facebook.com/*",
    ],
  }).catch(() => []);
  let tab = (tabs || []).find((item) => item.id) || null;
  if (!tab) {
    tab = await chrome.tabs.create({ url: FB_SIGNUP_URL, active: true });
  } else if (!/\/reg|\/r\.php|\/ig\/login_via\/app/i.test(String(tab.url || ""))) {
    try {
      tab = await chrome.tabs.update(tab.id, { url: FB_SIGNUP_URL, active: true });
    } catch (e) {
      tab = await chrome.tabs.create({ url: FB_SIGNUP_URL, active: true });
    }
  }
  if (!tab || !tab.id) throw new Error("Could not open a Facebook tab");
  return tab;
};

const sendFacebookCreate = async (tabId, account) => {
  let last = "";
  for (let i = 0; i < 80; i++) {
    try {
      const response = await chrome.tabs.sendMessage(tabId, { action: "fbCreate", account });
      if (response && response.ok) return response;
      last = (response && response.error) || "";
    } catch (e) {
      last = e.message || String(e);
    }
    await sleep(500);
  }
  throw new Error("Facebook tab is not ready: " + (last || "no content script"));
};

const fbSetupTwoFa = async (account) => {
  const tab = await chrome.tabs.create({ url: FB_TWOFA_URL, active: true });
  let last = "";
  try {
    const deadline = Date.now() + 180000;
    while (Date.now() < deadline) {
      try {
        const response = await chrome.tabs.sendMessage(tab.id, { action: "fb2faSetup", account });
        if (response && response.ok && response.secret) return response.secret;
        if (response && response.navigating) {
          await sleep(2500);
          continue;
        }
        if (response && response.error) last = response.error;
      } catch (e) {
        last = e.message || String(e);
      }
      await sleep(1500);
    }
  } finally {
    chrome.tabs.remove(tab.id).catch(() => {});
  }
  throw new Error("Facebook 2FA setup failed: " + (last || "timeout"));
};

const fbClearSiteData = async () => {
  try {
    await chrome.browsingData.remove(
      { origins: ["https://www.facebook.com", "https://facebook.com", "https://m.facebook.com", "https://accountscenter.facebook.com"] },
      { cookies: true, fileSystems: true, indexedDB: true, localStorage: true, webSQL: true }
    );
  } catch (e) {
    pushLog("fb browsingData clear failed: " + (e.message || e));
  }
};

const fbClearState = async () => {
  try { await chrome.storage.local.remove(FB_KEYS); } catch (e) {}
};

const fbStopSession = async (cfg) => {
  if (!cfg || !cfg.sessionId) return null;
  try {
    return await Bridge.stop(cfg);
  } catch (e) {
    return null;
  }
};

const fbPresetOnce = async (opts = {}) => {
  const cfg = await fbConfig();
  if (!cfg.key) throw new Error("Backend X-Key is not configured.");
  await stopInstagramTab();
  if (cfg.sessionId) {
    await backendCancelBotFlow(cfg, cfg.sessionId, 5000);
  }
  const stale = await backendStopAllSessions(cfg);
  const other = await backendStopOtherFlow("FB");
  if (stale.length) pushLog("fb preset: stopped stale sessions " + stale.join(", "));
  if (other) pushLog("fb preset: stopped the Instagram bridge session");
  const target = await Bridge.setTarget(cfg, FB_TARGET_BOT);
  if (target.ok) pushLog("fb preset: target details bot @" + target.target);
  await fbClearState();
  await fbClearSiteData();

  const taskKind = opts.task === "twofa" ? "twofa" : "cookies";
  const task = FB_TASK_LABELS[taskKind];
  await chrome.storage.local.set({ fb_task_type: taskKind });
  cfg.sessionId = "";
  const sessionId = await Bridge.ensureSession(cfg);
  await Bridge.registerTemplates(cfg);
  await chrome.storage.local.set({ fb_session: sessionId, fb_cursor: 0 });
  pushLog("fb preset: session " + sessionId + " (flow=FB, details=@" + FB_TARGET_BOT + ")");
  await Bridge.send(cfg, { msg: "/start", type: "text", wait: 15 }).catch((e) => {
    pushLog("fb preset: /start failed: " + (e.message || e));
  });
  await Bridge.installTemplates(globalThis.BRIDGE_TEMPLATES || {}).catch(() => {});

  const nav = await Bridge.runTemplate(cfg, "fb.nav." + taskKind, { twofa_key: cfg.twofa });
  await backendSetCursor((nav && nav.next_cursor) || 0, cfg.cursorKey);
  const details = fbAccountFromFlow(nav) || await fbFindAccount(cfg, sessionId, 60000);
  if (!details || !details.firstName || !details.password) {
    throw new Error("Bot did not send Facebook account details (First name/Last name/Password)");
  }

  const contact = await fbContactMode();
  const account = {
    firstName: details.firstName,
    lastName: details.lastName || "Smith",
    password: details.password,
    birthday: "1993-05-15",
    gender: "2",
  };
  const tabPromise = ensureFacebookTab();
  if (contact === "mail") {
    const box = await fbMailbox();
    account.email = box.email;
    await chrome.storage.local.set({
      fb_account: account,
      fb_mail: box.email,
      fb_started_at: Date.now(),
    });
  } else {
    const numberBot = await fbNumberBot();
    const numberTarget = await Bridge.setTarget(cfg, numberBot);
    if (numberTarget.ok) pushLog("fb preset: target number bot @" + numberTarget.target);
    await Bridge.send(cfg, { msg: "/start", type: "text", wait: 15 }).catch((e) => {
      pushLog("fb preset: number /start failed: " + (e.message || e));
    });
    const number = await fbGetNumber(cfg, sessionId);
    account.phone = number.phone;
    account.country = number.country;
    await chrome.storage.local.set({
      fb_account: account,
      fb_number: number.phone,
      fb_number_country: number.country,
      fb_number_bot: numberBot,
      fb_started_at: Date.now(),
    });
  }

  const tab = await tabPromise;
  await sendFacebookCreate(tab.id, account);
  return fbSaveLast({
    ok: true,
    started: true,
    completed: false,
    sessionId,
    account,
    task,
    status: "started",
    at: Date.now(),
  });
};

const fbPreset = async (opts = {}) => {
  let last = null;
  for (let attempt = 1; attempt <= 5; attempt++) {
    try {
      return await fbPresetOnce(opts);
    } catch (e) {
      last = e;
      const msg = e && (e.message || String(e)) || "unknown";
      pushLog("fb preset attempt " + attempt + "/5 failed: " + msg);
      const cfg = await fbConfig();
      if (cfg.sessionId) {
        await backendCancelBotFlow(cfg, cfg.sessionId, 5000).catch(() => {});
      }
      await backendStopAllSessions(cfg);
      await backendStopOtherFlow("FB");
      await fbClearState();
      await sleep(1000 * attempt);
    }
  }
  throw last;
};

const fbSendAndExpect = async (cfg, sessionId, text, expect, timeout = 30000) => {
  let last = "";
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const reply = await backendCommand(cfg, sessionId, text, timeout);
      if (await backendWaitRateLimit(reply)) continue;
      if (expect.test(reply)) return reply;
      last = reply || "";
      if (reply) pushLog("fb unexpected reply (attempt " + (attempt + 1) + "): " + reply.slice(0, 180));
    } catch (e) {
      last = e && (e.message || String(e)) || "";
      pushLog("fb send failed (attempt " + (attempt + 1) + "): " + last);
    }
    await sleep(1500 * (attempt + 1));
  }
  throw new Error("Bot did not answer after sending " + text.slice(0, 40) + (last ? ": " + last.slice(0, 160) : ""));
};

const fbCookieForBot = (cookie, uid) => {
  const parts = String(cookie || "")
    .split(";")
    .map((part) => part.trim())
    .filter(Boolean)
    .filter((part) => !/^c_user=/.test(part));
  if (uid) parts.push("c_user=" + uid);
  return parts.join("; ");
};

const fbFinish = async ({ uid, cookie, account: suppliedAccount, twofaSecret }) => {
  const cfg = await fbConfig();
  if (!cfg.sessionId) throw new Error("No Facebook backend session");
  if (!uid) throw new Error("Facebook UID is missing");
  if (!cookie) throw new Error("Facebook cookie is missing");

  const account = suppliedAccount || await fbStoredAccount();
  const storedTask = await chrome.storage.local.get(["fb_task_type"]).catch(() => ({}));
  const task = storedTask.fb_task_type === "twofa" ? "twofa" : "cookies";
  let secret = String(twofaSecret || "");

  const detailsTarget = await Bridge.setTarget(cfg, FB_TARGET_BOT);
  if (detailsTarget.ok) pushLog("fb finish: target details bot @" + detailsTarget.target);

  if (task === "twofa") {
    await fbSaveLast({
      ok: true, started: true, completed: false, sessionId: cfg.sessionId,
      status: "setting up 2fa", uid, account, at: Date.now(),
    });
    if (!secret) secret = await fbSetupTwoFa(account);
    await chrome.storage.local.set({ fb_2fa_secret: secret });
  }

  await fbSaveLast({
    ok: true, started: true, completed: false, sessionId: cfg.sessionId,
    status: "sending uid", uid, account, at: Date.now(),
  });
  let sendUid = null;
  for (let attempt = 0; attempt < 3 && !sendUid; attempt++) {
    sendUid = await backendClickWhenReady(cfg, cfg.sessionId, "Send UID", 25, 15000, { probe: false });
    if (!sendUid) {
      sendUid = await backendClickMatching(cfg, cfg.sessionId, /send\s*uid/i, "Send UID", 25, 15000);
    }
    if (!sendUid) await sleep(2000 * (attempt + 1));
  }
  if (!sendUid) throw new Error("Bot did not show the Send UID button");
  await fbSendAndExpect(
    cfg, cfg.sessionId, uid, task === "twofa" ? /2fa key|cookies?/i : /cookies?/i, 40000
  );

  if (task === "twofa") {
    if (!secret) throw new Error("Facebook 2FA key is missing");
    await fbSaveLast({
      ok: true, started: true, completed: false, sessionId: cfg.sessionId,
      status: "sending 2fa key", uid, account, at: Date.now(),
    });
    await fbSendAndExpect(cfg, cfg.sessionId, secret, /2fa code generated|cookies?/i, 40000);
  }

  await fbSaveLast({
    ok: true, started: true, completed: false, sessionId: cfg.sessionId,
    status: "sending cookie", uid, account, at: Date.now(),
  });
  const botCookie = fbCookieForBot(cookie, uid);
  const reply = await fbSendAndExpect(
    cfg, cfg.sessionId, botCookie,
    /ok,?\s*done|code and cookies|received|cookie.*(?:saved|accepted)|success/i,
    40000
  );

  let doneReply = "";
  if (/task is complete|under review|payment will be credited/i.test(reply)) {
    doneReply = reply.trim();
  } else {
    let flow = null;
    for (let attempt = 0; attempt < 3 && !flow; attempt++) {
      flow = await backendClickWhenReady(cfg, cfg.sessionId, "Ok, done", 25, 15000, { probe: false });
      if (!flow) flow = await backendClickMatching(cfg, cfg.sessionId, /ok,?\s*done/i, "Ok, done", 25, 10000);
      if (!flow) await sleep(1500 * (attempt + 1));
    }
    const hit = (flow && flow.messages || []).find((m) =>
      /task is complete|under review|payment will be credited/i.test(m.text || "")
    );
    if (hit) doneReply = String(hit.text || "").trim();
    if (!flow) pushLog("fb finish: no Ok, done button after cookie; checking task result");
  }
  const done = doneReply ? { hit: doneReply } : await backendScanSession(
    cfg,
    cfg.sessionId,
    (all) => {
      const hit = all.find((m) => /task is complete|under review|payment will be credited/i.test(m.text || ""));
      return hit ? String(hit.text || "").trim() : null;
    },
    45000
  );
  const message = done.hit || "Facebook task submitted";
  const result = await fbSaveLast({
    ok: true,
    completed: true,
    sessionId: cfg.sessionId,
    status: "completed",
    uid,
    account,
    message,
    at: Date.now(),
  });
  await fbStopSession(cfg);
  return result;
};

const fbCancel = async () => {
  const cfg = await fbConfig();
  await Bridge.setTarget(cfg, FB_TARGET_BOT).catch(() => null);
  let reply = "";
  if (cfg.sessionId) {
    const returned = await backendCancelBotFlow(cfg, cfg.sessionId, 6000);
    reply = returned.reply || "";
    await fbStopSession(cfg);
  }
  await fbClearState();
  return fbSaveLast({
    ok: true,
    forced: true,
    completed: false,
    status: "cancelled",
    message: reply || "Facebook task cancelled",
    at: Date.now(),
  });
};

const FB_COOKIE_NAMES = [
  "c_user", "xs", "datr", "sb", "fr", "m_pixel_ratio", "wd", "pas",
  "locale", "vpd", "fbl_st", "wl_cbv", "presence", "spin", "dpr",
];

const facebookCookies = async () => {
  const seen = new Map();
  const urls = [
    "https://www.facebook.com/",
    "https://m.facebook.com/",
    "https://facebook.com/",
    "https://accountscenter.facebook.com/",
  ];

  // getAll is unavailable in some Chromium builds; read the known names directly.
  for (const url of urls) {
    for (const name of FB_COOKIE_NAMES) {
      if (seen.has(name)) continue;
      try {
        const cookie = await chrome.cookies.get({ url, name });
        if (cookie && cookie.value) seen.set(name, cookie.value);
      } catch (e) {}
    }
  }
  for (const details of urls.map((url) => ({ url }))) {
    let cookies = [];
    try { cookies = await chrome.cookies.getAll(details); } catch (e) { cookies = []; }
    for (const cookie of cookies || []) {
      if (!cookie || !cookie.name || seen.has(cookie.name)) continue;
      seen.set(cookie.name, cookie.value);
    }
  }

  const parts = [...seen].map(([name, value]) => name + "=" + value);
  return {
    ok: true,
    cookie: parts.join("; "),
    uid: seen.get("c_user") || "",
    names: [...seen.keys()],
  };
};


/* ------------------------------------------------------------------ *
 * Facebook OTP farm
 *
 * Three independent signup windows share one number batch. The bot assigns
 * three numbers at once; each window gets one. The first OTP ends the batch:
 * the windows are reset to /reg and a new random country batch is requested.
 * No account is submitted for review.
 * ------------------------------------------------------------------ */

const FB_FARM_SIGNUP_URL = "https://www.facebook.com/reg/";
const FB_FARM_MOBILE_UA = "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";
const IG_IPHONE_UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1";
const IG_DESKTOP_UA = (typeof navigator !== "undefined" && navigator.userAgent) || "";
const igUaRules = new Map();
let igUaRuleId = 9200;

const igInjectMobileUA = async (tabId) => {
  if (!tabId || !chrome.scripting) return;
  try {
    await chrome.scripting.executeScript({
      target: { tabId },
      world: "MAIN",
      func: (ua) => {
        try { Object.defineProperty(Navigator.prototype, "userAgent", { get: () => ua, configurable: true }); } catch (e) {}
        try { Object.defineProperty(Navigator.prototype, "platform", { get: () => "iPhone", configurable: true }); } catch (e) {}
      },
      args: [IG_IPHONE_UA],
    });
  } catch (e) {}
};

const igSetMobileUA = async (tabId) => {
  if (!chrome.declarativeNetRequest || !tabId || igUaRules.has(tabId)) return;
  const ruleId = igUaRuleId++;
  igUaRules.set(tabId, ruleId);
  await igInjectMobileUA(tabId);
  try {
    await chrome.declarativeNetRequest.updateSessionRules({
      removeRuleIds: [ruleId],
      addRules: [{
        id: ruleId,
        priority: 1,
        action: {
          type: "modifyHeaders",
          requestHeaders: [{ header: "user-agent", operation: "set", value: IG_IPHONE_UA }],
        },
        condition: {
          tabIds: [tabId],
          resourceTypes: ["main_frame", "sub_frame", "xmlhttprequest"],
        },
      }],
    });
  } catch (e) {
    igUaRules.delete(tabId);
  }
};

const igClearMobileUA = async (tabId) => {
  const ruleId = igUaRules.get(tabId);
  if (!ruleId || !chrome.declarativeNetRequest) return;
  igUaRules.delete(tabId);
  try { await chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds: [ruleId] }); } catch (e) {}
  if (tabId && IG_DESKTOP_UA && chrome.scripting) {
    try {
      await chrome.scripting.executeScript({
        target: { tabId }, world: "MAIN",
        func: (ua) => {
          try { Object.defineProperty(Navigator.prototype, "userAgent", { get: () => ua, configurable: true }); } catch (e) {}
          try { Object.defineProperty(Navigator.prototype, "platform", { get: () => "", configurable: true }); } catch (e) {}
        },
        args: [IG_DESKTOP_UA],
      });
    } catch (e) {}
  }
};

const igClearAllMobileUA = async () => {
  for (const tabId of [...igUaRules.keys()]) await igClearMobileUA(tabId);
};
let fbFarmRuleId = 9100;
const fbFarmRules = new Map();
const FB_FARM_WINDOWS = 3;
const FB_FARM_OTP_MS = 240000;
const FB_FARM_RESEND_MS = 30000;
const FB_FARM_KEY = "fb_farm_last";
const FB_FARM_FIRST = [
  "Alex", "Mia", "Noah", "Sofia", "Liam", "Emma", "Ethan", "Ava",
  "Lucas", "Chloe", "Daniel", "Nora", "Oliver", "Ella", "James", "Lily",
];
const FB_FARM_LAST = [
  "Morgan", "Reed", "Bennett", "Carter", "Hayes", "Brooks", "Parker", "Cole",
  "Foster", "Sullivan", "Price", "Bailey", "Turner", "Ward", "Bell", "Ross",
];
let fbFarmState = null;
let fbFarmToken = 0;
const fbFarmSeen = new Set();

const fbFarmPick = (items) => items[Math.floor(Math.random() * items.length)];

const fbFarmAccount = () => {
  const firstName = fbFarmPick(FB_FARM_FIRST);
  const lastName = fbFarmPick(FB_FARM_LAST);
  const year = 1987 + Math.floor(Math.random() * 16);
  const month = String(1 + Math.floor(Math.random() * 12)).padStart(2, "0");
  const day = String(1 + Math.floor(Math.random() * 27)).padStart(2, "0");
  return {
    firstName,
    lastName,
    password: firstName + String(1000 + Math.floor(Math.random() * 9000)) + "!",
    birthday: year + "-" + month + "-" + day,
    gender: Math.random() < 0.5 ? "1" : "2",
  };
};

const fbFarmSnapshot = () => {
  if (!fbFarmState) return null;
  return {
    ...fbFarmState,
    windows: (fbFarmState.windows || []).map((window) => ({ ...window })),
    logs: (fbFarmState.logs || []).slice(-80),
  };
};

const fbFarmPublish = async () => {
  const state = fbFarmSnapshot();
  if (!state) return;
  await chrome.storage.local.set({ [FB_FARM_KEY]: state }).catch(() => {});
  chrome.runtime.sendMessage({ action: "fb.farm.updated", state }).catch(() => {});
};

const fbFarmLog = async (message) => {
  if (!fbFarmState) return;
  const line = new Date().toLocaleTimeString() + "  " + message;
  fbFarmState.logs = (fbFarmState.logs || []).concat(line).slice(-80);
  pushLog("[farm] " + message);
  await fbFarmPublish();
};

const fbFarmSetWindow = async (index, patch) => {
  if (!fbFarmState || !fbFarmState.windows || !fbFarmState.windows[index]) return;
  fbFarmState.windows[index] = { ...fbFarmState.windows[index], ...patch };
  await fbFarmPublish();
};

const fbFarmSetMobileUA = async (tabId) => {
  if (!chrome.declarativeNetRequest || !tabId) return;
  const ruleId = fbFarmRuleId++;
  fbFarmRules.set(tabId, ruleId);
  try {
    await chrome.declarativeNetRequest.updateSessionRules({
      removeRuleIds: [ruleId],
      addRules: [{
        id: ruleId,
        priority: 1,
        action: {
          type: "modifyHeaders",
          requestHeaders: [{ header: "user-agent", operation: "set", value: FB_FARM_MOBILE_UA }],
        },
        condition: {
          tabIds: [tabId],
          resourceTypes: ["main_frame", "sub_frame", "xmlhttprequest"],
        },
      }],
    });
  } catch (e) {}
};

const fbFarmClearMobileUA = async (tabId) => {
  const ruleId = fbFarmRules.get(tabId);
  if (!ruleId || !chrome.declarativeNetRequest) return;
  fbFarmRules.delete(tabId);
  try {
    await chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds: [ruleId] });
  } catch (e) {}
};

const fbFarmCloseWindows = async (windows) => {
  for (const window of windows || []) {
    await fbFarmClearMobileUA(window.tabId);
    try {
      if (window.windowId) await chrome.windows.remove(window.windowId);
      else if (window.tabId) await chrome.tabs.remove(window.tabId);
    } catch (e) {}
  }
};

const fbFarmOpenWindows = async () => {
  const windows = [];
  for (let index = 0; index < FB_FARM_WINDOWS; index += 1) {
    let tab = null;
    let windowId = null;
    try {
      const created = await chrome.windows.create({
        url: "about:blank",
        type: "popup",
        width: 480,
        height: 900,
        focused: index === 0,
      });
      windowId = created && created.id;
      tab = created && created.tabs && created.tabs[0];
    } catch (e) {}
    if (!tab || !tab.id) {
      tab = await chrome.tabs.create({ url: "about:blank", active: index === 0 });
      windowId = null;
    }
    if (!tab || !tab.id) throw new Error("Could not open Facebook window " + (index + 1));
    await fbFarmSetMobileUA(tab.id);
    await chrome.tabs.update(tab.id, { url: FB_FARM_SIGNUP_URL });
    windows.push({ index, tabId: tab.id, windowId, stage: "opening", message: "Opening signup" });
  }
  return windows;
};

const fbFarmSendTab = async (tabId, payload, attempts = 80) => {
  let last = "";
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      const response = await chrome.tabs.sendMessage(tabId, payload);
      if (response) return response;
    } catch (e) {
      last = e.message || String(e);
    }
    await sleep(400);
  }
  return { ok: false, error: "Facebook window is not ready: " + (last || "no content script") };
};

const fbFarmSendWithRetry = async (tabId, payload, attempts = 4) => {
  let last = null;
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    last = await fbFarmSendTab(tabId, payload);
    if (last && last.ok) return last;
    await sleep(1800);
  }
  return last || { ok: false, error: "Facebook window did not answer" };
};

const fbFarmButtons = (messages) => {
  const out = [];
  for (const message of Array.isArray(messages) ? messages : []) {
    for (const row of message.buttons || []) {
      for (const button of (Array.isArray(row) ? row : [row])) {
        const label = String((button && (button.text || button.label)) || button || "").trim();
        if (label && out.indexOf(label) < 0) out.push(label);
      }
    }
  }
  return out;
};

const fbFarmMessages = (reply) => (reply && reply.messages && reply.messages.length)
  ? reply.messages : (reply && reply.reply ? [reply.reply] : []);

const FB_FARM_COUNTRY_RE = /^(?:[^A-Za-z]*)(United|Germany|Italy|Bangladesh|Guinea|France|Spain|Netherlands|Poland|Portugal|Sweden|Norway|Denmark|Finland|Austria|Belgium|Switzerland|Ireland|Canada|Australia|India|Pakistan|Nigeria|Kenya|South Africa|Brazil|Mexico|Argentina|Turkey|Egypt|Morocco|Algeria|Tunisia|Indonesia|Philippines|Vietnam|Thailand|Malaysia|Singapore|Japan|South Korea|Yemen|Namibia)\b/i;

const fbFarmPhoneFromLabel = (label) => {
  const match = String(label || "").match(/(\+?\d[\d\s()-]{6,20})/);
  if (!match) return "";
  const digits = match[1].replace(/\D/g, "");
  return digits.length >= 7 ? "+" + digits : "";
};

const fbFarmCountryStock = (label) => {
  const match = String(label || "").match(/\((\d+)\)/);
  return match ? Number(match[1]) : 0;
};

const fbFarmCountryScore = (label) => {
  const safe = /^(United|Germany|Italy)\b/i.test(String(label || "")) ? 1000000 : 0;
  return safe + fbFarmCountryStock(label);
};

const fbFarmPhonesFromMessages = (messages) => {
  const phones = [];
  for (const label of fbFarmButtons(messages)) {
    const phone = fbFarmPhoneFromLabel(label);
    if (!phone) continue;
    if (!phones.some((item) => item.replace(/\D/g, "") === phone.replace(/\D/g, ""))) phones.push(phone);
  }
  return phones;
};

const fbFarmStatus = async (cfg, sessionId) => {
  cfg.sessionId = sessionId;
  await Bridge.send(cfg, { msg: "STATUS", type: "text", wait: 10 }).catch(() => null);
  const found = await backendScanSession(
    cfg,
    sessionId,
    (messages) => {
      for (const message of messages.slice().reverse()) {
        if (message.direction !== "in") continue;
        const text = String(message.text || "");
        if (!/OTPs? on these numbers|YOUR STATUS|waiting for OTP/i.test(text)) continue;
        const numbers = [];
        const re = /☎️?\s*(\+?\d[\d\s()-]{6,20})/g;
        let match;
        while ((match = re.exec(text))) {
          const phone = "+" + match[1].replace(/\D/g, "");
          if (!numbers.includes(phone)) numbers.push(phone);
        }
        const otp = text.match(/OTPs? on these numbers:\s*(\d+)/i);
        return { text, numbers, otpCount: otp ? Number(otp[1]) : 0 };
      }
      return null;
    },
    10000
  );
  return found.hit || { text: "", numbers: [], otpCount: 0 };
};

const fbFarmGetNumbers = async (cfg, sessionId) => {
  cfg.sessionId = sessionId;
  await Bridge.send(cfg, { msg: "/start", type: "text", wait: 10 }).catch(() => null);
  await sleep(900);
  let menu = await backendScanSession(
    cfg,
    sessionId,
    (messages) => {
      const countries = fbFarmButtons(messages).filter((label) => FB_FARM_COUNTRY_RE.test(label));
      return countries.length ? countries : null;
    },
    9000
  );
  let countries = menu.hit || [];
  if (!countries.length) {
    const fallback = await Bridge.click(cfg, "GET NUMBER", 10, true).catch(() => null);
    countries = fbFarmButtons(fbFarmMessages(fallback)).filter((label) => FB_FARM_COUNTRY_RE.test(label));
  }
  if (!countries.length) throw new Error("The number bot did not show a country menu");

  const preferred = String((await chrome.storage.local.get(["fb_farm_country"]).catch(() => ({}))).fb_farm_country || "random");
  const ranked = countries.slice().sort((a, b) => fbFarmCountryScore(b) - fbFarmCountryScore(a));
  const preferredMatches = preferred === "random"
    ? []
    : countries.filter((label) => label.toLowerCase().includes(preferred.toLowerCase()));
  let country = preferredMatches.slice().sort((a, b) => fbFarmCountryScore(b) - fbFarmCountryScore(a))[0] || ranked[0];
  if (!country || fbFarmCountryStock(country) < FB_FARM_WINDOWS) {
    const best = ranked.find((label) => fbFarmCountryStock(label) >= FB_FARM_WINDOWS);
    if (best) country = best;
  }
  if (!country) throw new Error("The number bot did not show a country with stock");
  await fbFarmLog("Country " + country + " · stock " + fbFarmCountryStock(country));

  await Bridge.click(cfg, country, 12, true);
  const numberScan = await backendScanSession(
    cfg,
    sessionId,
    (messages) => {
      const phones = fbFarmPhonesFromMessages(messages);
      return phones.length >= FB_FARM_WINDOWS ? phones : null;
    },
    15000
  );
  let numbers = numberScan.hit || [];

  const status = await fbFarmStatus(cfg, sessionId);
  if (status.numbers.length >= FB_FARM_WINDOWS) {
    numbers = status.numbers.slice(0, FB_FARM_WINDOWS);
  }
  if (numbers.length < FB_FARM_WINDOWS) {
    const last = await backendMessages(cfg, sessionId, 0).catch(() => ({ messages: [] }));
    const fallbackPhones = fbFarmPhonesFromMessages(last.messages || []);
    if (fallbackPhones.length) numbers = fallbackPhones.slice(0, FB_FARM_WINDOWS);
  }
  if (!numbers.length) throw new Error("The number bot did not send a number");
  return {
    country,
    numbers: numbers.slice(0, FB_FARM_WINDOWS),
    statusText: status.text,
    otpCount: status.otpCount,
  };
};

const fbFarmFindOtp = async (cfg, sessionId, phones) => {
  const found = await backendScanSession(
    cfg,
    sessionId,
    (messages) => {
      for (const message of messages.slice().reverse()) {
        if (message.direction !== "in") continue;
        const id = String(message.id || message.sequence || message.text || "");
        if (fbFarmSeen.has(id)) continue;
        const text = String(message.text || "").trim();
        if (/YOUR STATUS|OTPs? on these numbers|waiting for OTP/i.test(text)) continue;
        let code = "";
        const labelled = text.match(/(?:otp|code|verification|confirmation)\D*(\d{4,8})/i);
        if (labelled) code = labelled[1];
        if (!code && /^\D*(\d{4,8})\D*$/.test(text)) code = text.match(/\d{4,8}/)[0];
        if (!code) {
          for (const label of fbFarmButtons([message])) {
            const hit = label.match(/(?:🔑|otp|code|verification)\D*(\d{4,8})/i) ||
              label.match(/^\D*(\d{4,8})\D*$/);
            if (hit) { code = hit[1]; break; }
          }
        }
        if (!code) continue;
        const haystack = [text].concat(fbFarmButtons([message])).join(" ");
        const phoneMatch = haystack.match(/\+?\d{10,15}/);
        const phone = phoneMatch ? phoneMatch[0].replace(/\D/g, "") : "";
        fbFarmSeen.add(id);
        return { code, phone, id, text };
      }
      return null;
    },
    1200
  );
  return found.hit || null;
};

const fbFarmWindowForPhone = (phones, phone) => {
  if (!phone) return 0;
  const digits = String(phone).replace(/\D/g, "");
  const index = phones.findIndex((item) => {
    const assigned = String(item).replace(/\D/g, "");
    return assigned === digits || assigned.endsWith(digits) || digits.endsWith(assigned);
  });
  return index >= 0 ? index : 0;
};

const fbFarmNewBatch = async (cfg, sessionId, state, reason) => {
  if (!fbFarmState || !fbFarmState.active) return false;
  await fbFarmLog("New batch: " + reason);
  state.status = "new batch";
  state.message = "Filling names and birthdays in all three windows";
  state.batchId = (state.batchId || 0) + 1;
  state.country = "";
  state.deadline = 0;
  state.otpCount = 0;
  for (let index = 0; index < state.windows.length; index += 1) {
    state.windows[index] = {
      ...state.windows[index], account: fbFarmAccount(), phone: "", code: "",
      stage: "resetting", message: "Returning to signup",
    };
  }
  await fbFarmPublish();
  await Promise.all(state.windows.map((window) =>
    fbFarmSendTab(window.tabId, { action: "fbFarmReset" }, 3).catch(() => null)
  ));
  await sleep(1600);

  for (let index = 0; index < state.windows.length; index += 1) {
    const prepared = await fbFarmSendWithRetry(state.windows[index].tabId, {
      action: "fbFarmPrepare", index, account: state.windows[index].account,
    }, 4).catch(() => null);
    if (!prepared || !prepared.ok) {
      throw new Error("Window " + (index + 1) + " could not fill signup details: " +
        ((prepared && prepared.error) || "no answer"));
    }
    state.windows[index].stage = prepared.stage || "details";
    state.windows[index].message = "Details filled; waiting for a number";
    await fbFarmPublish();
  }

  const batch = await fbFarmGetNumbers(cfg, sessionId);
  state.country = batch.country;
  state.numbers = batch.numbers.slice(0, FB_FARM_WINDOWS);
  state.otpCount = batch.otpCount || 0;
  state.statusText = batch.statusText || "";
  await fbFarmLog("Assigned " + state.numbers.length + " numbers from " + batch.country +
    " · STATUS says " + state.otpCount + " OTP(s)");

  let usable = 0;
  for (let index = 0; index < state.windows.length; index += 1) {
    const phone = state.numbers[index];
    if (!phone) {
      state.windows[index] = {
        ...state.windows[index],
        phone: "",
        stage: "error",
        message: "No number assigned",
      };
      await fbFarmPublish();
      continue;
    }
    state.windows[index] = {
      ...state.windows[index],
      phone,
      stage: "filling",
      message: "Submitting number and password",
    };
    await fbFarmPublish();
    const result = await fbFarmSendWithRetry(state.windows[index].tabId, {
      action: "fbFarmPhone", index, phone, country: batch.country,
    }, 4).catch(() => null);
    if (!result || !result.ok) {
      const error = (result && (result.error || result.stage)) || "no answer";
      state.windows[index] = {
        ...state.windows[index],
        stage: "error",
        message: "Number failed: " + error,
      };
      await fbFarmLog("Window " + (index + 1) + " failed: " + error);
      await fbFarmPublish();
      continue;
    }
    usable += 1;
    state.windows[index].stage = result.stage || "waiting_otp";
    state.windows[index].message = "Waiting for OTP";
    await fbFarmPublish();
  }
  if (!usable) throw new Error("No window reached the confirmation-code page");
  state.startedAt = Date.now();
  state.deadline = state.startedAt + FB_FARM_OTP_MS;
  state.status = "running";
  state.message = "Waiting for the first OTP · resend every 30 seconds";
  await fbFarmLog(usable + " of " + state.windows.length + " windows are waiting for OTP");
  return true;
};

const fbFarmRun = async (token) => {
  const state = fbFarmState;
  try {
    const cfg = await fbConfig();
    if (cfg.sessionId) await backendCancelBotFlow(cfg, cfg.sessionId, 5000).catch(() => {});
    await backendStopAllSessions(cfg).catch(() => {});
    await fbClearState();
    await fbClearSiteData();
    cfg.sessionId = "";
    const sessionId = await Bridge.ensureSession(cfg);
    await Bridge.registerTemplates(cfg);
    await chrome.storage.local.set({ fb_session: sessionId, fb_cursor: 0 });
    const numberBot = await fbNumberBot();
    await Bridge.setTarget(cfg, numberBot).catch(() => null);
    await Bridge.installTemplates(globalThis.BRIDGE_TEMPLATES || {}).catch(() => {});
    if (token !== fbFarmToken || !state.active) return;

    state.windows = await fbFarmOpenWindows();
    state.status = "starting";
    await fbFarmPublish();
    let started = false;
    for (let attempt = 0; attempt < 3 && !started; attempt += 1) {
      try {
        await fbFarmNewBatch(cfg, sessionId, state, attempt ? "retry" : "initial");
        started = true;
      } catch (error) {
        state.status = "retrying";
        await fbFarmLog("Batch start retry: " + (error.message || error));
        await sleep(5000);
      }
    }
    if (!started) throw new Error("Could not start a batch after three tries");
    state.status = "running";
    await fbFarmPublish();

    let lastResend = 0;
    let lastStatusAt = Date.now();
    while (token === fbFarmToken && state.active) {
      if (Date.now() >= state.deadline) {
        try {
          const waiting = state.windows.some((window) =>
            window.stage === "waiting_otp" || window.stage === "filling"
          );
          if (waiting) {
            const status = await fbFarmStatus(cfg, sessionId).catch(() => null);
            if (status && status.otpCount > 0) {
              state.deadline = Date.now() + 60000;
              state.message = "OTP pending · waiting another 60 seconds";
              await fbFarmLog("STATUS shows " + status.otpCount + " OTP(s); keeping this batch");
              continue;
            }
          }
          state.message = waiting
            ? "No OTP in 4 minutes · requesting new numbers"
            : "No window reached the code page · requesting new numbers";
          await fbFarmNewBatch(cfg, sessionId, state, state.message);
        } catch (error) {
          state.status = "retrying";
          await fbFarmLog("Batch retry: " + (error.message || error));
          await sleep(5000);
        }
        lastResend = 0;
        continue;
      }
      const otp = await fbFarmFindOtp(cfg, sessionId, state.numbers || []);
      if (otp) {
        const index = fbFarmWindowForPhone(state.numbers || [], otp.phone);
        state.status = "otp received";
        state.message = "OTP received · resetting all three windows";
        await fbFarmSetWindow(index, {
          code: otp.code, stage: "verified", message: "OTP received; restarting all windows",
        });
        await fbFarmLog("OTP " + otp.code + " received; restarting all windows");
        await fbFarmLog("sending OTP " + otp.code + " to window " + (index + 1));
        const codeResult = await fbFarmSendTab(state.windows[index].tabId, {
          action: "fbFarmCode", code: otp.code,
        }).catch(() => null);
        if (codeResult && codeResult.ok) {
          await fbFarmLog("OTP accepted in window " + (index + 1));
        }
        await sleep(2600);
        try {
          await fbFarmNewBatch(cfg, sessionId, state, "OTP received");
        } catch (error) {
          state.status = "retrying";
          await fbFarmLog("Batch retry: " + (error.message || error));
          await sleep(5000);
        }
        lastResend = 0;
        continue;
      }
      if (Date.now() - lastResend >= FB_FARM_RESEND_MS) {
        lastResend = Date.now();
        for (const window of state.windows) {
          if (window.stage === "waiting_otp" || window.stage === "filling") {
            fbFarmSendTab(window.tabId, { action: "fbFarmResend" }).catch(() => null);
          }
        }
      }
      if (Date.now() - lastStatusAt >= 30000) {
        lastStatusAt = Date.now();
        try {
          const status = await fbFarmStatus(cfg, sessionId);
          if (status.text) {
            state.statusText = status.text;
            state.otpCount = status.otpCount || 0;
            await fbFarmLog("STATUS: " + state.otpCount + " OTP(s) on the assigned numbers");
          }
        } catch (error) {
          await fbFarmLog("STATUS check failed: " + (error.message || error));
        }
      }
      await sleep(1500);
    }
  } catch (error) {
    if (fbFarmState) {
      fbFarmState.active = false;
      fbFarmState.status = "error";
      fbFarmState.message = error.message || String(error);
      await fbFarmLog("Stopped: " + fbFarmState.message);
      await fbFarmPublish();
    }
  }
};

const fbFarmStart = async () => {
  if (fbFarmState && fbFarmState.active) await fbFarmStop();
  if (fbFarmState && fbFarmState.windows) await fbFarmCloseWindows(fbFarmState.windows);
  fbFarmToken += 1;
  const token = fbFarmToken;
  fbFarmState = {
    active: true,
    status: "starting",
    startedAt: Date.now(),
    deadline: 0,
    batchId: 0,
    country: "",
    numbers: [],
    windows: [],
    logs: [],
    message: "Opening three signup windows",
  };
  await fbFarmPublish();
  fbFarmRun(token).catch(() => {});
  return { ok: true, started: true, state: fbFarmSnapshot() };
};

const fbFarmStop = async () => {
  fbFarmToken += 1;
  if (fbFarmState) {
    fbFarmState.active = false;
    fbFarmState.status = "stopped";
    fbFarmState.message = "OTP loop stopped";
    await fbFarmCloseWindows(fbFarmState.windows);
    fbFarmState.windows = [];
    await fbFarmPublish();
  }
  try {
    const cfg = await fbConfig();
    if (cfg.sessionId) await backendCancelBotFlow(cfg, cfg.sessionId, 5000).catch(() => {});
    await backendStopAllSessions(cfg).catch(() => {});
  } catch (e) {}
  return { ok: true, stopped: true, state: fbFarmSnapshot() };
};

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || !msg.action) return false;

  /* ---------------- logging ---------------- */

  if (msg.action === "log") {
    pushLog(msg.msg);
    chrome.runtime.sendMessage({ action: "log", msg: msg.msg }).catch(() => {});
    sendResponse({ ok: true });
    return true;
  }

  if (msg.action === "getLogs") {
    sendResponse({ ok: true, logs });
    return true;
  }

  if (msg.action === "clearLogs") {
    logs.length = 0;
    sendResponse({ ok: true });
    return true;
  }

  /* ---------------- render backend preset ---------------- */

  if (msg.action === "ig.backend.preset") {
    pushLog("ig.backend.preset requested");
    (async () => {
      try {
        const cfg = await backendConfig();
        if (cfg.sessionId) {
          await backendCancelBestEffort(cfg, cfg.sessionId);
          await backendStopSession(cfg);
        }
        await Promise.all([
          backendWipeTabs(), backendClearCookies(), backendClearSiteData(), backendDetachTabs(),
        ]);
        await backendClearState();
        await chrome.storage.local.set({ ig_backend_restarts: 0 });
        const result = await backendPreset();
        await chrome.storage.local.set({ ig_backend_last: result });
        chrome.runtime.sendMessage({ action: "ig.backend.updated", state: result }).catch(() => {});
        sendResponse(result);
      } catch (e) {
        const result = { ok: false, error: e.message || String(e), at: Date.now() };
        await chrome.storage.local.set({ ig_backend_last: result });
        chrome.runtime.sendMessage({ action: "ig.backend.updated", state: result }).catch(() => {});
        sendResponse(result);
      }
    })();
    return true;
  }

  if (msg.action === "ig.backend.loop") {
    (async () => {
      try {
        const result = await backendNextAccount();
        await chrome.storage.local.set({ ig_backend_last: result });
        chrome.runtime.sendMessage({ action: "ig.backend.updated", state: result }).catch(() => {});
        sendResponse(result);
      } catch (e) {
        const result = { ok: false, error: e.message || String(e), at: Date.now() };
        await chrome.storage.local.set({ ig_backend_last: result });
        chrome.runtime.sendMessage({ action: "ig.backend.updated", state: result }).catch(() => {});
        sendResponse(result);
      }
    })();
    return true;
  }

  if (msg.action === "ig.backend.emailCode") {
    (async () => {
      try {
        const cfg = await backendConfig();
        if (!cfg.sessionId) throw new Error("No backend session");
        const started = Date.now();
        const flow = await backendClickMatching(
          cfg, cfg.sessionId, /get\s+(?:email\s+)?code\s*$/i, "Get code", 90, 90000
        );
        let code = backendFlowCode(flow, 6);
        if (!code) {
          const left = Math.max(1000, 180000 - (Date.now() - started));
          code = await backendPollCode(cfg, cfg.sessionId, 6, left);
        }
        sendResponse(code ? { ok: true, code } : { ok: false, error: "No email code from the bot" });
      } catch (e) {
        sendResponse({ ok: false, error: e.message || String(e) });
      }
    })();
    return true;
  }

  if (msg.action === "ig.backend.extraEmailCode") {
    (async () => {
      try {
        const cfg = await backendConfig();
        if (!cfg.sessionId) throw new Error("No backend session");
        // Wait up to 180 seconds for the extra 2FA email code.
        const started = Date.now();
        const flow = await backendClickMatching(
          cfg, cfg.sessionId, /get\s+extra\s+email\s+code/i, "Get extra email code", 90, 90000
        );
        const step = flow && flow.steps && flow.steps[0];
        if (!flow || (step && step.status === "skipped")) {
          sendResponse({ ok: false, skipped: true });
          return;
        }
        let code = backendFlowCode(flow, 8);
        if (!code) {
          const left = Math.max(1000, 180000 - (Date.now() - started));
          code = await backendPollCode(cfg, cfg.sessionId, 8, left);
        }
        sendResponse(code ? { ok: true, code } : { ok: false, error: "No extra email code from the bot" });
      } catch (e) {
        sendResponse({ ok: false, error: e.message || String(e) });
      }
    })();
    return true;
  }

  if (msg.action === "ig.backend.totpCode") {
    (async () => {
      try {
        const cfg = await backendConfig();
        if (!cfg.sessionId) throw new Error("No backend session");
        const secret = String(msg.secret || "").replace(/\s+/g, "");
        const raw = secret || cfg.twofa;
        const text = raw.match(/.{1,4}/g).join(" ");
        await backendSendText(cfg, cfg.sessionId, text, 45000);
        const code = await backendPollCode(cfg, cfg.sessionId, 6, 90000);
        sendResponse(code ? { ok: true, code } : { ok: false, error: "No one-time 2FA code from the bot" });
      } catch (e) {
        sendResponse({ ok: false, error: e.message || String(e) });
      }
    })();
    return true;
  }

  if (msg.action === "ig.backend.smsCode") {
    (async () => {
      try {
        const code = await backendInstagramSmsCode(msg.phone || "");
        sendResponse(code ? { ok: true, code } : { ok: false, error: "No SMS code from the number panel" });
      } catch (e) {
        sendResponse({ ok: false, error: e.message || String(e) });
      }
    })();
    return true;
  }

  if (msg.action === "ig.backend.twofaStart") {
    (async () => {
      try {
        const cfg = await backendConfig();
        if (!cfg.sessionId) throw new Error("No backend session");
        const bot = await backendBot();
        await Bridge.setTarget(cfg, bot).catch(() => null);
        const flow = await backendClickWhenReady(cfg, cfg.sessionId, "2FA Set", 25, 30000, { probe: false });
        const step = flow && flow.steps && flow.steps[0];
        sendResponse({ ok: !!flow, clicked: !!(flow && (!step || step.status !== "skipped")) });
      } catch (e) {
        sendResponse({ ok: false, error: e.message || String(e) });
      }
    })();
    return true;
  }

  if (msg.action === "ig.backend.confirm") {
    (async () => {
      try {
        const cfg = await backendConfig();
        if (!cfg.sessionId) throw new Error("No backend session");
        const result = await backendFinishTask(cfg, cfg.sessionId, {
          cookie: msg.cookie,
          cookieOnly: !!msg.cookieOnly,
          task: msg.task,
          sendCookie: !!msg.sendCookie,
          twofaSecret: msg.twofaSecret,
        });
        sendResponse(result);
      } catch (e) {
        sendResponse({ ok: false, error: e.message || String(e) });
      }
    })();
    return true;
  }

  if (msg.action === "ig.backend.stop") {
    (async () => {
      try {
        const result = await backendStop();
        sendResponse(result);
      } catch (e) {
        sendResponse({ ok: false, error: e.message || String(e) });
      }
    })();
    return true;
  }

  if (msg.action === "ig.backend.force") {
    (async () => {
      try {
        const result = await backendForce();
        sendResponse(result);
      } catch (e) {
        sendResponse({ ok: false, error: e.message || String(e) });
      }
    })();
    return true;
  }

  if (msg.action === "ig.backend.cancel" || msg.action === "ig.backend.balance") {
    (async () => {
      const command = msg.action === "ig.backend.cancel" ? BACKEND_CANCEL_COMMAND : BACKEND_BALANCE_COMMAND;
      try {
        const cfg = await backendConfig();
        if (!cfg.sessionId) throw new Error("No backend session");
        const reply = await backendCommand(cfg, cfg.sessionId, command, 12000);
        const result = { ok: true, command, reply: reply || "", at: Date.now() };
        await chrome.storage.local.set({ ig_backend_probe: result });
        chrome.runtime.sendMessage({ action: "ig.backend.probe", probe: result }).catch(() => {});
        sendResponse(result);
      } catch (e) {
        const result = { ok: false, command, error: e.message || String(e), at: Date.now() };
        try { await chrome.storage.local.set({ ig_backend_probe: result }); } catch (err) {}
        chrome.runtime.sendMessage({ action: "ig.backend.probe", probe: result }).catch(() => {});
        sendResponse(result);
      }
    })();
    return true;
  }

  if (msg.action === "ig.backend.probe") {
    (async () => {
      try {
        const cfg = await backendConfig();
        if (!cfg.sessionId) throw new Error("No backend session");
        const probe = await backendProbe(cfg, cfg.sessionId, { timeout: 6000 });
        sendResponse({ ok: true, probe });
      } catch (e) {
        sendResponse({ ok: false, error: e.message || String(e) });
      }
    })();
    return true;
  }

  if (msg.action === "ig.backend.restart") {
    (async () => {
      try {
        const result = await backendRestart(msg.reason || "unknown error", {
          keepCookies: !!msg.keepCookies,
        });
        sendResponse(result);
      } catch (e) {
        sendResponse({ ok: false, error: e.message || String(e) });
      }
    })();
    return true;
  }

  if (msg.action === "ig.backend.health") {
    (async () => {
      try {
        const cfg = await backendConfig();
        const data = await backendFetch(cfg.url, "", "/health", { timeout: 30000 });
        sendResponse({ ok: true, health: data });
      } catch (e) {
        sendResponse({ ok: false, error: e.message || String(e) });
      }
    })();
    return true;
  }

  /* ---------------- cookies ---------------- */

  if (msg.action === "ig.getCookies") {
    chrome.cookies
      .getAll({ domain: ".instagram.com" })
      .then((cookies) => sendResponse({ ok: true, cookies }))
      .catch((e) => sendResponse({ ok: false, error: e.message }));
    return true;
  }

  if (msg.action === "ig.clearCookies") {
    backendClearCookies()
      .then(() => sendResponse({ ok: true }))
      .catch((e) => sendResponse({ ok: false, error: e.message }));
    return true;
  }

  /* ---------------- mail layer ---------------- */

  if (msg.action === "ig.mail.providers") {
    sendResponse({
      ok: true,
      default: DEFAULT_PROVIDER,
      providers: Object.values(MAIL_PROVIDERS).map((p) => ({
        id: p.id, label: p.label, short: p.short, auto: p.auto, kind: p.kind,
      })),
    });
    return true;
  }

  if (msg.action === "ig.mail.state") {
    (async () => {
      try {
        const provider = await getProviderId();
        const box = await getBox();
        const r = await chrome.storage.local.get([MK.inbox]);
        sendResponse({
          ok: true,
          provider,
          auto: !!(MAIL_PROVIDERS[provider] && MAIL_PROVIDERS[provider].auto),
          email: (box && box.email) || "",
          inbox: r[MK.inbox] || null,
        });
      } catch (e) {
        sendResponse({ ok: false, error: e.message });
      }
    })();
    return true;
  }

  if (msg.action === "ig.mail.provider.set") {
    (async () => {
      try {
        const id = MAIL_PROVIDERS[msg.provider] ? msg.provider : DEFAULT_PROVIDER;
        await chrome.storage.local.set({ [MK.provider]: id });
        sendResponse({ ok: true, provider: id, auto: MAIL_PROVIDERS[id].auto });
      } catch (e) {
        sendResponse({ ok: false, error: e.message });
      }
    })();
    return true;
  }

  if (msg.action === "ig.mail.warm") {
    (async () => {
      try {
        const provider = await getProviderId();
        if (provider === "instatempmail") {
          try {
            await istPage();
          } catch (e) {
            await ensureMailTab();
          }
        }
        sendResponse({ ok: true });
      } catch (e) {
        sendResponse({ ok: false, error: e.message });
      }
    })();
    return true;
  }

  if (msg.action === "ig.mail.box.new") {
    (async () => {
      try {
        const provider = await getProviderId();
        if (provider === "custom") {
          sendResponse({ ok: false, error: "custom provider — type your own email" });
          return;
        }
        sendResponse(await createMailbox(provider));
      } catch (e) {
        sendResponse({ ok: false, error: e.message });
      }
    })();
    return true;
  }

  if (msg.action === "ig.mail.inbox.read") {
    (async () => {
      try {
        sendResponse(await readInbox());
      } catch (e) {
        sendResponse({ ok: false, error: e.message, codes: [] });
      }
    })();
    return true;
  }

  if (msg.action === "fb.mail.read") {
    (async () => {
      try {
        const stored = await chrome.storage.local.get([FB_MAIL_KEY]).catch(() => ({}));
        const provider = MAIL_PROVIDERS[stored[FB_MAIL_KEY]] && MAIL_PROVIDERS[stored[FB_MAIL_KEY]].auto
          ? stored[FB_MAIL_KEY] : "mailcx";
        sendResponse(await readInbox(provider));
      } catch (e) {
        sendResponse({ ok: false, error: e.message, codes: [] });
      }
    })();
    return true;
  }

  if (msg.action === "fb.sms.code") {
    (async () => {
      try {
        const cfg = await fbConfig();
        const stored = await chrome.storage.local.get(["fb_session", "fb_account"]).catch(() => ({}));
        cfg.sessionId = cfg.sessionId || stored.fb_session || "";
        if (!cfg.sessionId) throw new Error("No Facebook backend session");
        if (!stored.fb_account || !stored.fb_account.phone) throw new Error("No Facebook phone number");
        const numberBot = await fbNumberBot();
        const target = await Bridge.setTarget(cfg, numberBot);
        if (target.ok) pushLog("fb sms: target number bot @" + target.target);
        const total = Math.max(5000, Math.min(120000, Number(msg.timeout) || 60000));
        const first = total > 30000 ? total - 30000 : total;
        let code = await fbSmsCode(cfg, cfg.sessionId, first);
        if (!code && total > first) {
          await Bridge.clickMatching(cfg, cfg.sessionId, /otp|get code|verification/i, "OTP GROUP", 20, 15000).catch(() => null);
          code = await fbSmsCode(cfg, cfg.sessionId, total - first);
        }
        sendResponse(code ? { ok: true, code } : { ok: false, error: "No SMS code from the bot" });
      } catch (e) {
        sendResponse({ ok: false, error: e.message || String(e) });
      }
    })();
    return true;
  }

  if (msg.action === "fb.mail.warm") {
    (async () => {
      try {
        const stored = await chrome.storage.local.get([FB_MAIL_KEY]).catch(() => ({}));
        const provider = MAIL_PROVIDERS[stored[FB_MAIL_KEY]] && MAIL_PROVIDERS[stored[FB_MAIL_KEY]].auto
          ? stored[FB_MAIL_KEY] : "mailcx";
        if (provider === "instatempmail") {
          try { await istPage(); } catch (e) { await ensureMailTab(); }
        }
        sendResponse({ ok: true });
      } catch (e) {
        sendResponse({ ok: false, error: e.message });
      }
    })();
    return true;
  }

  if (msg.action === "ig.mail.code") {
    (async () => {
      try {
        const state = await readInbox();
        const codes = Array.isArray(state.codes) ? state.codes : [];
        sendResponse({ ok: true, code: codes.length ? codes[0].code : "", email: state.email || "", codes });
      } catch (e) {
        sendResponse({ ok: false, error: e.message, code: "" });
      }
    })();
    return true;
  }

  if (msg.action === "ig.mail.inbox.open") {
    (async () => {
      try {
        const provider = await getProviderId();
        if (provider === "instatempmail") {
          const tab = await ensureMailTab();
          await chrome.tabs.update(tab.id, { active: true });
          sendResponse({ ok: true });
          return;
        }
        const urls = { tempmail: "https://temp.tf/", mailtm: "https://mail.tm/", mailcx: "https://mail.cx/", custom: "" };
        const url = urls[provider];
        if (!url) { sendResponse({ ok: false, error: "nothing to open" }); return; }
        await chrome.tabs.create({ url });
        sendResponse({ ok: true });
      } catch (e) {
        sendResponse({ ok: false, error: e.message });
      }
    })();
    return true;
  }

  if (msg.action === "ig.mail.push") {
    (async () => {
      try {
        const provider = await getProviderId();
        if (provider !== "instatempmail") { sendResponse({ ok: true }); return; }
        const state = await mergeInbox({
          provider,
          email: msg.email,
          messages: msg.messages || [],
          codes: msg.codes || [],
        });
        if (msg.email) await saveBox({ provider, email: msg.email });
        chrome.runtime.sendMessage({ action: "ig.mail.updated", state }).catch(() => {});
        sendResponse({ ok: true, state });
      } catch (e) {
        sendResponse({ ok: false, error: e.message });
      }
    })();
    return true;
  }

  /* legacy temp.tf endpoints kept for compatibility */

  if (msg.action === "ig.tempEmail") {
    tempTfNew()
      .then((email) => sendResponse({ ok: !!email, email: email || "" }))
      .catch((e) => sendResponse({ ok: false, error: e.message }));
    return true;
  }

  if (msg.action === "ig.tempCheck") {
    tempTfInbox(msg.email)
      .then((items) => {
        const text = items.map((m) => [m.from, m.subject, m.text].filter(Boolean).join("\n")).join("\n---\n");
        sendResponse({ ok: true, count: items.length, text });
      })
      .catch((e) => sendResponse({ ok: false, error: e.message }));
    return true;
  }

  /* ---------------- downloads ---------------- */

  if (msg.action === "ig.download") {
    try {
      const url =
        "data:application/json;charset=utf-8," + encodeURIComponent(msg.text || "{}");
      chrome.downloads
        .download({ url, filename: msg.filename || "account.json", saveAs: false })
        .then((id) => sendResponse({ ok: true, id }))
        .catch((e) => sendResponse({ ok: false, error: e.message }));
    } catch (e) {
      sendResponse({ ok: false, error: e.message });
    }
    return true;
  }

  /* ---------------- window size ---------------- */

  if (msg.action === "ig.window.resize") {
    const windowId = sender && sender.tab && sender.tab.windowId;
    if (!windowId) {
      sendResponse({ ok: false, error: "no window for sender" });
      return true;
    }
    const size = msg.desktop
      ? { width: 1440, height: 950 }
      : { width: 480, height: 900 };
    chrome.windows.update(windowId, { ...size, state: "normal", focused: true })
      .then((win) => sendResponse({ ok: true, width: win.width, height: win.height }))
      .catch((e) => sendResponse({ ok: false, error: e.message }));
    return true;
  }

  /* ---------------- popup ---------------- */

  if (msg.action === "ig.openPopup") {
    try {
      if (chrome.action && chrome.action.openPopup) {
        chrome.action
          .openPopup()
          .then(() => sendResponse({ ok: true }))
          .catch((e) => sendResponse({ ok: false, error: e.message }));
      } else {
        sendResponse({ ok: false, error: "openPopup unsupported" });
      }
    } catch (e) {
      sendResponse({ ok: false, error: e.message });
    }
    return true;
  }

  /* ---------------- Facebook flow ---------------- */

  if (msg.action === "fbFarm.start") {
    fbFarmStart().then(sendResponse).catch((error) => sendResponse({ ok: false, error: error.message || String(error) }));
    return true;
  }

  if (msg.action === "fbFarm.stop") {
    fbFarmStop().then(sendResponse).catch((error) => sendResponse({ ok: false, error: error.message || String(error) }));
    return true;
  }

  if (msg.action === "fbFarm.status") {
    sendResponse({ ok: true, state: fbFarmSnapshot() });
    return true;
  }

  if (msg.action === "fbFarm.window") {
    if (fbFarmState) {
      const index = Number(msg.index) || 0;
      fbFarmSetWindow(index, {
        stage: msg.stage || "working",
        message: msg.message || "",
        phone: msg.phone || "",
        code: msg.code || "",
      }).catch(() => {});
    }
    sendResponse({ ok: true });
    return true;
  }

  if (msg.action === "fbFarm.log") {
    fbFarmLog(String(msg.msg || "")).catch(() => {});
    sendResponse({ ok: true });
    return true;
  }

  if (msg.action === "fb.preset") {
    (async () => {
      try {
        const result = await fbPreset({ task: msg.task });
        sendResponse(result);
      } catch (e) {
        const result = await fbSaveLast({ ok: false, error: e.message || String(e), at: Date.now() });
        sendResponse(result);
      }
    })();
    return true;
  }

  if (msg.action === "fb.clearSite") {
    fbClearSiteData()
      .then(() => sendResponse({ ok: true }))
      .catch((e) => sendResponse({ ok: false, error: e.message || String(e) }));
    return true;
  }

  if (msg.action === "fb.cancel" || msg.action === "fb.force") {
    (async () => {
      try {
        if (msg.action === "fb.force") await fbClearSiteData();
        sendResponse(await fbCancel());
      } catch (e) {
        sendResponse({ ok: false, error: e.message || String(e) });
      }
    })();
    return true;
  }

  if (msg.action === "fb.cookies") {
    facebookCookies()
      .then(sendResponse)
      .catch((e) => sendResponse({ ok: false, error: e.message || String(e) }));
    return true;
  }

  if (msg.action === "fb.progress") {
    (async () => {
      if (/waiting for code|submitting|done|cancelled|error/i.test(String(msg.status || ""))) {
            }
      const r = await chrome.storage.local.get(["fb_last"]).catch(() => ({}));
      const prev = r.fb_last || {};
      if (prev.completed || prev.forced) { sendResponse({ ok: true, ignored: true }); return; }
      const account = prev.account || await fbStoredAccount();
      await fbSaveLast({
        ...prev,
        ok: true,
        started: true,
        completed: false,
        account,
        status: msg.status || prev.status || "running",
        message: msg.message || prev.message || "",
        at: Date.now(),
      });
      sendResponse({ ok: true });
    })();
    return true;
  }

  if (msg.action === "fb.created") {
    (async () => {
      try {
              await chrome.storage.local.set({ fb_uid: msg.uid || "", fb_cookie: msg.cookie || "" });
        sendResponse(await fbFinish({ uid: msg.uid, cookie: msg.cookie, account: msg.account }));
      } catch (e) {
        const stored = await chrome.storage.local.get(["fb_account"]).catch(() => ({}));
        if (stored.fb_account && stored.fb_account.phone) {
          const result = await fbSaveLast({
            ok: true, completed: true, status: "completed",
            uid: msg.uid || "", cookie: msg.cookie || "", account: stored.fb_account,
            message: "Account created; task submission failed: " + (e.message || String(e)),
            at: Date.now(),
          });
          sendResponse(result);
          return;
        }
        const result = await fbSaveLast({
          ok: false, completed: false, status: "error",
          error: e.message || String(e), uid: msg.uid || "", at: Date.now(),
        });
        sendResponse(result);
      }
    })();
    return true;
  }

  /* ---------------- tab relay ---------------- */

  return false;
});

chrome.tabs.onRemoved.addListener((tabId) => {
  chrome.storage.local.get([MK.tab]).then((r) => {
    if (r[MK.tab] === tabId) chrome.storage.local.remove([MK.tab]);
  }).catch(() => {});
});

chrome.action.onClicked.addListener((tab) => {
  if (!tab || !tab.id) return;
  chrome.tabs.sendMessage(tab.id, { action: "status" }).catch(() => {});
});



/**
 * Instagram Account Creator - content script.
 *
 * Flow:
 *   1. Open Instagram signup and fill email, code, password, birthday, name,
 *      username and terms.
 *   2. After "I agree", stop on a bot wall; otherwise open Accounts Center 2FA.
 *   3. Turn 2FA off (if on), add a fresh authenticator key, confirm the code
 *      and download {username}.json.
 *
 * A 5-second page checker resumes the flow after reloads and runs fallback
 * actions when a page stops changing.
 *
 * The floating menu lives in a closed-off Shadow DOM so Instagram's CSS and
 * click handlers cannot break it.
 */

(() => {
  "use strict";

  if (!/(^|\.)instagram\.com$/i.test(location.hostname)) return;
  const chrome = globalThis.__igbChromeContent || globalThis.chrome;
  if (window.__igCreatorLoaded) return;
  window.__igCreatorLoaded = true;

  /* ------------------------------------------------------------------ *
   *  state
   * ------------------------------------------------------------------ */

  const STATE = {
    stop: false,
    username: "",
    password: "",
    current: null,
  };

  const BACKEND = {
    active: false,
    account: null,
    confirmed: false,
    mail: false,
    cookieOnly: false,
    task: "twofa",
    sendCookie: false,
    twofaBot: false,
  };

  const K = {
    create: "ig_create_state",
  };

  /* ------------------------------------------------------------------ *
   *  logging + tiny utils
   * ------------------------------------------------------------------ */

  let UI = null;
  const logStore = window.IGShared && window.IGShared.createLogStore
    ? window.IGShared.createLogStore(120)
    : null;
  const logLines = logStore ? logStore.lines : [];

  const log = (m) => {
    const line = new Date().toLocaleTimeString() + "  " + m;
    if (logStore) logStore.push(line);
    else {
      logLines.push(line);
      if (logLines.length > 60) logLines.shift();
    }
    try {
      chrome.runtime.sendMessage({ action: "log", msg: "[content] " + m }).catch(() => {});
    } catch (e) { /* context invalidated */ }
    if (UI && UI.renderLog) UI.renderLog(logLines.slice(-5));
  };

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => Array.from(root.querySelectorAll(sel));

  const waitFor = (sel, root = document, timeout = 25000) =>
    new Promise((resolve, reject) => {
      const start = Date.now();
      const tick = () => {
        let el = null;
        try { el = $(sel, root); } catch (e) { el = null; }
        if (el) return resolve(el);
        if (Date.now() - start > timeout) return reject(new Error("timeout waiting for " + sel));
        setTimeout(tick, 150);
      };
      tick();
    });

  /** Talk to the background service worker (content scripts cannot use
   *  chrome.cookies / chrome.downloads directly). */
  const bg = (action, payload) =>
    new Promise((resolve) => {
      try {
        chrome.runtime.sendMessage({ action, ...(payload || {}) }, (resp) => {
          if (chrome.runtime.lastError) {
            resolve({ ok: false, error: chrome.runtime.lastError.message });
            return;
          }
          resolve(resp || { ok: false, error: "no response" });
        });
      } catch (e) {
        resolve({ ok: false, error: e.message });
      }
    });

  const setWindowMode = (desktop) => bg("ig.window.resize", { desktop: !!desktop });
  const bgRetry = async (action, payload, tries = 3, delay = 4000) => {
    let last = null;
    for (let i = 0; i < tries; i++) {
      last = await bg(action, payload);
      if (last && last.ok) return last;
      if (i + 1 < tries) await new Promise((r) => setTimeout(r, delay * (i + 1)));
    }
    return last;
  };


  /* ------------------------------------------------------------------ *
   *  authenticator 2FA (TOTP)
   * ------------------------------------------------------------------ */

  const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

  const b32decode = (input) => {
    const clean = String(input || "").toUpperCase().replace(/[^A-Z2-7]/g, "");
    if (clean.length < 8) return new Uint8Array(0);
    let bits = 0;
    let value = 0;
    const out = [];
    for (const ch of clean) {
      const idx = B32.indexOf(ch);
      if (idx < 0) continue;
      value = (value << 5) | idx;
      bits += 5;
      if (bits >= 8) {
        out.push((value >>> (bits - 8)) & 0xff);
        bits -= 8;
      }
    }
    return new Uint8Array(out);
  };

  /** RFC 6238 code for the current 30s window. */
  const totpNow = async (secret, period = 30, digits = 6) => {
    const keyBytes = b32decode(secret);
    if (!keyBytes.length) return "";
    try {
      const key = await crypto.subtle.importKey(
        "raw", keyBytes, { name: "HMAC", hash: "SHA-1" }, false, ["sign"]
      );
      const counter = Math.floor(Date.now() / 1000 / period);
      const buf = new ArrayBuffer(8);
      const dv = new DataView(buf);
      dv.setUint32(0, Math.floor(counter / 2 ** 32));
      dv.setUint32(4, counter >>> 0);
      const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, buf));
      const off = sig[sig.length - 1] & 0x0f;
      const bin =
        ((sig[off] & 0x7f) << 24) | (sig[off + 1] << 16) | (sig[off + 2] << 8) | sig[off + 3];
      return String(bin % 10 ** digits).padStart(digits, "0");
    } catch (e) {
      return "";
    }
  };

  const parseOtpAuth = (value) => {
    const s = String(value || "").trim();
    if (!/^otpauth:\/\//i.test(s)) return null;
    try {
      const u = new URL(s);
      const secret = u.searchParams.get("secret") || "";
      if (!secret) return null;
      return {
        secret,
        digits: parseInt(u.searchParams.get("digits") || "6", 10) || 6,
        period: parseInt(u.searchParams.get("period") || "30", 10) || 30,
      };
    } catch (e) {
      return null;
    }
  };

  /** A stored code is a TOTP secret when it is base32 and not just 6 digits. */
  const looksLikeTotpSecret = (value) => {
    const s = String(value || "").trim();
    if (!s) return false;
    if (/^otpauth:\/\//i.test(s)) return true;
    const clean = s.replace(/[\s-]/g, "");
    return clean.length >= 16 && /^[A-Z2-7]+$/i.test(clean);
  };

  /** Human-friendly key: "JBSW Y3DP EHPK 3PXP". */
  const formatTotpKey = (value) => {
    const clean = String(value || "").toUpperCase().replace(/[^A-Z2-7]/g, "");
    return clean.replace(/(.{4})/g, "$1 ").trim();
  };

  /* ------------------------------------------------------------------ *
   *  mail service (temp inbox -> verification codes)
   * ------------------------------------------------------------------ */

  const MAIL_PROVIDERS = {
    instatempmail: { id: "instatempmail", short: "instatempmail", auto: true },
    tempmail: { id: "tempmail", short: "temp.tf", auto: true },
    mailtm: { id: "mailtm", short: "mail.tm", auto: true },
    mailcx: { id: "mailcx", short: "mail.cx", auto: true },
    custom: { id: "custom", short: "custom", auto: false },
  };

  const USED_CODES = new Set();

  const Mail = {
    provider: "custom",
    box: null,

    async init() {
      try {
        const r = await chrome.storage.local.get(["ig_mail_provider", "ig_mail_box"]);
        this.provider = MAIL_PROVIDERS[r.ig_mail_provider] ? r.ig_mail_provider : "custom";
        this.box = r.ig_mail_box || null;
      } catch (e) {
        this.provider = "custom";
      }
    },

    get auto() {
      return this.provider !== "custom";
    },

    get label() {
      return (MAIL_PROVIDERS[this.provider] || {}).short || this.provider;
    },

    get email() {
      return (this.box && this.box.email) || "";
    },

    async setProvider(id) {
      if (!MAIL_PROVIDERS[id]) return;
      this.provider = id;
      try { await chrome.storage.local.set({ ig_mail_provider: id }); } catch (e) {}
      if (id === "instatempmail") await bg("ig.mail.warm");
      const r = await chrome.storage.local.get(["ig_mail_box"]).catch(() => ({}));
      this.box = r.ig_mail_box || null;
      if (UI && UI.renderMail) UI.renderMail();
      log("mail service: " + this.label + (this.auto ? " (auto code)" : " (manual code)"));
    },

    async newBox() {
      const r = await bg("ig.mail.box.new");
      if (r && r.ok && r.email) {
        if (r.provider) this.provider = r.provider;
        this.box = { email: r.email, provider: this.provider, password: r.password || "" };
        if (UI && UI.renderMail) UI.renderMail();
        log("new " + this.label + " address: " + r.email);
        return r.email;
      }
      if (r && r.error) log("new address failed: " + r.error);
      return "";
    },

    async inbox() {
      const r = await bg("ig.mail.inbox.read");
      return r && r.ok ? r : { ok: false, codes: [], messages: [] };
    },

    async latestCode(since = 0) {
      const r = await this.inbox();
      const codes = Array.isArray(r.codes) ? r.codes : [];
      const hit = codes.find((c) => c && c.code && (!since || c.at >= since) && !USED_CODES.has(c.code));
      return hit ? hit.code : "";
    },

    /**
     * Poll the inbox until an unused code shows up.
     *
     * Codes are taken whatever their age: the mail often lands before the code
     * box is on screen, and a code that was already used is filtered out anyway.
     */
    async waitForCode(opts = {}) {
      if (!this.auto) return "";
      const since = opts.since || 0;
      const strictSince = opts.strictSince === true;
      const timeout = opts.timeout || 180000;
      const start = Date.now();
      let polls = 0;

      const pick = (codes) => {
        const list = (codes || []).filter((c) => c && c.code && !USED_CODES.has(c.code));
        const fresh = list.find((c) => !since || c.at >= since);
        return fresh || (strictSince ? null : list[0]) || null;
      };

      while (Date.now() - start < timeout) {
        polls++;
        const r = await this.inbox();
        let hit = pick(r.codes);

        if (!hit && !strictSince && Array.isArray(r.messages)) {
          const text = r.messages.map((m) => [m.subject, m.text].filter(Boolean).join("\n")).join("\n");
          const m = text.match(/\b(\d{6}|\d{8})\b/);
          if (m && !USED_CODES.has(m[1])) hit = { code: m[1] };
        }

        if (hit) {
          USED_CODES.add(hit.code);
          log("code from " + this.label + ": " + hit.code + " (poll " + polls + ")");
          return hit.code;
        }

        if (polls % 5 === 0) {
          log("no code yet in " + this.label + " (" + Math.round((Date.now() - start) / 1000) + "s)");
        }
        if (UI && UI.codeStatus) {
          UI.codeStatus("Waiting for the code in " + this.label + "… " + Math.round((Date.now() - start) / 1000) + "s");
        }
        await sleep(Date.now() - start < 30000 ? 2000 : 3500);
      }
      log("no code arrived from " + this.label);
      return "";
    },
  };

  /* ------------------------------------------------------------------ *
   *  2FA settings (auto / authenticator / email / manual)
   * ------------------------------------------------------------------ */

  const TwoFA = {
    mode: "auto",
    secret: "",
    digits: 6,
    perAccount: {},

    async init() {
      try {
        const r = await chrome.storage.local.get(["ig_2fa"]);
        const v = r.ig_2fa || {};
        this.mode = v.mode || "auto";
        this.secret = v.secret || "";
        this.digits = parseInt(v.digits || "6", 10) === 8 ? 8 : 6;
        this.perAccount = v.perAccount || {};
      } catch (e) { /* defaults */ }
    },

    async save(patch = {}) {
      Object.assign(this, patch);
      try {
        await chrome.storage.local.set({
          ig_2fa: {
            mode: this.mode,
            secret: this.secret,
            digits: this.digits,
            perAccount: this.perAccount,
          },
        });
      } catch (e) {}
    },

    /** Per-account secret wins, then the shared secret from Settings. */
    paramsFor(account) {
      const key = (account && account.username) || STATE.username;
      const raw =
        (account && account.secret) ||
        this.perAccount[key] ||
        this.perAccount["default"] ||
        this.secret ||
        "";
      return parseOtpAuth(raw) || {
        secret: String(raw).replace(/[\s-]/g, ""),
        digits: this.digits,
        period: 30,
      };
    },

    async codeFor(account) {
      const p = this.paramsFor(account);
      if (!p.secret) return "";
      return totpNow(p.secret, p.period, p.digits);
    },

    async rememberSecret(username, secret) {
      if (!username || !secret) return;
      this.perAccount[username] = secret;
      await this.save({ perAccount: this.perAccount });
    },
  };

  try {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== "local" || !changes.ig_2fa) return;
      const v = changes.ig_2fa.newValue || {};
      TwoFA.mode = v.mode || "auto";
      TwoFA.secret = v.secret || "";
      TwoFA.digits = parseInt(v.digits || "6", 10) === 8 ? 8 : 6;
      TwoFA.perAccount = v.perAccount || {};
    });
  } catch (e) { /* no storage access */ }

  /** Grab a TOTP key from the visible Instagram 2FA setup screen. */
  const findTotpSecretOnPage = () => {
    let text = "";
    let html = "";
    try { text = document.body.innerText || ""; } catch (e) {}
    try { html = document.body.innerHTML || ""; } catch (e) {}

    const link = (html.match(/otpauth:\/\/[^"'<>\s]+/i) || text.match(/otpauth:\/\/\S+/i) || [])[0];
    if (link) {
      const parsed = parseOtpAuth(link.replace(/&amp;/g, "&"));
      if (parsed) return parsed.secret;
    }

    const grouped = text.match(/\b(?:[A-Z2-7]{4}[\s-]){3,}[A-Z2-7]{4}\b/);
    if (grouped) return grouped[0].replace(/[\s-]/g, "");

    const labelled = text.match(/secret(?:\s*key)?\s*[:=]?\s*([A-Z2-7]{16,})/i);
    return labelled ? labelled[1] : "";
  };

  /** Accounts Center hides the key behind a "Can't scan it?" link on some layouts. */
  const revealTotpSecret = async () => {
    if (findTotpSecretOnPage()) return true;
    const labels = [
      "Can't scan it?",
      "Can’t scan it?",
      "Can't scan?",
      "Can’t scan?",
      "Can't scan the QR code?",
      "Can’t scan the QR code?",
      "Enter key manually",
      "Enter the key manually",
      "Show setup key",
      "Get setup key",
    ];
    for (const label of labels) {
      if (await clickText(label, 900)) {
        await sleep(1000);
        break;
      }
    }
    return !!findTotpSecretOnPage();
  };

  /** Everything known about the signed-in account, as one downloadable JSON. */
  const accountJson = async () => {
    const r = await bg("ig.getCookies");
    const cookies = (r && r.cookies) || [];
    const ls = {};
    try {
      for (let i = 0; i < localStorage.length; i++) {
        const k = localStorage.key(i);
        if (k) ls[k] = localStorage.getItem(k);
      }
    } catch (e) {}

    let meta = {};
    try {
      meta = await chrome.storage.local.get([
        "ig_username", "ig_password", "ig_signup_user", "ig_signup_pass", "ig_signup_name",
      ]);
    } catch (e) {}
    const username = CREATE.username || STATE.username || meta.ig_username || meta.ig_signup_user || "";
    const params = TwoFA.paramsFor({ username });
    const secret = params.secret || "";
    const fullName = (CREATE.fullName || meta.ig_signup_name || "").trim();
    const userId = (cookies.find((c) => c.name === "ds_user_id") || {}).value || "";

    return {
      username,
      firstName: fullName.split(" ")[0] || "",
      fullName,
      password: CREATE.password || STATE.password || meta.ig_password || meta.ig_signup_pass || "",
      email: CREATE.email || Mail.email || "",
      mobile: CREATE.mobile || "",
      userId,
      twoFactorSecret: secret,
      twoFactorDigits: params.digits || 6,
      twoFactorPeriod: params.period || 30,
      twoFactorCode: secret ? totpNow(secret, params.period, params.digits) : "",
      twoFactorEnabled: !!secret,
      savedAt: new Date().toISOString(),
      source: "Instagram Account Creator",
      cookies,
      origins: [{ origin: location.origin, localStorage: ls }],
    };
  };

  const anchorDownload = (name, text) => {
    try {
      const blob = new Blob([text], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = name;
      a.style.display = "none";
      (document.body || document.documentElement).appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => { try { URL.revokeObjectURL(url); } catch (e) {} }, 10000);
      return true;
    } catch (e) {
      log("anchor download failed: " + e.message);
      return false;
    }
  };

  /** Download `{username}.json`; returns the file name on success, "" otherwise. */
  const downloadAccountJson = async (reason) => {
    const data = await accountJson();
    if (!data.username) {
      log("account json skipped: no username yet");
      return "";
    }
    const name = String(data.username).replace(/[^\w.-]+/g, "_");
    let res = await bg("ig.download", {
      filename: name + ".json",
      text: JSON.stringify(data, null, 2),
    });
    let ok = !!(res && res.ok);
    if (!ok) {
      await sleep(1000);
      res = await bg("ig.download", {
        filename: name + ".json",
        text: JSON.stringify(data, null, 2),
      });
      ok = !!(res && res.ok);
    }
    if (!ok) ok = anchorDownload(name + ".json", JSON.stringify(data, null, 2));
    log("account json " + name + ".json" + (reason ? " (" + reason + ")" : "") + (ok ? " downloaded" : " failed" + (res && res.error ? ": " + res.error : "")));
    return ok ? name + ".json" : "";
  };

  /* ------------------------------------------------------------------ *
   *  2FA setup wizard (Accounts Center: turn off, then enable a fresh key)
   * ------------------------------------------------------------------ */

  const TWOFA_SETUP = {
    running: false, finishing: false, secret: "", reauthTries: 0,
    keySent: false, lastCode: "",
  };

  const AC_TWOFA_URL = "https://accountscenter.instagram.com/password_and_security/two_factor/?theme=dark&entry_point=app_settings";
  const AC_TWOFA_ENTRY_URL = "https://accountscenter.instagram.com/?theme=dark&entry_point=app_settings";

  const onAccountsCenter = () =>
    /(^|\.)accountscenter\.instagram\.com$/i.test(location.hostname);

  const onMainInstagram = () =>
    !onAccountsCenter() && /(^|\.)instagram\.com$/i.test(location.hostname);

  const twoFaIsOn = () =>
    /two-factor authentication is (?:now )?(?:on|enabled|active|turned on|set up)|two-factor authentication is set up|you(?:'|’)ve set up two-factor authentication|two-factor authentication has been (?:turned on|enabled|set up)|your two-factor authentication has been set up|authentication has been set up/i.test(
      pageText()
    );

  const twoFaIsOff = () =>
    /two-factor authentication is (?:off|not (?:on|enabled|set up)|turned off)|two-factor authentication isn.t (?:on|enabled)|set up two-factor authentication|add two-factor authentication/i.test(
      pageText()
    );

  const topDialog = () => {
    const dialogs = $$('[role="dialog"]');
    return dialogs.length ? dialogs[dialogs.length - 1] : document;
  };

  const clickInDialog = (text, settle = 1500, exact = true) =>
    clickText(text, settle, { exact, root: topDialog() });

  const waitForPage = async (predicate, timeout = 20000, step = 400) => {
    const start = Date.now();
    while (Date.now() - start < timeout) {
      if (predicate()) return true;
      await sleep(step);
    }
    return predicate();
  };

  /** Remove the current authenticator app. Removing the only app turns 2FA off. */
  const isReauthChallenge = () =>
    /two step verification|enter the code we sent|check your email/i.test(pageText());

  const REAUTH_CODE_ACTIONS = [
    "Get a new code",
    "Send a new code",
    "Resend confirmation code",
    "Resend code",
    "Resend email",
    "Send code",
  ];

  const REAUTH_CODE_TRIGGERS = [
    "I didn't receive the code",
    "I didn’t receive the code",
    "I didn't receive a code",
    "I didn’t receive a code",
    "I didn't get the code",
    "I didn’t get the code",
    "I didn't get a code",
    "I didn’t get a code",
  ];

  let lastReauthCodeRequestAt = 0;

  /** Click the page's "Get a new code" option, at most once every 10 seconds. */
  const requestReauthNewCode = async () => {
    if (Date.now() - lastReauthCodeRequestAt < 10000) return false;

    const clickAction = async () => {
      for (const label of REAUTH_CODE_ACTIONS) {
        if (await clickInDialog(label, 700, true)) return true;
      }
      return false;
    };

    if (await clickAction()) {
      lastReauthCodeRequestAt = Date.now();
      log("requested a new email code for 2FA");
      return true;
    }

    for (const label of REAUTH_CODE_TRIGGERS) {
      if (await clickInDialog(label, 600, true)) {
        await sleep(500);
        if (await clickAction()) {
          lastReauthCodeRequestAt = Date.now();
          log("requested a new email code for 2FA");
          return true;
        }
        break;
      }
    }
    return false;
  };

  const REAUTH_MAX_TRIES = 3;

  /**
   * Instagram sometimes asks for an email code before it will change 2FA.
   * That is a normal security step: the user types the code from their inbox.
   */
  const handleReauthChallenge = async () => {
    if (!isReauthChallenge()) return false;
    const input = findReauthCodeInput();
    if (!input) {
      log("verification code box not found");
      return false;
    }
    if (TWOFA_SETUP.reauthTries >= REAUTH_MAX_TRIES) {
      log("email code was not accepted after " + REAUTH_MAX_TRIES + " tries — stopping");
      UI && UI.status("Email code was not accepted. Stopped after " + REAUTH_MAX_TRIES + " tries.", "err");
      return false;
    }
    TWOFA_SETUP.reauthTries++;
    log("Instagram asked to re-authenticate before changing 2FA");
    let code = "";
    if (BACKEND.active) {
      UI && UI.toast("Asking the Telegram bot for the extra email code…", "warn");
      const resendTimer = setTimeout(() => {
        requestReauthNewCode().catch(() => {});
      }, 10000);
      let r = null;
      try {
        r = await bg("ig.backend.extraEmailCode");
      } finally {
        clearTimeout(resendTimer);
      }
      code = (r && r.code) || "";
      if (!code) {
        log("bot did not return an extra email code");
        await requestReauthNewCode();
        return false;
      }
    } else {
      UI && UI.toast("Enter the email code Instagram sent, then setup continues.", "warn");
      // Request a fresh code when the page offers it, then wait for the code.
      await requestReauthNewCode();
      code = await waitForManualCode("Instagram verification code");
    }
    if (!code) {
      log("no verification code entered");
      return false;
    }
    await fillCode(input, code);
    await sleep(150);
    const ok =
      (await clickInDialog("Continue", 1200)) ||
      (await clickInDialog("Next", 1200)) ||
      (await clickInDialog("Confirm", 1200));
    if (ok) await waitForPage(() => !isReauthChallenge(), 5000, 200);
    log(ok ? "verification code submitted" : "verification code not accepted");
    return ok;
  };

  const turnOffTwoFa = async () => {
    log("2FA is already on — turning it off first");

    for (let attempt = 0; attempt < 4; attempt++) {
      if (await handleReauthChallenge()) {
        await sleep(600);
        continue;
      }
      if (twoFaIsOff()) {
        log("2FA turned off");
        return true;
      }

      if (!(await clickText("Manage authentication", 1200))) {
        await clickText("Two-factor authentication", 1200);
        await sleep(600);
        await clickText("Manage authentication", 1200);
      }
      await sleep(600);
      if (await handleReauthChallenge()) {
        await sleep(600);
        continue;
      }

      await clickText("Authentication app", 1200);
      await sleep(600);
      if (await handleReauthChallenge()) {
        await sleep(600);
        continue;
      }

      if (!(await clickText("Remove", 1000, { exact: true, root: topDialog() }))) {
        await clickText("My Authentication App", 1200);
        await sleep(600);
        if (!(await clickText("Remove", 1000, { exact: true, root: topDialog() }))) {
          log("2FA turn-off: could not find Remove");
          return false;
        }
      }

      // Confirmation: "Removing this ... will turn off two-factor authentication".
      await waitForPage(() => /turn off two-factor|remove/i.test(pageText()), 3000, 200);
      await clickInDialog("Remove", 1200);
      await sleep(1200);

      if (await handleReauthChallenge()) {
        await sleep(800);
        continue;
      }
      if (await waitForPage(() => twoFaIsOff(), 8000)) {
        log("2FA turned off");
        return true;
      }
    }
    log("2FA turn-off: still on");
    return false;
  };

  const inputMeta = (el) => [
    el.name,
    el.id,
    el.getAttribute("placeholder"),
    el.getAttribute("aria-label"),
    el.getAttribute("autocomplete"),
    el.inputMode,
    el.maxLength,
  ].filter((v) => v != null && v !== "").join(" ");

  const isCodeInput = (el) => {
    const meta = inputMeta(el);
    return el.maxLength === 6 || el.maxLength === 8 ||
      String(el.inputMode || "").toLowerCase() === "numeric" ||
      /one-time|verification|confirmation|code|otp/i.test(meta);
  };

  const isDeviceNameInput = (el) => {
    const meta = inputMeta(el);
    return /device|name/i.test(meta) &&
      !/code|otp|verification|confirmation|email|password|username|phone|search/i.test(meta);
  };

  const deviceNameStepVisible = () =>
    /name (?:this|your|the) device|device name|device nickname|connect device|authenticator app name|name your authenticator|add (?:an? )?(?:authentication|authenticator) app/i.test(
      pageText()
    );

  const findDeviceNameInput = () => {
    const inputs = $$('input[type="text"], input:not([type])', topDialog()).filter(isVisible);
    return inputs.find(isDeviceNameInput) ||
      (deviceNameStepVisible() ? inputs.find((i) => !isCodeInput(i)) : null) ||
      null;
  };

  const findReauthCodeInput = () => {
    const inputs = $$("input", topDialog())
      .filter(isVisible)
      .filter((i) => !/hidden|checkbox|radio|submit|button|file|date/i.test(i.type || ""));
    return inputs.find(isCodeInput) || (inputs.length === 1 ? inputs[0] : null) || null;
  };

  const findSixDigitInput = () => {
    const inputs = $$("input", topDialog()).filter(isVisible).filter((i) => !isDeviceNameInput(i));
    return (
      inputs.find((i) => i.maxLength === 6 || i.maxLength === 8) ||
      inputs.find((i) => isCodeInput(i)) ||
      null
    );
  };

  const startAuthenticatorSetup = async () => {
    if (await clickText("Add", 1000, { exact: true, root: topDialog() })) return true;
    if (await clickText("Set up two-factor authentication", 1200)) return true;
    if (await clickText("Get started", 1000, { exact: true })) return true;
    if (await clickText("Set up", 1000, { exact: true })) return true;
    if (await clickText("Manage authentication", 1200)) {
      await sleep(600);
      if (await clickText("Authentication app", 1200)) {
        await sleep(600);
        return await clickText("Add", 1000, { exact: true, root: topDialog() });
      }
    }
    return false;
  };

  const submitDeviceName = async () => {
    const input = findDeviceNameInput();
    if (!input) return false;
    await typeIntoEl(input, "Instagram Account Creator");
    return await clickInDialog("Next", 1200);
  };

  const enterAuthenticatorKey = async () => {
    const secret = findTotpSecretOnPage() || TWOFA_SETUP.secret || "";
    if (!secret && !BACKEND.active) return false;

    if (secret && secret !== TWOFA_SETUP.secret) {
      TWOFA_SETUP.secret = secret;
      await TwoFA.rememberSecret(STATE.username || "default", secret);
      const copied = await copyText(formatTotpKey(secret));
      if (UI && UI.renderMail) UI.renderMail();
      log("authenticator key captured" + (copied ? " — copied to clipboard" : ""));
      UI && UI.toast(
        copied ? "2FA key copied to clipboard." : "2FA key saved.",
        copied ? "ok" : "warn"
      );
    }

    let input = findSixDigitInput();
    if (!input) {
      if (!(await clickText("Enter code", 1200, { exact: true }))) {
        // The key screen may need a Next/Continue tap before the code box appears.
        await clickInDialog("Next", 1000);
        await clickInDialog("Continue", 1000);
      }
      await waitForPage(() => !!findSixDigitInput(), 3000, 200);
      input = findSixDigitInput();
    }
    if (!input) return false;

    const digits = TwoFA.digits === 8 ? 8 : 6;
    let code = "";
    if (BACKEND.active) {
      if (TWOFA_SETUP.keySent && TWOFA_SETUP.lastCode) {
        // The success screen can lag behind the code entry. Reuse the code
        // instead of sending the same key to the bot a second time.
        code = TWOFA_SETUP.lastCode;
        log("2FA key already sent — reusing the bot one-time code");
      } else {
        UI && UI.status("Sending the 2FA key to Telegram…", "warn");
        const r = await bg("ig.backend.totpCode", { secret });
        code = (r && r.code) || "";
        if (code) {
          TWOFA_SETUP.keySent = true;
          TWOFA_SETUP.lastCode = code;
        }
        if (!code) {
          log("bot did not return a one-time code — using the local authenticator");
          if (secret) code = await totpNow(secret, 30, 6);
        }
      }
    } else {
      code = await totpNow(secret, 30, digits);
    }
    if (!code) return false;
    await fillCode(input, code);
    await sleep(150);

    let submitted =
      (await clickInDialog("Next", 1200)) ||
      (await clickInDialog("Done", 1000)) ||
      (await clickInDialog("Confirm", 1000));
    log("2FA setup code entered (" + code + ")");

    // Some pages say "6-digit" even when an 8-digit code was configured.
    // If the long code is rejected, retry with the standard 6-digit code.
    if (submitted && code.length !== 6) {
      await sleep(800);
      const stillThere = findSixDigitInput();
      const rejected = /invalid|incorrect|wrong|doesn't match|doesn't look right|not valid|isn.t (?:right|valid)|expired|try again|check the code/i.test(pageText());
      if (stillThere && rejected) {
        const fallback = await totpNow(secret, 30, 6);
        if (fallback) {
          await typeIntoEl(stillThere, fallback);
          await sleep(150);
          submitted =
            (await clickInDialog("Next", 1200)) ||
            (await clickInDialog("Done", 1000)) ||
            (await clickInDialog("Confirm", 1000));
          code = fallback;
          log("2FA setup code retried with 6 digits (" + code + ")");
        }
      }
    }

    if (submitted) {
      await sleep(600);
      const stillThere = findSixDigitInput();
      const rejected = /invalid|incorrect|wrong|doesn't match|doesn't look right|not valid|isn.t (?:right|valid)|expired|try again|check the code/i.test(pageText());
      if (stillThere && rejected) {
        log("2FA setup code rejected");
        // Do not reuse a rejected code: ask the bot for a fresh one next time.
        TWOFA_SETUP.keySent = false;
        TWOFA_SETUP.lastCode = "";
        return false;
      }
    }
    return submitted;
  };

  /**
   * Accounts Center flow:
   *   two-factor is on -> remove the authenticator app (turns 2FA off)
   *   -> Add -> name the device -> read the key -> enter the generated code.
   * Turning it off first guarantees a fresh key even when 2FA is already on.
   */
  const setupOnAccountsCenter = async () => {
    const onFlowPage = () =>
      /set up extra protection|choose how to confirm|get your code from your authentication app|two-factor authentication is (?:set up|on|off)|check your email/i.test(
        pageText()
      );
    if (!/two_factor/.test(location.pathname) && !onFlowPage()) {
      location.href = AC_TWOFA_URL;
      await sleep(500);
      return false;
    }
    await sleep(500);

    let turnedOff = false;
    let keySaved = false;
    TWOFA_SETUP.secret = "";
    TWOFA_SETUP.reauthTries = 0;
    lastReauthCodeRequestAt = 0;
    TWOFA_SETUP.keySent = false;
    TWOFA_SETUP.lastCode = "";
    const deadline = Date.now() + 180000;

    while (Date.now() < deadline) {
      // The post-signup wizard starts directly on the "extra protection" intro,
      // so there is no "2FA is off" settings page to detect first.
      if (/set up extra protection|choose how to confirm|get your code from your authentication app|can.t scan|qr code/i.test(pageText())) {
        turnedOff = true;
      }

      if (/set up extra protection/i.test(pageText())) {
        if (await clickText("Get started", 1200, { exact: true })) {
          log("2FA intro: Get started");
          await sleep(700);
          continue;
        }
      }

      if (/choose how to confirm|help protect your account/i.test(pageText())) {
        await clickText("Authentication app", 1000);
        if (await clickText("Continue", 1200, { exact: true })) {
          log("2FA method: Authentication app");
          await sleep(700);
          continue;
        }
      }

      if (isReauthChallenge()) {
        if (await handleReauthChallenge()) {
          await sleep(600);
          continue;
        }
        if (TWOFA_SETUP.reauthTries >= REAUTH_MAX_TRIES) {
          log("2FA reauth did not clear — stopping");
          return false;
        }
        await sleep(800);
        continue;
      }

      if (!turnedOff) {
        if (twoFaIsOn()) {
          if (await turnOffTwoFa()) {
            turnedOff = true;
            await sleep(600);
            continue;
          }
          log("2FA turn-off failed — adding a new authenticator app instead");
          turnedOff = true;
        } else if (twoFaIsOff()) {
          turnedOff = true;
          log("2FA is off — enabling a fresh authenticator");
        } else {
          // The Accounts Center is a SPA; wait for it to render.
          await sleep(600);
          continue;
        }
      }

      if (keySaved && twoFaIsOn()) {
        log("2FA is on for this account");
        return true;
      }

      if (findTotpSecretOnPage() || (TWOFA_SETUP.secret && findSixDigitInput())) {
        if (await enterAuthenticatorKey()) keySaved = true;
        await sleep(800);
        continue;
      }

      if (/scan|qr code|setup key/i.test(pageText()) && (await revealTotpSecret())) {
        if (await enterAuthenticatorKey()) keySaved = true;
        await sleep(800);
        continue;
      }

      if (!TWOFA_SETUP.secret && findSixDigitInput() && /get your code from your authentication app|enter the 6-digit code/i.test(pageText())) {
        let code = "";
        if (BACKEND.active) {
          const r = await bg("ig.backend.totpCode", { secret: "" });
          code = (r && r.code) || "";
        } else {
          code = await waitForManualCode("authenticator code");
        }
        const input = findSixDigitInput();
        if (code && input) {
          await fillCode(input, code);
          await sleep(150);
          await clickInDialog("Next", 1200);
        }
        await sleep(800);
        continue;
      }

      if (findDeviceNameInput()) {
        await submitDeviceName();
        await sleep(800);
        continue;
      }

      if (!(await startAuthenticatorSetup())) {
        log("2FA setup: waiting for the next step…");
      }
      await sleep(800);
    }
    return twoFaIsOn();
  };

  const doTwoFaSetup = async () => {
    if (TWOFA_SETUP.running) return false;
    TWOFA_SETUP.running = true;
    try {
      if (onAccountsCenter()) return await setupOnAccountsCenter();

      log("opening the 2FA settings");
      location.href = AC_TWOFA_URL;
      return "navigating";
    } finally {
      TWOFA_SETUP.running = false;
    }
  };

  const setTwoFaSetupState = async (value) => {
    try {
      if (value) await chrome.storage.local.set({ ig_2fa_setup: { active: true, at: Date.now() } });
      else await chrome.storage.local.remove("ig_2fa_setup");
    } catch (e) {}
  };

  const confirmBackendTask = async (cookie = "") => {
    if (!BACKEND.active) return false;
    UI && UI.status(
      BACKEND.sendCookie
        ? "Sending the full Instagram cookie to the bot…"
        : BACKEND.task === "twofa"
          ? "Confirming the 2FA task with the bot…"
          : "Waiting for the bot to confirm Account registered…",
      "warn"
    );
    const confirmed = await bg("ig.backend.confirm", {
      cookie,
      cookieOnly: BACKEND.cookieOnly,
      task: BACKEND.task,
      sendCookie: BACKEND.sendCookie,
      twofaSecret: TWOFA_SETUP.secret || "",
    });
    BACKEND.confirmed = !!(confirmed && confirmed.ok && confirmed.confirmed !== false);
    if (BACKEND.confirmed) {
      log("backend task confirmed" + (confirmed.button ? " with " + confirmed.button : ""));
      UI && UI.toast(
        confirmed.button ? "Telegram task confirmed with " + confirmed.button + "." : "Telegram task confirmed.",
        "ok"
      );
    } else {
      log("backend confirm failed: " + ((confirmed && confirmed.error) || "unknown"));
      UI && UI.toast("Account created, but Telegram confirmation failed.", "warn");
    }
    return BACKEND.confirmed;
  };

  const backendLoopOn = async () => {
    try {
      const r = await chrome.storage.local.get(["ig_backend_loop"]);
      return r.ig_backend_loop !== false;
    } catch (e) {
      return true;
    }
  };

  const backendLoopNext = async () => {
    if (!BACKEND.active) return false;
    if (!(await backendLoopOn())) {
      BACKEND.active = false;
      try { await chrome.storage.local.set({ ig_backend_assist: false }); } catch (e) {}
      return false;
    }
    UI && UI.status("✅ Account saved — starting another account…", "warn");
    const r = await bg("ig.backend.loop", { reason: "account complete" });
    if (r && r.ok) {
      log("backend loop started another account");
      return true;
    }
    log("backend loop failed: " + ((r && r.error) || "unknown"));
    UI && UI.status("❌ Backend loop failed — stopped.", "err");
    BACKEND.active = false;
    try { await chrome.storage.local.set({ ig_backend_assist: false }); } catch (e) {}
    return false;
  };

  const runTwoFaSetup = async () => {
    if (TWOFA_SETUP.running || TWOFA_SETUP.finishing) return false;
    BACKEND.confirmed = false;
    UI && UI.status("Setting up 2FA…", "warn");
    await setTwoFaSetupState(true);
    if (BACKEND.active && BACKEND.twofaBot) {
      try {
        const started = await bg("ig.backend.twofaStart");
        if (started && started.clicked) log("bot 2FA Set clicked");
      } catch (e) {
        log("bot 2FA Set click failed: " + ((e && e.message) || e));
      }
    }
    const ok = await doTwoFaSetup();
    if (ok === "navigating") return "navigating";
    TWOFA_SETUP.finishing = true;
    try {
      const cookie = ok ? await copyAccountCookies() : "";
      if (ok) await confirmBackendTask(BACKEND.sendCookie ? cookie : "");
      if (!ok) {
        // The wizard survives the page load; only report when we are on its page.
        if (/\/two_factor/.test(location.href)) {
          await setTwoFaSetupState(false);
          await persistCreate({ postSignup: false });
          UI && UI.status("2FA setup stopped — finish it on the page.", "err");
        }
        await setWindowMode(false);
        return false;
      }
      await setTwoFaSetupState(false);
      await persistCreate({ active: false, running: false, done: true, postSignup: false });
      UI && UI.status(
        "✅ 2FA on" + (cookie ? " · Instagram cookie copied" : " · cookie copy failed"),
        cookie ? "ok" : "warn"
      );
      await setWindowMode(false);

      // 2FA can finish after a reload on the Accounts Center page, where the
      // signup loop is no longer running. Start the next account from here too.
      if (BACKEND.active) {
        if (BACKEND.confirmed && await backendLoopNext()) return "navigating";
        BACKEND.active = false;
        try { await chrome.storage.local.set({ ig_backend_assist: false }); } catch (e) {}
      }
      return true;
    } finally {
      TWOFA_SETUP.finishing = false;
    }
  };

  const maybeResumeTwoFa = async () => {
    let st = null;
    try { st = (await chrome.storage.local.get(["ig_2fa_setup"])).ig_2fa_setup; } catch (e) {}
    if (!st || !st.active) return;
    if (Date.now() - (st.at || 0) > 600000) {
      await setTwoFaSetupState(false);
      return;
    }
    if (!onAccountsCenter() && !/\/two_factor/.test(location.href)) return;
    log("resuming 2FA setup");
    runTwoFaSetup();
  };

  /* ------------------------------------------------------------------ *
   *  DOM interaction helpers
   * ------------------------------------------------------------------ */

  const isVisible = (el) => {
    if (!el || !el.isConnected) return false;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    const cs = getComputedStyle(el);
    return cs.visibility !== "hidden" && cs.display !== "none" && cs.opacity !== "0";
  };

  const clickableAncestor = (el) => {
    let n = el;
    for (let i = 0; i < 8 && n && n !== document.body && n !== document.documentElement; i++) {
      const tag = n.tagName;
      const role = (n.getAttribute && n.getAttribute("role")) || "";
      if (tag === "BUTTON" || tag === "A" || tag === "INPUT" || tag === "LABEL" ||
          tag === "SELECT" || tag === "SUMMARY" ||
          role === "button" || role === "link" || role === "menuitem" ||
          role === "tab" || role === "option" ||
          n.hasAttribute("tabindex") || typeof n.onclick === "function") {
        return n;
      }
      n = n.parentElement;
    }
    return el;
  };

  /** Set a value the way React expects (bypasses its value tracker). */
  const setNativeValue = (el, value) => {
    try {
      const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
      const setter = Object.getOwnPropertyDescriptor(proto, "value").set;
      setter.call(el, value);
    } catch (e) {
      el.value = value;
    }
    el.dispatchEvent(new Event("input", { bubbles: true }));
  };

  /** Copy text without depending on clipboard permissions (falls back to execCommand). */
  const copyText = async (text) => {
    if (!text) return false;
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch (e) { /* fall back */ }
    try {
      const ta = document.createElement("textarea");
      ta.value = text;
      ta.style.position = "fixed";
      ta.style.top = "-1000px";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.focus();
      ta.select();
      const ok = document.execCommand("copy");
      ta.remove();
      return ok;
    } catch (e) {
      return false;
    }
  };

  /**
   * Copy the signed-in Instagram cookies as one `name=value; ...` header.
   * Content scripts cannot read httpOnly cookies, so the background supplies
   * them and this script puts the formatted string on the clipboard.
   */
  const COOKIE_ORDER = [
    "datr", "ig_did", "ps_l", "ps_n", "mid", "csrftoken",
    "ds_user_id", "sessionid", "wd", "rur",
  ];

  const copyAccountCookies = async () => {
    try {
      const r = await bg("ig.getCookies");
      const cookies = (r && r.ok && Array.isArray(r.cookies)) ? r.cookies : [];
      const byName = new Map();
      for (const cookie of cookies) {
        if (!cookie || !cookie.name || cookie.value == null) continue;
        const domain = String(cookie.domain || "");
        if (!/^(\.)?(www\.)?instagram\.com$/.test(domain)) continue;
        const prev = byName.get(cookie.name);
        const better =
          !prev ||
          (cookie.domain === ".instagram.com" && prev.domain !== ".instagram.com") ||
          (cookie.domain === prev.domain &&
            (cookie.expirationDate || 0) > (prev.expirationDate || 0));
        if (better) byName.set(cookie.name, cookie);
      }
      const order = (name) => {
        const i = COOKIE_ORDER.indexOf(name);
        return i === -1 ? COOKIE_ORDER.length : i;
      };
      const list = [...byName.values()].sort(
        (a, b) => order(a.name) - order(b.name) || a.name.localeCompare(b.name)
      );
      const text = list.map((c) => c.name + "=" + c.value).join("; ");
      if (!text) {
        log("no Instagram cookies to copy");
        return "";
      }
      try { await chrome.storage.local.set({ ig_account_cookie: text }); } catch (e) {}
      const copied = await copyText(text);
      log("account cookie " + (copied ? "copied" : "ready but copy failed") +
        " (" + list.length + " cookies)");
      return text;
    } catch (e) {
      log("cookie copy failed: " + (e.message || e));
      return "";
    }
  };

  /**
   * Click exactly once.
   *
   * The old version dispatched a synthetic "click" AND called .click(), which
   * fired React handlers twice (open+close, submit+reset). Now we send the
   * pointer/mouse sequence and a single activation.
   */
  const clickEl = async (el, settle = 800) => {
    if (!el) return false;
    const target = clickableAncestor(el);
    try { target.scrollIntoView({ block: "center", inline: "center" }); } catch (e) {}
    await sleep(120);
    try { target.focus({ preventScroll: true }); } catch (e) {}

    const base = { bubbles: true, cancelable: true, view: window, button: 0 };
    const ptr = { ...base, pointerId: 1, isPrimary: true, pointerType: "mouse" };
    try {
      target.dispatchEvent(new PointerEvent("pointerdown", ptr));
      target.dispatchEvent(new MouseEvent("mousedown", base));
      target.dispatchEvent(new PointerEvent("pointerup", ptr));
      target.dispatchEvent(new MouseEvent("mouseup", base));
      if (typeof target.click === "function") {
        target.click();
      } else {
        target.dispatchEvent(new MouseEvent("click", base));
      }
      await sleep(settle);
      return true;
    } catch (e) {
      try {
        target.dispatchEvent(new MouseEvent("click", base));
        await sleep(settle);
        return true;
      } catch (e2) {
        return false;
      }
    }
  };

  const norm = (s) => (s || "").replace(/\s+/g, " ").trim().toLowerCase();

  /** Visible text only — hidden wizard steps must not count as success. */
  const pageText = () => {
    try {
      return norm(document.body.innerText || "");
    } catch (e) {
      return norm(document.body.textContent);
    }
  };

  /** Visible label of an element (innerText ignores hidden spans). */
  const labelOf = (el) => {
    let t = "";
    try { t = el.innerText || ""; } catch (e) { t = ""; }
    if (!t.trim()) {
      try { t = el.textContent || ""; } catch (e) { t = ""; }
    }
    if (!t.trim() && typeof el.value === "string") t = el.value;
    if (!t.trim() && el.getAttribute) {
      t = el.getAttribute("aria-label") || el.getAttribute("title") ||
        el.getAttribute("data-testid") || el.getAttribute("name") || "";
    }
    return norm(t);
  };

  const ariaLabelOf = (el) => {
    if (!el || !el.getAttribute) return "";
    return norm(el.getAttribute("aria-label") || el.getAttribute("title") ||
      el.getAttribute("data-testid") || el.getAttribute("name") || "");
  };

  const CLICK_POOL =
    "button, a, [role='button'], [role='menuitem'], [role='tab'], " +
    "[role='option'], input[type='submit'], input[type='button'], summary, label";

  const clickText = async (text, settle = 1200, opts = {}) => {
    const want = norm(text);
    if (!want) return false;
    const exact = opts.exact === true;
    const root = opts.root || document;

    const collect = (pool, useExact) => {
      const out = [];
      for (const el of $$(pool, root)) {
        if (!isVisible(el)) continue;
        if (el.disabled || el.getAttribute("aria-disabled") === "true") continue;
        const t = labelOf(el);
        const aria = ariaLabelOf(el);
        if ((!t && !aria) || (t.length > 90 && aria.length > 90)) continue;
        const hit = useExact
          ? t === want || aria === want
          : t.includes(want) || aria.includes(want);
        if (hit) out.push(el);
      }
      return out;
    };

    // Prefer real controls; fall back to generic nodes only if needed.
    let matches = collect(CLICK_POOL, exact);
    if (!matches.length && exact) matches = collect(CLICK_POOL, false);
    if (!matches.length) matches = collect("span, div, li", false);

    matches.sort((a, b) => labelOf(a).length - labelOf(b).length);
    for (const el of matches.slice(0, 4)) {
      await clickEl(el, settle);
      return true;
    }
    return false;
  };

  const typeInto = async (sel, value, root = document) => {
    let el = null;
    try { el = $(sel, root); } catch (e) { el = null; }
    if (!el) return false;
    try { el.scrollIntoView({ block: "center" }); } catch (e) {}
    await sleep(120);
    el.focus();
    setNativeValue(el, "");
    setNativeValue(el, value);
    el.dispatchEvent(new Event("change", { bubbles: true }));
    try {
      el.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, key: value.slice(-1) || "a" }));
      el.dispatchEvent(new KeyboardEvent("keyup", { bubbles: true, key: value.slice(-1) || "a" }));
    } catch (e) {}
    try { el.blur(); } catch (e) {}
    await sleep(120);
    return true;
  };

  const acceptCookies = async () => {
    const text = pageText();
    if (!/allow the use of cookies|cookies from instagram|cookies on this browser/i.test(text)) {
      return false;
    }
    const labels = [
      "Allow all cookies",
      "Allow essential and optional cookies",
      "Accept all cookies",
      "Accept all",
      "Allow all",
      "Only allow essential cookies",
      "Decline optional cookies",
    ];
    for (const label of labels) {
      if (await clickText(label, 700, { exact: true })) {
        log("cookie consent: clicked '" + label + "'");
        await sleep(500);
        return true;
      }
    }
    return false;
  };

  const dismissDialogs = async () => {
    await acceptCookies();
    const labels = ["Not Now", "Not now", "Skip", "Later", "Cancel", "Dismiss", "Okay", "OK", "Got it"];
    for (const label of labels) {
      if (await clickText(label, 700, { exact: true })) {
        log("dismissed '" + label + "'");
        await sleep(500);
      }
    }
  };

  /* ------------------------------------------------------------------ *
   *  challenge / 2FA
   * ------------------------------------------------------------------ */

  const detectHumanCheck = () => {
    const url = location.href.toLowerCase();
    if (url.includes("/challenge") || url.includes("/checkpoint")) return true;
    const t = pageText();
    return [
      "confirm you're human",
      "confirm you’re human",
      "confirm that you're human",
      "confirm that you’re human",
      "confirm that you are human",
      "help us confirm you're human",
      "help us confirm you’re human",
      "confirm you are human",
      "confirm you’re a human",
      "confirm you're a human",
      "let us know you're human",
      "let us know you’re human",
    ].some((k) => t.includes(k));
  };

  /* ------------------------------------------------------------------ *
   *  create account (in-browser signup)
   * ------------------------------------------------------------------ */

  const onSignupPage = () =>
    window.IGPageMode
      ? window.IGPageMode.isSignupUrl()
      : /\/accounts\/(signup|emailsignup)(\/|$|\?)/.test(location.pathname);

  const signupUrl = () => {
    if (CREATE.useMobile) {
      return (window.IGPageMode && window.IGPageMode.URLS && window.IGPageMode.URLS.mobilePhone)
        || "https://www.instagram.com/accounts/signup/phone/";
    }
    if (window.IGPageMode) return window.IGPageMode.signupUrl();
    return "https://www.instagram.com/accounts/signup/email/";
  };
  const SIGNUP_BIRTHDAY_ISO = "1993-05-15";

  const CREATE = {
    running: false,
    working: false,
    workingSince: 0,
    email: "",
    mobile: "",
    useMobile: false,
    desktopMode: true,
    metaSubmitted: false,
    metaSubmittedAt: 0,
    fullName: "Alex Morgan",
    username: "",
    password: "",
    code: "",
    codeTried: false,
    autoEmail: false,
    attempts: 0,
    maxAttempts: 5,
    agreed: false,
    postSignup: false,
    otpSince: 0,
    otpRestarting: false,
    codeRejectSince: 0,
    codeRestarting: false,
    pageRestarting: false,
    humanRestarting: false,
    wallRestarting: false,
  };

  let codeWaiter = null;
  let lastResendAt = 0;

  const getCreateState = async () => {
    try {
      const r = await chrome.storage.local.get([K.create]);
      return r[K.create] || null;
    } catch (e) {
      return null;
    }
  };

  const persistCreate = async (patch) => {
    const cur = (await getCreateState()) || {};
    const next = { ...cur, ...patch, updatedAt: Date.now() };
    try { await chrome.storage.local.set({ [K.create]: next }); } catch (e) {}
    return next;
  };

  const randInt = (n) => Math.floor(Math.random() * n);

  const randomPassword = () => {
    const chars = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    let s = "Ig";
    for (let i = 0; i < 11; i++) s += chars[randInt(chars.length)];
    return s;
  };

  const randomUsername = () => {
    const a = ["sunny", "quiet", "brave", "cosmic", "lucky", "misty", "rapid", "silver", "urban", "vivid", "wild", "amber", "noble", "frost", "nova", "cedar"];
    const b = ["otter", "tiger", "comet", "river", "pixel", "falcon", "cedar", "ember", "koala", "lynx", "orbit", "panda", "raven", "wolf", "yeti", "heron"];
    return a[randInt(a.length)] + b[randInt(b.length)] + String(100 + randInt(900));
  };

  const signupValue = () => (CREATE.useMobile ? CREATE.mobile : CREATE.email);
  const signupKind = () => (CREATE.useMobile ? "mobile" : "email");

  const typeIntoEl = async (el, value) => {
    if (!el) return false;
    try { el.scrollIntoView({ block: "center" }); } catch (e) {}
    await sleep(100);
    el.focus();
    setNativeValue(el, "");
    setNativeValue(el, value);
    el.dispatchEvent(new Event("change", { bubbles: true }));
    await sleep(120);
    return true;
  };

  const isCodeField = (el) => {
    if (!el) return false;
    return /code|otp|confirmation|verification/i.test([
      el.name, el.id, el.autocomplete,
      el.getAttribute && el.getAttribute("aria-label"),
      el.getAttribute && el.getAttribute("placeholder"),
    ].filter(Boolean).join(" "));
  };

  const findEmailInput = () => {
    const sels = [
      'input[type="email"]',
      'input[type="tel"]',
      'input[name="email"]',
      'input[name="phone_number"]',
      'input[name="phoneNumber"]',
      'input[name="emailOrPhone"]',
      'input[name="emailOrMobile"]',
      'input[autocomplete="email"]',
      'input[aria-label*="email" i]',
      'input[placeholder*="email" i]',
      'input[aria-label*="mobile" i]',
      'input[aria-label*="phone" i]',
      'input[placeholder*="phone" i]',
      'input[placeholder*="Mobile number or email" i]',
      'input[aria-label*="Mobile number or email" i]',
    ];
    for (const sel of sels) {
      const el = $$(sel).find((input) => isVisible(input) && !isCodeField(input));
      if (el) return el;
    }
    if (/what.s your email|email address|mobile number or email|enter your email|enter your mobile/i.test(pageText())) {
      return $$('input:not([type="hidden"]):not([type="password"]):not([type="date"])')
        .find((input) => isVisible(input) && !isCodeField(input)) || null;
    }
    return null;
  };

  const pressEnter = (el) => {
    if (!el) return;
    try {
      for (const type of ["keydown", "keypress", "keyup"]) {
        el.dispatchEvent(new KeyboardEvent(type, {
          key: "Enter", code: "Enter", keyCode: 13, which: 13,
          bubbles: true, cancelable: true,
        }));
      }
    } catch (e) {}
  };

  const isContactInput = (el) => {
    if (!el) return false;
    const type = String(el.type || "").toLowerCase();
    const meta = [
      type, el.name, el.id, el.autocomplete,
      el.getAttribute("aria-label"), el.getAttribute("placeholder"),
    ].join(" ");
    if (/code|otp|confirmation|verification/i.test(meta)) return false;
    return type === "email" || type === "tel" ||
      /(?:^|\b)(?:email|e-mail|phone|mobile|tel|username|user|name|password|search)(?:\b|$)/i.test(meta);
  };

  const findCodeInput = () => {
    const sels = [
      'input[name="email_confirmation_code"]',
      'input[name="confirmation_code"]',
      'input[name="verificationCode"]',
      'input[name="verification_code"]',
      'input[name="otp"]',
      'input[name*="sms" i]',
      'input[name*="code" i]',
      'input[id*="code" i]',
      'input[id*="otp" i]',
      'input[autocomplete="one-time-code"]',
      'input[aria-label*="confirmation" i]',
      'input[placeholder*="confirmation" i]',
      'input[aria-label*="code" i]',
      'input[placeholder*="code" i]',
      'input[aria-label*="otp" i]',
      'input[placeholder*="otp" i]',
    ];
    for (const s of sels) {
      const el = $$(s).find((input) => isVisible(input) && !isContactInput(input));
      if (el) return el;
    }
    const inputs = $$("input").filter((input) => isVisible(input) && !isContactInput(input));
    return inputs.find((i) => {
      const max = Number(i.maxLength) || 0;
      const mode = String(i.inputMode || "").toLowerCase();
      const meta = [i.autocomplete, i.name, i.id, i.getAttribute("aria-label"), i.placeholder].join(" ");
      return (max >= 4 && max <= 8) ||
        (mode === "numeric" && max > 0 && max <= 8) ||
        /one-time|\botp\b|code|confirmation/i.test(meta);
    }) || null;
  };

  /**
   * Instagram sometimes renders one 6/8-digit input and sometimes six or eight
   * one-character boxes. Fill every box in order; a single input still uses the
   * normal native-setter path.
   */
  const codeBoxesFor = (el) => {
    let scope = el;
    for (let depth = 0; depth < 6 && scope; depth++) {
      const boxes = [...scope.querySelectorAll("input")].filter((input) => {
        if (!isVisible(input)) return false;
        const max = Number(input.maxLength) || 0;
        const mode = String(input.inputMode || "").toLowerCase();
        return max === 1 || (mode === "numeric" && max > 0 && max <= 2);
      });
      if (boxes.length >= 2) return boxes;
      scope = scope.parentElement;
    }
    return [];
  };

  const fillCode = async (el, code) => {
    if (!el) return false;
    const value = String(code || "").replace(/\D/g, "");
    if (!value || value.length < 4 || value.length > 8) return false;
    if (CREATE.mobile && CREATE.mobile.endsWith(value)) {
      log("refusing a phone suffix as the confirmation code: " + value);
      return false;
    }
    const boxes = codeBoxesFor(el);
    if (boxes.length < 2) return await typeIntoEl(el, value);

    for (let i = 0; i < boxes.length && i < value.length; i++) {
      const box = boxes[i];
      try { box.scrollIntoView({ block: "center" }); } catch (e) {}
      box.focus();
      setNativeValue(box, value[i]);
      box.dispatchEvent(new Event("change", { bubbles: true }));
      box.dispatchEvent(new KeyboardEvent("keyup", {
        key: value[i], bubbles: true, cancelable: true,
      }));
      await sleep(30);
    }
    return true;
  };

  const codeRejected = () =>
    /confirmation code you entered is invalid or has expired|please make sure you entered your confirmation code correctly|confirmation code[^.]{0,40}(?:invalid|expired)|code[^.]{0,40}invalid or has expired/i.test(
      pageText()
    );

  /** Visible page error banners that should not stop the flow forever. */
  const pageUnknownError = () => {
    if (codeRejected()) return "";
    const text = pageText();
    const m = text.match(
      /something went wrong|unknown error|unexpected error|an error occurred|there was an error|please try again later|we(?:'|’)re having trouble|temporarily blocked|action blocked/i
    );
    if (!m) return "";
    return text.slice(Math.max(0, m.index - 60), m.index + 160).replace(/\s+/g, " ").trim();
  };

  /** Manual code box: used when the mail service is "custom". */
  const waitForManualCode = (email, kind = "email") =>
    new Promise((resolve) => {
      let done = false;
      const finish = (v) => {
        if (done) return;
        done = true;
        codeWaiter = null;
        if (UI && UI.hideCode) UI.hideCode();
        resolve((v || "").replace(/\D/g, "").slice(0, 8));
      };
      codeWaiter = finish;
      if (UI && UI.showCode) UI.showCode(email, kind);
      log("waiting for the " + kind + " code (type it in the menu)");
      setTimeout(() => finish(""), 600000);
    });

  const RESEND_CODE_ACTIONS = [
    "Get a new code",
    "Send a new code",
    "Resend confirmation code",
    "Resend code",
    "Resend email",
    "Resend SMS",
    "Send SMS",
    "Resend",
  ];

  const RESEND_CODE_TRIGGERS = [
    "I didn't receive the code",
    "I didn’t receive the code",
    "I didn't receive a code",
    "I didn’t receive a code",
    "I didn't get a code",
    "I didn’t get a code",
    "I didn't get the code",
    "I didn’t get the code",
    "I didn't get code",
    "I didn’t get code",
    "Didn't get a code?",
    "Didn’t get a code?",
    "Didn't receive the code?",
    "Didn’t receive the code?",
    "Didn't receive a code?",
    "Didn’t receive a code?",
    "I didn't receive it",
    "I didn’t receive it",
  ];

  /** Seconds left before Instagram will send another email code. */
  const resendCooldownLeft = () => {
    const text = pageText();
    const m = text.match(/(?:send|resend|try again)[^.]{0,45}?(\d+):(\d{2})/i);
    return m ? Number(m[1]) * 60 + Number(m[2]) : 0;
  };

  /** Wait for "We can send a new code in 0:06" to reach zero. */
  const waitForResendCooldown = async (maxMs = 90000) => {
    let left = resendCooldownLeft();
    if (!left) return true;
    log("resend cooldown: " + left + "s");
    const start = Date.now();
    while (left > 0 && Date.now() - start < maxMs) {
      await sleep(Math.min(1000, left * 1000 + 250));
      left = resendCooldownLeft();
    }
    return left <= 0;
  };

  const RESEND_TRIGGER_RE =
    /(?:i\s+)?didn.?t\s+(?:receive|get)\s+(?:the\s+|a\s+)?code|didn.?t\s+receive\s+it|no\s+code/i;

  const resendRoots = () => {
    const roots = [];
    const dlg = topDialog();
    if (dlg && dlg !== document) roots.push(dlg);
    roots.push(document);
    return roots;
  };

  const findResendAction = () => {
    const labels = RESEND_CODE_ACTIONS.map(norm).sort((a, b) => b.length - a.length);
    const scan = (pool) => {
      const loose = [];
      const seen = new Set();
      for (const root of resendRoots()) {
        for (const el of $$(pool, root)) {
          if (seen.has(el)) continue;
          seen.add(el);
          if (!isVisible(el)) continue;
          const t = labelOf(el);
          if (!t || t.length > 120) continue;
          if (labels.includes(t)) return el;
          if (labels.some((l) => t.includes(l))) loose.push(el);
        }
      }
      loose.sort((a, b) => labelOf(a).length - labelOf(b).length);
      return loose[0] || null;
    };
    return scan(CLICK_POOL) || scan("span, div, li");
  };

  const isDisabledControl = (el) =>
    !!el && (el.disabled || el.getAttribute("aria-disabled") === "true");

  /** Wait for the resend action to appear and become enabled, then click it. */
  const waitAndClickResendAction = async (timeout = 20000) => {
    const start = Date.now();
    let sawDisabled = false;
    while (Date.now() - start < timeout) {
      const el = findResendAction();
      if (el) {
        if (isDisabledControl(el)) {
          if (!sawDisabled) {
            sawDisabled = true;
            log("resend action is disabled — waiting for it");
          }
        } else {
          await clickEl(el, 900);
          log("clicked resend action: " + labelOf(el));
          return true;
        }
      }
      await sleep(400);
    }
    return false;
  };

  const findResendTrigger = () => {
    const scan = (pool) => {
      const seen = new Set();
      for (const root of resendRoots()) {
        for (const el of $$(pool, root)) {
          if (seen.has(el)) continue;
          seen.add(el);
          if (!isVisible(el)) continue;
          const t = labelOf(el);
          if (t && t.length <= 80 && RESEND_TRIGGER_RE.test(t)) return el;
        }
      }
      return null;
    };
    return scan(CLICK_POOL) || scan("span, div, li");
  };

  /**
   * Click the page's resend action. Instagram often hides it behind a
   * "I didn't receive the code" sheet, so open that first when the action
   * is not visible. Only report success after the action was actually clicked.
   */
  const clickResendCode = async () => {
    if (await waitAndClickResendAction(800)) return true;

    for (const label of RESEND_CODE_TRIGGERS) {
      if (await clickText(label, 700, { exact: true })) {
        log("opened resend options");
        if (await waitAndClickResendAction(20000)) return true;
      }
    }

    const trigger = findResendTrigger();
    if (trigger) {
      await clickEl(trigger, 700);
      log("opened resend options");
      if (await waitAndClickResendAction(20000)) return true;
    }

    const more = $$('button, [role="button"], [aria-label]').find((el) => {
      if (!isVisible(el)) return false;
      const aria = [el.getAttribute("aria-label"), el.getAttribute("title")].join(" ");
      if (/more options|see more|options/i.test(aria)) return true;
      const t = labelOf(el);
      return t === "..." || t === "…" || t === "more" || t === "options";
    });
    if (!more) return false;

    await clickEl(more, 500);
    return await waitAndClickResendAction(20000);
  };

  const CODE_WAIT_MS = 120000;

  const resendCode = async (tries = 2, force = false, stillNeeded = null) => {
    if (!force && Date.now() - lastResendAt < 10000) return false;
    await waitForResendCooldown();
    for (let i = 0; i < tries; i++) {
      if (stillNeeded && !stillNeeded()) return false;
      if (await clickResendCode()) {
        lastResendAt = Date.now();
        log("new email code requested");
        UI && UI.codeStatus && UI.codeStatus("New code requested — waiting for the email…");
        return true;
      }
      await waitForResendCooldown();
      await sleep(400);
    }
    return false;
  };

  const isPhoneSuffix = (code) => {
    const digits = String(code || "").replace(/\D/g, "");
    const mobile = String(CREATE.mobile || "").replace(/\D/g, "");
    return !!digits && !!mobile && mobile.includes(digits);
  };

  const restartAfterOtp = async (reason) => {
    UI && UI.status("No usable OTP — clearing cookies and restarting…", "warn");
    if (await backendLoopOn()) {
      if (await backendLoopNext()) throw new Error("OTP timeout restart in progress");
    }
    const restarted = await retryCreateWithNewMail(reason, { force: true });
    if (restarted === "navigating") throw new Error("OTP timeout restart in progress");
    if (restarted === "paused") return "";
    throw new Error("OTP timeout restart failed: " + restarted);
  };

  /**
   * Signup email code: fetched from the selected mail service, or typed by the
   * user when the service is "custom" (auto-fill is off there on purpose).
   */
  const waitForSignupCode = async (email, auto) => {
    if (CREATE.useMobile) {
      log("requesting a mobile code");
      await resendCode();
      if (BACKEND.active) {
        for (let round = 0; round < 3 && !STATE.stop; round++) {
          UI && UI.codeStatus && UI.codeStatus(
            round === 0
              ? "Waiting for the SMS code from the number panel…"
              : "Still waiting for the SMS code — checking the panel again…"
          );
          let r = null;
          try {
            r = await bg("ig.backend.smsCode", { phone: CREATE.mobile });
          } catch (e) {
            log("SMS code request failed: " + ((e && e.message) || e));
          }
          if (r && r.ok && r.code && !isPhoneSuffix(r.code)) {
            UI && UI.codeStatus && UI.codeStatus("SMS code received: " + r.code);
            return r.code;
          }
          if (r && r.code) log("panel returned a phone suffix, not an OTP: " + r.code);
          log("panel did not return an SMS code in round " + (round + 1) + "/3");
          await sleep(2500);
        }
        if (BACKEND.active) return await restartAfterOtp("SMS code not received");
        UI && UI.codeStatus && UI.codeStatus("No SMS code from the panel — enter it manually if it arrives.");
      }
      return await waitForManualCode(CREATE.mobile, "mobile");
    }

    if (BACKEND.active && !BACKEND.mail) {
      const rounds = 5;
      for (let round = 0; round < rounds && !STATE.stop; round++) {
        UI && UI.codeStatus && UI.codeStatus(
          round === 0
            ? "Asking the Telegram bot for the email code…"
            : "No code yet — asking the bot again…"
        );
        CREATE.otpSince = Date.now();
        let otpDone = false;
        let resendBusy = false;
        const resendForBot = (why) => {
          if (otpDone || resendBusy) return;
          resendBusy = true;
          log(why);
          resendCode(1, true, () => !otpDone)
            .catch(() => {})
            .finally(() => { resendBusy = false; });
        };
        // Ask the bot first, then request a fresh Instagram email so the bot
        // is already watching the mailbox when the new code arrives.
        const firstResend = setTimeout(
          () => resendForBot("bot asked for the code — clicking resend now"),
          3000
        );
        const secondResend = setTimeout(
          () => resendForBot("no bot code after 40s — resending"),
          CODE_WAIT_MS
        );
        let r = null;
        try {
          r = await bg("ig.backend.emailCode");
        } catch (e) {
          log("bot email code request failed: " + ((e && e.message) || e));
        } finally {
          otpDone = true;
          clearTimeout(firstResend);
          clearTimeout(secondResend);
          CREATE.otpSince = 0;
        }
        if (CREATE.otpRestarting) CREATE.otpRestarting = false;
        if (r && r.ok && r.code) {
          UI && UI.codeStatus && UI.codeStatus("Code received: " + r.code);
          return r.code;
        }
        log("bot did not return an email code in round " + (round + 1) + "/" + rounds);
        if (round + 1 < rounds) {
          UI && UI.codeStatus && UI.codeStatus("Still waiting for the code — trying again…");
          await sleep(3000);
        }
      }
      if (BACKEND.active) return await restartAfterOtp("email code not received");
      UI && UI.toast("Bot did not send the code — enter it manually.", "warn");
      return await waitForManualCode(signupValue(), "email");
    }

    if (auto && Mail.auto) {
      const existing = await Mail.latestCode(0);
      if (existing) {
        UI && UI.codeStatus && UI.codeStatus("Code received: " + existing);
        return existing;
      }

      UI && UI.codeStatus && UI.codeStatus("Waiting for the code in " + Mail.label + "…");
      let code = await Mail.waitForCode({ since: 0, timeout: CODE_WAIT_MS });
      for (let attempt = 0; !code && attempt < 4; attempt++) {
        log("no code after " + Math.round(CODE_WAIT_MS / 1000) + "s — clicking I didn't receive the code");
        const resendAt = Date.now();
        const resent = await resendCode(1, true);
        if (resent) log("confirmation code resend requested");
        // After a resend, ignore codes already in the inbox: Instagram has
        // invalidated them. Only a code first seen after the resend is used.
        code = await Mail.waitForCode({
          since: resent ? resendAt : 0,
          strictSince: resent,
          timeout: CODE_WAIT_MS,
        });
        if (!code && resent) {
          code = await Mail.waitForCode({ since: 0, timeout: 10000 });
        }
      }
      if (code) {
        UI && UI.codeStatus && UI.codeStatus("Code received: " + code);
        return code;
      }

      // Automatic inboxes stay AFK: do not pop the manual code menu. Clear the
      // stale session and restart; the same mailbox is reused.
      UI && UI.codeStatus && UI.codeStatus("No code arrived — restarting automatically…");
      if (await backendLoopOn()) {
        UI && UI.status("No email code — starting a new account automatically…", "warn");
        if (await backendLoopNext()) throw new Error("OTP timeout restart in progress");
      }
      const restarted = await retryCreateWithNewMail("email code not received", { force: true });
      if (restarted === "navigating") throw new Error("OTP timeout restart in progress");
      throw new Error("OTP timeout restart failed: " + restarted);
    } else {
      log("requesting a confirmation code resend");
      await resendCode();
      return await waitForManualCode(email, "email");
    }
    return await waitForManualCode(email, "email");
  };

  /** How many signups to try before giving up (Settings → 10 by default). */
  const maxCreateAttempts = async () => {
    try {
      const r = await chrome.storage.local.get(["ig_create_retries"]);
      const n = Number(r.ig_create_retries);
      return Number.isFinite(n) && n >= 1 && n <= 20 ? Math.floor(n) : 10;
    } catch (e) {
      return 10;
    }
  };

  /** retry (default) = wipe and start over, pause = hand it to the human. */
  const wallMode = async () => {
    try {
      const r = await chrome.storage.local.get(["ig_wall_mode"]);
      return r.ig_wall_mode === "pause" ? "pause" : "retry";
    } catch (e) {
      return "retry";
    }
  };

  const cooldownMs = async () => {
    try {
      const r = await chrome.storage.local.get(["ig_cooldown_min"]);
      const n = Number(r.ig_cooldown_min);
      return Number.isFinite(n) && n > 0 ? Math.min(240, n) * 60000 : 0;
    } catch (e) {
      return 0;
    }
  };

  /** Visible, interruptible gap between signups. */
  const waitCooldown = async (since, label) => {
    const base = await cooldownMs();
    if (!base || !since) return true;
    const total = Math.round(base * (1 + Math.random() * 0.4));
    let left = since + total - Date.now();
    if (left <= 0) return true;
    log("cooldown: " + Math.ceil(left / 1000) + "s before " + label);
    while (left > 0) {
      if (STATE.stop) {
        log("cooldown cancelled");
        return false;
      }
      UI && UI.status("⏳ Cooldown — " + label + " in " + Math.ceil(left / 1000) + "s (Stop cancels)", "warn");
      await sleep(Math.min(1000, left));
      left = since + total - Date.now();
    }
    return true;
  };

  /** Profile-level human confirmation that should restart the signup. */
  const confirmProfileWall = () =>
    /confirm (?:that )?you(?:'|’)?re human[^.]{0,80}to use your (?:profile|account)|confirm (?:that )?you are human[^.]{0,80}to use your (?:profile|account)/i.test(
      pageText()
    );

  /** Bot / security wall: the signup cannot continue on this fingerprint. */
  const isBotWall = () => {
    if (detectHumanCheck()) return true;
    if (/\/challenge|\/checkpoint|\/suspended/.test(location.href)) return true;
    if (document.querySelector('iframe[src*="arkoselabs"], #arkose-iframe, iframe[title*="challenge" i]')) return true;
    return /verify you.re human|are you a robot|security check|suspicious (activity|login)|we detected unusual/i.test(pageText());
  };

  /** Forget everything about this browser session so Instagram sees a clean visitor. */
  const wipeAccountData = async (opts = {}) => {
    if (!opts.keepCookies) {
      try { await bg("ig.clearCookies"); } catch (e) {}
    }
    try { localStorage.clear(); } catch (e) {}
    try { sessionStorage.clear(); } catch (e) {}
    try {
      const dbs = (indexedDB.databases && (await indexedDB.databases())) || [];
      for (const db of dbs) {
        try { indexedDB.deleteDatabase(db.name); } catch (e) {}
      }
    } catch (e) {}
    try { await chrome.storage.local.remove(["savedSession", "ig_session"]); } catch (e) {}
    log(
      opts.keepCookies
        ? "wiped site storage; cookies and render cache kept"
        : "wiped cookies, local/session storage and IndexedDB (render cache kept)"
    );
  };

  /**
   * Bot wall during signup: wipe the browser state, keep the current mailbox and
   * start the wizard again. Gives up after `maxAttempts` (5 by default).
   */
  const retryCreateWithNewMail = async (reason, opts = {}) => {
    CREATE.walls = (CREATE.walls || 0) + 1;
    await persistCreate({ walls: CREATE.walls });

    if (!opts.force && (await wallMode()) === "pause") {
      log("verification wall #" + CREATE.walls + " (" + reason + ") — pausing for you to solve it");
      await persistCreate({ active: true, running: false, paused: true, walls: CREATE.walls });
      UI && UI.status("⏸ Verification required. Solve it in the browser — the wizard resumes by itself afterwards.", "warn");
      UI && UI.toast("Verification required — solve it in the page; the flow continues after that.", "warn");
      return "paused";
    }

    const max = (await maxCreateAttempts()) || CREATE.maxAttempts || 10;
    CREATE.maxAttempts = max;
    CREATE.attempts = (CREATE.attempts || 0) + 1;

    if (CREATE.attempts > max) {
      log("bot wall " + (CREATE.attempts - 1) + "/" + max + " — giving up");
      UI && UI.status("❌ Instagram kept asking for verification (" + max + " tries). Stopped.", "err");
      await persistCreate({ active: false, running: false, attempts: CREATE.attempts });
      return "stopped";
    }

    log("bot wall (" + reason + ") — attempt " + CREATE.attempts + "/" + max);
    UI && UI.status(
      "⚠️ Verification wall — attempt " + CREATE.attempts + "/" + max + ". Clearing data and retrying…",
      "warn"
    );
    await persistCreate({ active: true, running: true, attempts: CREATE.attempts });

    CREATE.code = "";
    CREATE.codeTried = false;
    USED_CODES.clear();
    try { await chrome.storage.local.remove("ig_mail_inbox"); } catch (e) {}
    CREATE.metaSubmitted = false;
    CREATE.metaSubmittedAt = 0;
    CREATE.errorSince = 0;
    CREATE.agreed = false;
    CREATE.postSignup = false;

    // A rejected/expired confirmation code means the session and cookie are no
    // longer trustworthy. Clear both instead of reusing the old Instagram state.
    const keepCookies = false;
    if (BACKEND.active) {
      log("backend mode — force stop and request a new account" + (keepCookies ? " (cookies kept)" : ""));
      UI && UI.status(
        keepCookies
          ? "🔄 Rejected code retry — keeping cookies and getting a new account…"
          : "🔄 Backend retry — clearing session and getting a new account…",
        "warn"
      );
      const restarted = await bgRetry("ig.backend.restart", {
        reason: reason || "bot wall",
        keepCookies,
      }, 3, 5000);
      if (restarted && restarted.ok) return "navigating";
      log("backend restart failed after 3 tries: " + ((restarted && restarted.error) || "unknown"));
      UI && UI.status("❌ Backend restart failed after 3 tries — stopped.", "err");
      await persistCreate({ active: false, running: false, paused: false, postSignup: false });
      return "stopped";
    }

    await wipeAccountData({ keepCookies });

    let fresh = "";
    if (!CREATE.useMobile) {
      try {
        await Mail.init();
        if (Mail.auto) {
          // Retries keep the same mailbox so the OTP and Instagram session stay aligned.
          fresh = CREATE.email || Mail.email || await Mail.newBox();
        }
      } catch (e) {
        log("mailbox reuse failed: " + e.message);
      }
    }
    if (fresh) {
      CREATE.email = fresh;
      try { await chrome.storage.local.set({ ig_signup_email: fresh }); } catch (e) {}
    }

    await persistCreate({
      active: true,
      running: true,
      attempts: CREATE.attempts,
      email: CREATE.email,
      mobile: CREATE.mobile,
      useMobile: CREATE.useMobile,
      desktopMode: CREATE.desktopMode,
      username: CREATE.username,
      password: CREATE.password,
      fullName: CREATE.fullName,
      codeTried: false,
      agreed: false,
      postSignup: false,
    });

    log("retrying signup with " + (signupValue() || "the same address"));
    location.href = signupUrl();
    return "navigating";
  };

  const POST_SIGNUP_ONBOARDING =
    /add a profile photo|connect to facebook|get the instagram app|save your login info/i;
  const isPostSignupOnboarding = () => POST_SIGNUP_ONBOARDING.test(pageText());

  /** Dismiss the post-signup onboarding sheet so navigation is not blocked. */
  const dismissPostSignupOnboarding = async () => {
    for (const label of ["Not now", "Skip", "Next"]) {
      if (await clickText(label, 1200, { exact: true })) {
        await sleep(400);
        return true;
      }
    }
    return false;
  };

  const isTextField = (el) => {
    const type = String(el.getAttribute("type") || "text").toLowerCase();
    return !["password", "hidden", "checkbox", "radio", "submit", "button", "search"].includes(type);
  };

  const metaFormInputs = () => {
    const inputs = $$("input").filter(isVisible);
    const pw = inputs.findIndex((el) => String(el.type || "").toLowerCase() === "password");
    const before = pw >= 0 ? inputs.slice(0, pw).filter(isTextField) : [];
    const after = pw >= 0 ? inputs.slice(pw + 1) : [];
    return {
      email: before[0] || null,
      name: after.find(isTextField) || null,
      username: after.find((el) => /username/i.test(el.getAttribute("aria-label") || "") || String(el.type || "").toLowerCase() === "search") || null,
    };
  };

  const isMetaSignupPage = () => {
    const t = pageText();
    if (!$$('input[type="password"]').find(isVisible)) return false;
    const form = metaFormInputs();
    const hasDob = $$("select").filter(isVisible).length >= 3 ||
      $$('[aria-haspopup="listbox"]').filter(isVisible).length >= 3 ||
      !!$('input[type="date"]');
    const hasName = !!form.name || !!$('input[name="full_name"], input[name="fullName"], input[name="name"], input[aria-label="Full name" i], input[placeholder*="Full name" i]');
    const hasUser = !!form.username || !!$('input[name="username"], input[name="userName"], input[aria-label*="username" i], input[placeholder*="Username" i]');
    return /get started on instagram with a meta account|a meta account lets you access/i.test(t) ||
      (/mobile number or email address/i.test(t) && /date of birth/i.test(t)) ||
      (hasDob && hasName && hasUser);
  };

  const setSelectValue = (el, wanted) => {
    if (!el || !el.options) return false;
    const match = [...el.options].find((o) => {
      const text = String(o.textContent || "").trim().toLowerCase();
      const val = String(o.value || "").trim().toLowerCase();
      return wanted.some((w) => text === w.toLowerCase() || val === w.toLowerCase());
    });
    if (!match) return false;
    el.value = match.value;
    el.dispatchEvent(new Event("change", { bubbles: true }));
    return true;
  };

  const fillMetaBirthday = async () => {
    const dateInput = $('input[type="date"]');
    if (dateInput && isVisible(dateInput)) {
      setNativeValue(dateInput, SIGNUP_BIRTHDAY_ISO);
      await sleep(500);
      return true;
    }

    const selects = $$("select").filter(isVisible);
    for (const el of selects) {
      const opts = [...el.options].map((o) => String(o.textContent || "").trim().toLowerCase());
      if (opts.some((x) => /^(january|february|march|april|may|june|july|august|september|october|november|december)$/.test(x))) {
        setSelectValue(el, ["May", "05", "5"]);
      } else if (opts.some((x) => /^19\d\d$/.test(x))) {
        setSelectValue(el, ["1993"]);
      } else if (opts.some((x) => /^(1|15|31)$/.test(x))) {
        setSelectValue(el, ["15"]);
      }
    }

    // React-style date pickers use combobox buttons instead of <select>.
    if (selects.length < 3) {
      for (const part of [
        { re: /month/i, value: "May" },
        { re: /day/i, value: "15" },
        { re: /year/i, value: "1993" },
      ]) {
        const el = $$('[role="combobox"], [aria-haspopup="listbox"]').filter(isVisible)
          .find((x) => part.re.test(x.getAttribute("aria-label") || x.textContent || ""));
        if (!el) continue;
        for (let attempt = 0; attempt < 2; attempt++) {
          await clickEl(el, 500);
          await sleep(400);
          const option = $$('[role="option"]').filter(isVisible)
            .find((o) => norm(o.innerText || o.textContent) === norm(part.value));
          if (!option) continue;
          try { option.click(); } catch (e) {}
          await sleep(600);
          if (norm(el.innerText || el.textContent).includes(norm(part.value))) break;
        }
      }
    }
    await sleep(250);
    return true;
  };

  const fillMetaSignup = async () => {
    const form = metaFormInputs();
    const emailEl = findEmailInput() || form.email;
    if (emailEl) await typeIntoEl(emailEl, signupValue());

    const pws = $$('input[name="password"], input[type="password"]').filter(isVisible);
    if (pws.length) {
      if (!CREATE.password) CREATE.password = randomPassword();
      for (const pw of pws) await typeIntoEl(pw, CREATE.password);
    }

    await fillMetaBirthday();

    const nameEl = $('input[name="full_name"], input[name="fullName"], input[name="name"], input[aria-label="Full name" i], input[aria-label="Name" i], input[placeholder*="Full name" i]') || form.name;
    if (nameEl && isVisible(nameEl)) await typeIntoEl(nameEl, CREATE.fullName || "Alex Morgan");

    const uname = $('input[name="username"], input[name="userName"], input[aria-label*="username" i], input[placeholder*="Username" i]') || form.username;
    if (uname && isVisible(uname)) {
      const want = (CREATE.username || "").trim() || randomUsername();
      await typeIntoEl(uname, want);
      CREATE.username = (uname.value || "").trim() || want;
    }
    await sleep(300);
  };

  const submitMetaSignup = async () => {
    for (const label of ["Submit", "Sign up", "Create account", "Continue", "Next"]) {
      if (await clickText(label, 3500, { exact: true })) return true;
    }
    const btn = $$('button[type="submit"], input[type="submit"]').find(isVisible);
    if (btn) { await clickEl(btn, 800); return true; }
    return false;
  };

  const clickSignupAction = async (wait = 2500) => {
    for (const label of [
      "Next", "Continue", "Sign up", "Send code", "Send confirmation code",
      "Confirm", "Submit", "Verify",
    ]) {
      if (await clickText(label, wait, { exact: true })) return true;
    }
    return false;
  };

  const doCreateAccount = async () => {
    if (CREATE.running) return false;
    CREATE.running = true;
    try {
      if (!onSignupPage()) {
        await persistCreate({ active: true, running: true });
        location.href = signupUrl();
        return "navigating";
      }

      await sleep(1200);
      await acceptCookies();
      const mode = window.IGPageMode ? window.IGPageMode.detect() : null;
      log("page mode: " + (mode ? mode.mode + " (" + mode.reason + ", " + mode.width + "px)" : "unknown"));
      log("create account: " + signupValue() + (CREATE.useMobile ? " (mobile)" : CREATE.autoEmail ? " (auto email)" : ""));

      const meta = isMetaSignupPage();
      if (!meta && CREATE.useMobile && /sign up with mobile number/i.test(pageText())) {
        log("mobile signup: switching from email to mobile number");
        await clickText("Sign up with mobile number", 3000);
        await sleep(1500);
      }
      if (meta) {
        log("meta one-page signup detected — filling all fields");
        await fillMetaSignup();
        CREATE.metaSubmitted = await submitMetaSignup();
        CREATE.metaSubmittedAt = Date.now();
        await persistCreate({ metaSubmitted: CREATE.metaSubmitted });
        await sleep(2500);
      }

      const emailEl = meta ? null : findEmailInput();
      if (emailEl && isVisible(emailEl)) {
        await typeIntoEl(emailEl, signupValue());
        await sleep(300);
        const clicked = await clickSignupAction(2500);
        if (!clicked) pressEnter(emailEl);
        await sleep(1500);
      }

      for (let step = 0; step < 22; step++) {
        if (STATE.stop) {
          log("create stopped by user");
          return "stopped";
        }
        const low = pageText();
        await acceptCookies();
        if (isMetaSignupPage()) {
          if (!CREATE.metaSubmitted || Date.now() - CREATE.metaSubmittedAt > 10000) {
            if (/username.*(?:not available|taken|isn.t available)|user name.*(?:taken|not available)/i.test(low)) {
              CREATE.username = randomUsername();
              log("meta signup: username taken — trying " + CREATE.username);
            }
            log("meta signup page still open — filling and submitting again");
            await fillMetaSignup();
            CREATE.metaSubmitted = await submitMetaSignup();
            CREATE.metaSubmittedAt = Date.now();
            await persistCreate({ metaSubmitted: CREATE.metaSubmitted });
            await sleep(2500);
          } else {
            await sleep(1500);
          }
          continue;
        }
        if (codeRejected()) {
          if (CREATE.codeRestarting) return "navigating";
          CREATE.codeRestarting = true;
          CREATE.codeRejectSince = 0;
          log("confirmation code rejected — restarting from the start");
          UI && UI.status("❌ Confirmation code rejected — restarting from the start…", "err");
          const res = await retryCreateWithNewMail("confirmation code rejected", { force: true });
          CREATE.codeRestarting = false;
          return res;
        }
        const pageError = pageUnknownError();
        if (pageError) {
          if (!CREATE.errorSince) {
            CREATE.errorSince = Date.now();
            log("page error: " + pageError);
          } else if (Date.now() - CREATE.errorSince >= 10000) {
            CREATE.errorSince = 0;
            if (CREATE.pageRestarting) return "navigating";
            CREATE.pageRestarting = true;
            log("page error persisted >10s — restarting: " + pageError);
            UI && UI.status("❌ Page error persisted — restarting from the start…", "err");
            const res = await retryCreateWithNewMail("page error: " + pageError);
            CREATE.pageRestarting = false;
            return res;
          }
        } else if (CREATE.errorSince) {
          CREATE.errorSince = 0;
        }

        if (isBotWall()) {
          if (confirmProfileWall()) {
            log("profile human confirmation — restarting");
            UI && UI.status("❌ Confirm human wall — restarting from the start…", "err");
            return await retryCreateWithNewMail("confirm human wall");
          }
          if (CREATE.agreed) {
            log("verification wall after Agree — stopping");
            UI && UI.status("⚠️ Verification wall after Agree — stopped.", "err");
            return "stopped";
          }
          log("verification wall during signup");
          return await retryCreateWithNewMail("verification wall");
        }

        if (["you're all set", "you’re all set", "welcome to instagram"]
          .some((k) => low.includes(k)) || isPostSignupOnboarding()) {
          log("account created");
          return true;
        }

        // Instagram sends new accounts straight to the 2FA wizard.
        if (low.includes("set up extra protection") ||
            low.includes("choose how to confirm") ||
            low.includes("get your code from your authentication app")) {
          log("account created — 2FA setup page");
          return true;
        }

        if (/\/accounts\/suspended|\/challenge\//.test(location.href)) {
          log("account suspended or challenged during signup");
          return await retryCreateWithNewMail("challenge page");
        }

        // Never treat a visible phone field on the code screen as the signup
        // contact field. Doing that replaces the number with the OTP (or the
        // number's last digits) and leaves the code input empty.
        const onCodeScreen = /confirmation code|enter (?:the |your )?(?:\d+-digit )?code|we sent (?:a |an )?(?:\d+-digit )?code|check your (?:email|phone)|code sent to/i.test(low);
        const emailInput = onCodeScreen ? null : findEmailInput();
        if (emailInput && isVisible(emailInput)) {
          if ((emailInput.value || "").trim() !== signupValue()) {
            log("filling signup " + signupKind());
            await typeIntoEl(emailInput, signupValue());
            await sleep(300);
          }
          const clicked = await clickSignupAction(2500);
          if (!clicked) pressEnter(emailInput);
          await sleep(1500);
          continue;
        }

        const codeInput = findCodeInput();
        if (codeInput) {
          if (CREATE.codeTried && !(CREATE.code && CREATE.code.length >= 4)) {
            if (await waitForPage(codeRejected, 8000, 250)) {
              log("confirmation code was rejected — restarting from the start");
              UI && UI.status("❌ Confirmation code rejected — restarting from the start…", "err");
              return await retryCreateWithNewMail("confirmation code rejected", { force: true });
            }
            if (pageUnknownError()) {
              if (!CREATE.errorSince) CREATE.errorSince = Date.now();
              if (Date.now() - CREATE.errorSince >= 10000) {
                CREATE.errorSince = 0;
                log("page error persisted >10s after the code — restarting");
                UI && UI.status("❌ Page error persisted — restarting from the start…", "err");
                return await retryCreateWithNewMail("page error: " + pageUnknownError());
              }
              await sleep(1000);
              continue;
            }
            log("email code was already requested once — restarting");
            UI && UI.status("❌ Email code was not accepted — restarting from the start…", "err");
            return await retryCreateWithNewMail("email code was not accepted", { force: true });
          }
          const code = CREATE.code && CREATE.code.length >= 4
            ? CREATE.code
            : await waitForSignupCode(signupValue(), CREATE.autoEmail);
          if (!code) { log("no confirmation code supplied"); return false; }
          CREATE.code = "";
          CREATE.codeTried = true;
          await persistCreate({ codeTried: true });
          await fillCode(codeInput, code);
          await sleep(400);
          const submitted =
            (await clickText("Continue", 3000, { exact: true })) ||
            (await clickText("Next", 3000, { exact: true })) ||
            (await clickText("Confirm", 3000, { exact: true })) ||
            (await clickText("Submit", 3000, { exact: true }));
          if (!submitted) pressEnter(codeInput);
          await sleep(1500);
          if (await waitForPage(codeRejected, 8000, 250)) {
            log("confirmation code was rejected after Next — restarting from the start");
            UI && UI.status("❌ Confirmation code rejected — restarting from the start…", "err");
            return await retryCreateWithNewMail("confirmation code rejected", { force: true });
          }
          continue;
        }

        const pw = $('input[name="password"], input[type="password"]');
        if (pw && isVisible(pw)) {
          if (!CREATE.password) CREATE.password = randomPassword();
          await typeIntoEl(pw, CREATE.password);
          await persistCreate({ password: CREATE.password });
          await sleep(400);
          await clickText("Next", 3000, { exact: true });
          await sleep(1500);
          continue;
        }

        const dateEl = $('input[type="date"]');
        if (dateEl && isVisible(dateEl)) {
          setNativeValue(dateEl, SIGNUP_BIRTHDAY_ISO);
          await sleep(800);
          await clickText("Next", 3000, { exact: true });
          await sleep(1500);
          continue;
        }

        const selects = $$("select").filter(isVisible);
        if (selects.length >= 3) {
          const picks = [["May", "5", "05"], ["15"], ["1993"]];
          for (let i = 0; i < 3; i++) {
            for (const opt of picks[i]) {
              try { selects[i].value = opt; selects[i].dispatchEvent(new Event("change", { bubbles: true })); break; } catch (e) {}
            }
          }
          await sleep(600);
          await clickText("Next", 3000, { exact: true });
          await sleep(1500);
          continue;
        }

        const birthdayCombos = $$('[role="combobox"], [aria-haspopup="listbox"]').filter(isVisible)
          .filter((el) => /month|day|year/i.test(el.getAttribute("aria-label") || el.textContent || ""));
        if (birthdayCombos.length >= 3) {
          log("birthday picker detected — selecting month, day and year");
          await fillMetaBirthday();
          await sleep(500);
          await clickText("Next", 3000, { exact: true });
          await sleep(1500);
          continue;
        }

        if (low.includes("you're setting your birthday") || low.includes("you’re setting your birthday")) {
          await clickText("OK", 2500, { exact: true });
          await sleep(1500);
          continue;
        }

        const nameEl = $('input[name="full_name"], input[name="name"], input[aria-label="Full name" i], input[aria-label="Name" i]');
        if (nameEl && isVisible(nameEl)) {
          await typeIntoEl(nameEl, CREATE.fullName || "Alex Morgan");
          await sleep(400);
          await clickText("Next", 3000, { exact: true });
          await sleep(1500);
          continue;
        }

        const uname = $('input[name="username"], input[aria-label*="username" i]');
        if (uname && isVisible(uname)) {
          const want = (CREATE.username || "").trim();
          let cur = (uname.value || "").trim();

          // Instagram pre-fills a suggested handle, so the configured one has to
          // be typed over it — that was the "custom username is ignored" bug.
          if (want && cur !== want) {
            await typeIntoEl(uname, want);
            await sleep(500);
            if ((uname.value || "").trim() !== want) await typeIntoEl(uname, want);
            cur = (uname.value || "").trim() || want;
          } else if (!want && cur.length < 3) {
            cur = randomUsername();
            await typeIntoEl(uname, cur);
            await sleep(400);
            cur = (uname.value || "").trim() || cur;
          }

          CREATE.username = cur;
          await persistCreate({ username: cur });
          await sleep(800);

          const taken = /isn.t available|not available|already (been )?taken|try another|unavailable|not allowed/i.test(pageText());
          if (taken) {
            log("username " + cur + " is not available");
            const alt = (want || cur).slice(0, 22) + String(10 + randInt(89));
            await typeIntoEl(uname, alt);
            await sleep(1000);
            CREATE.username = (uname.value || "").trim() || alt;
            await persistCreate({ username: CREATE.username });
            UI && UI.toast("@" + (want || cur) + " is taken — trying @" + CREATE.username + ".", "warn");
            await sleep(400);
          }

          await clickText("Next", 3000, { exact: true });
          await sleep(1500);
          continue;
        }

        if (low.includes("agree to instagram") || low.includes("terms and policies")) {
          // Persist before the click: Instagram navigates immediately and the
          // content script is torn down before any await after the click.
          CREATE.agreed = true;
          CREATE.postSignup = true;
          await persistCreate({ agreed: true, postSignup: true });
          const clicked =
            (await clickText("I agree", 3000, { exact: true })) ||
            (await clickText("Continue", 3000, { exact: true })) ||
            (await clickText("Create account", 3000, { exact: true })) ||
            (await clickText("Sign up", 3000, { exact: true }));
          if (!clicked) {
            log("terms button not found");
            CREATE.agreed = false;
            CREATE.postSignup = false;
            await persistCreate({ agreed: false, postSignup: false });
          }
          await sleep(1500);
          if (isBotWall()) {
            if (confirmProfileWall()) {
              log("profile human confirmation after Agree — restarting");
              UI && UI.status("❌ Confirm human wall — restarting from the start…", "err");
              return await retryCreateWithNewMail("confirm human wall");
            }
            log("verification wall after Agree — stopping");
            UI && UI.status("⚠️ Verification wall after Agree — stopped.", "err");
            return "stopped";
          }
          continue;
        }

        const fallback = (await clickText("Next", 1500, { exact: true })) ||
          (await clickText("Continue", 1500, { exact: true })) ||
          (await clickText("I agree", 1500, { exact: true })) ||
          (await clickText("Agree", 1500, { exact: true })) ||
          (await clickText("Get started", 1500, { exact: true })) ||
          (await clickText("Confirm", 1500, { exact: true })) ||
          (await clickText("Done", 1500, { exact: true }));
        if (fallback) {
          log("create: fallback clicked a primary action");
          await sleep(1200);
          continue;
        }

        log("create: waiting for the next step…");
        await sleep(1500);
      }

      log("create account: step limit reached");
      return false;
    } finally {
      CREATE.running = false;
    }
  };

  const runCreateAccountInner = async () => {
    if (CREATE.desktopMode) await setWindowMode(true);
    const prev = await getCreateState();
    if (prev && prev.finishedAt) {
      if (!(await waitCooldown(prev.finishedAt, "the next signup"))) return;
    }

    const res = await doCreateAccount();
    if (res === "navigating") return;
    if (res === "stopped") {
      await persistCreate({ active: false, running: false, paused: false, postSignup: false });
      return;
    }
    if (res === "paused") return;
    if (res === true) {
      await sleep(800);
      STATE.username = CREATE.username || STATE.username;
      STATE.password = CREATE.password || STATE.password;

      // The onboarding sheet can render a moment after the signup page.
      let onboarding = isPostSignupOnboarding();
      if (!onboarding && CREATE.postSignup) {
        await waitForPage(() => isPostSignupOnboarding(), 4000, 300);
        onboarding = isPostSignupOnboarding();
      }

      await persistCreate({ active: false, running: false, done: true, paused: false, finishedAt: Date.now(), email: CREATE.email, username: CREATE.username, postSignup: true });

      const twoFaPrompt = !BACKEND.cookieOnly && (
        onAccountsCenter() ||
        onboarding ||
        /set up extra protection|choose how to confirm|get your code from your authentication app|two-factor authentication/i.test(pageText())
      );
      const twoFaDone = twoFaPrompt ? await runTwoFaSetup() : false;
      if (twoFaDone === "navigating") return;

      let confirmed = !!BACKEND.confirmed;
      if (!twoFaDone) {
        await persistCreate({ postSignup: false });
        const cookie = await copyAccountCookies();
        if (!twoFaPrompt) confirmed = await confirmBackendTask(cookie);
        log("account created: " + (CREATE.username || CREATE.email));
        UI && UI.status(
          "✅ Account created: " + (CREATE.username || CREATE.email) +
            (cookie ? " · Instagram cookie copied" : " · cookie copy failed") +
            (twoFaPrompt ? " · 2FA setup stopped" : ""),
          twoFaPrompt ? "warn" : "ok"
        );
        await setWindowMode(false);
      } else {
        log("account created with 2FA: " + (CREATE.username || CREATE.email));
        UI && UI.status("✅ Account created with 2FA: " + (CREATE.username || CREATE.email), "ok");
      }

      // For the 2FA path runTwoFaSetup already confirmed the bot and started
      // the next account (including after a reload), so do not loop twice.
      if (!twoFaDone && BACKEND.active && confirmed) {
        if (await backendLoopNext()) return "navigating";
      }
      if (BACKEND.active) {
        BACKEND.active = false;
        try { await chrome.storage.local.set({ ig_backend_assist: false }); } catch (e) {}
      }
    } else {
      await persistCreate({ active: false, running: false });
      await setWindowMode(false);
      UI && UI.status("Create account stopped — check the page.", "err");
    }
  };

  const runCreateAccount = async () => {
    if (CREATE.working) return;
    STATE.stop = false;
    CREATE.working = true;
    CREATE.workingSince = Date.now();
    try {
      return await runCreateAccountInner();
    } catch (e) {
      const message = (e && (e.message || e)) || "unknown error";
      log("create error: " + message);
      if (/OTP timeout restart in progress/i.test(message)) return "navigating";
      if (BACKEND.active && !STATE.stop) {
        try {
          if (/unknown|unexpected|undefined|failed to fetch/i.test(message)) {
            UI && UI.status("Unknown error — restarting in 10s…", "warn");
            await sleep(10000);
          } else if (/OTP|email code/i.test(message)) {
            UI && UI.status("❌ Bot did not find OTP — restarting from the start…", "err");
          }
          const res = await retryCreateWithNewMail("unknown error: " + message);
          if (res) return res;
        } catch (err) {
          log("backend retry failed: " + (err.message || err));
        }
      }
      throw e;
    } finally {
      CREATE.working = false;
      CREATE.workingSince = 0;
    }
  };

  const maybeResumeCreateInner = async () => {
    const st = await getCreateState();
    const pending = !!(st && st.postSignup);
    if (!st || (!st.active && !pending)) return;
    if (!st.paused && !BACKEND.active && Date.now() - (st.updatedAt || 0) > 21600000) {
      await persistCreate({ active: false, running: false, postSignup: false });
      return;
    }
    Object.assign(CREATE, {
      email: st.email || "",
      mobile: st.mobile || "",
      useMobile: !!st.useMobile,
      desktopMode: st.desktopMode !== false,
      fullName: st.fullName || "Alex Morgan",
      username: st.username || "",
      password: st.password || "",
      codeTried: !!st.codeTried,
      metaSubmitted: false,
      metaSubmittedAt: 0,
      autoEmail: !!st.autoEmail ||
        (!st.useMobile && Mail.auto && (!st.email || st.email === Mail.email)),
      attempts: st.attempts || 0,
      agreed: !!st.agreed,
      postSignup: pending,
    });

    if (onAccountsCenter()) return;

    if (st.active && onSignupPage()) {
      log("resuming account creation for " + signupValue());
      if (st.paused) await persistCreate({ paused: false, running: true });
      await sleep(800);
      runCreateAccount();
      return;
    }
    if (!pending) return;

    // Signup can finish on instagram.com/ with an onboarding sheet instead of
    // the signup URL. Detect it after the SPA renders, then jump to 2FA.
    if (isBotWall()) {
      await persistCreate({ active: false, running: false, paused: false, postSignup: false });
      UI && UI.status("⚠️ Verification wall — stopped.", "err");
      return;
    }
    const post = await waitForPage(
      () => isPostSignupOnboarding() ||
        /set up extra protection|choose how to confirm|get your code from your authentication app/i.test(pageText()),
      12000,
      500
    );
    if (isBotWall()) {
      await persistCreate({ active: false, running: false, postSignup: false });
      UI && UI.status("⚠️ Verification wall — stopped.", "err");
      return;
    }
    if (!post) return;

    log("resuming post-signup 2FA");
    await persistCreate({
      active: false,
      running: false,
      done: true,
      finishedAt: Date.now(),
      email: CREATE.email,
      username: CREATE.username,
      postSignup: false,
    });
    const done = await runTwoFaSetup();
    if (done === "navigating") return;
    if (!done) {
      const cookie = await copyAccountCookies();
      UI && UI.status(
        "✅ Account created: " + (CREATE.username || CREATE.email) +
          (cookie ? " · Instagram cookie copied" : " · cookie copy failed") +
          " · 2FA setup stopped",
        "warn"
      );
    }
  };

  const loadAccountIdentity = async () => {
    try {
      const r = await chrome.storage.local.get([
        "ig_username", "ig_password", "ig_signup_user", "ig_signup_pass",
      ]);
      STATE.username = r.ig_username || r.ig_signup_user || STATE.username || "";
      STATE.password = r.ig_password || r.ig_signup_pass || STATE.password || "";
    } catch (e) {}
  };

  let resumeBusy = false;

  const maybeResumeCreate = async () => {
    if (resumeBusy) return;
    resumeBusy = true;
    try { return await maybeResumeCreateInner(); }
    finally { resumeBusy = false; }
  };

  /* ------------------------------------------------------------------ *
   *  page check module — every 5s, so the flow never sits on one page
   * ------------------------------------------------------------------ */

  let pageWatchTimer = null;
  let pageCheckBusy = false;
  let pageCheckStartedAt = 0;
  let lastPageCheckLogAt = 0;
  let lastPageSig = "";
  let lastPageChangeAt = Date.now();
  let pageErrorSince = 0;
  let codeRejectSince = 0;

  const pageSignature = () => {
    // Do not use full page text here: countdowns and live labels change every
    // second and would keep resetting the no-progress timer.
    let heading = "";
    try {
      const h = $$("h1, h2").filter(isVisible)[0];
      heading = (h && h.innerText || "").replace(/\s+/g, " ").slice(0, 80);
    } catch (e) {}
    const inputs = $$("input").filter(isVisible)
      .map((e) => e.type + ":" + e.name + ":" + (e.getAttribute("aria-label") || ""))
      .join(",");
    return location.href + "|" + heading + "|" + inputs;
  };

  const pageCheck = async () => {
    if (pageCheckBusy) {
      if (Date.now() - pageCheckStartedAt < 600000) return;
      log("page check: previous check stuck >10min — resetting");
      pageCheckBusy = false;
    }
    pageCheckBusy = true;
    pageCheckStartedAt = Date.now();
    try {
      const sig = pageSignature();
      if (sig !== lastPageSig) {
        lastPageSig = sig;
        lastPageChangeAt = Date.now();
      }

      const st = await getCreateState();
      const inFlow = (st && (st.active || st.postSignup)) ||
        (BACKEND.active && (onAccountsCenter() || /\/two_factor/.test(location.href)));
      if (inFlow && codeRejected()) {
        if (!codeRejectSince) {
          codeRejectSince = Date.now();
          log("page check: confirmation code rejected");
        } else if (Date.now() - codeRejectSince >= 5000 && !CREATE.codeRestarting) {
          codeRejectSince = 0;
          CREATE.codeRestarting = true;
          log("page check: confirmation code rejected >5s — restarting");
          UI && UI.status("❌ Confirmation code rejected — restarting from the start…", "err");
          await retryCreateWithNewMail("confirmation code rejected", { force: true });
          CREATE.codeRestarting = false;
          return;
        }
      } else {
        codeRejectSince = 0;
      }

      const pageError = inFlow && !TWOFA_SETUP.running && !TWOFA_SETUP.finishing
        ? pageUnknownError()
        : "";
      if (pageError) {
        if (!pageErrorSince) {
          pageErrorSince = Date.now();
          log("page check: page error: " + pageError);
        } else if (Date.now() - pageErrorSince >= 10000) {
          pageErrorSince = 0;
          if (CREATE.pageRestarting) return;
          CREATE.pageRestarting = true;
          log("page check: page error persisted >10s — restarting: " + pageError);
          UI && UI.status("❌ Page error persisted — restarting from the start…", "err");
          await retryCreateWithNewMail("page error: " + pageError);
          CREATE.pageRestarting = false;
          return;
        }
      } else {
        pageErrorSince = 0;
      }

      if (confirmProfileWall() &&
          (BACKEND.active || CREATE.working || (st && (st.active || st.postSignup)))) {
        if (!CREATE.humanRestarting) {
          CREATE.humanRestarting = true;
          log("page check: profile human confirmation — restarting");
          UI && UI.status("❌ Confirm human wall — restarting from the start…", "err");
          await retryCreateWithNewMail("confirm human wall");
          CREATE.humanRestarting = false;
        }
        return;
      }

      if (CREATE.otpSince && BACKEND.active && st && st.active &&
          Date.now() - CREATE.otpSince >= 90000) {
        CREATE.otpSince = Date.now();
        log("page check: bot OTP still pending after 90s — keeping the page open");
        UI && UI.status("⏳ Still waiting for the bot's email code…", "warn");
        return;
      }

      if (st && st.active && !st.postSignup && BACKEND.active &&
          !CREATE.working && !resumeBusy && !TWOFA_SETUP.running &&
          !TWOFA_SETUP.finishing && onMainInstagram() &&
          !onSignupPage()) {
        log("page check: Instagram main page — opening signup email");
        UI && UI.status("Opening the signup page…", "warn");
        location.href = signupUrl();
        return;
      }

      if (CREATE.working && CREATE.workingSince &&
          Date.now() - CREATE.workingSince > 480000 &&
          Date.now() - lastPageChangeAt > 300000) {
        log("page check: flow stuck >8min — reloading to resume");
        UI && UI.status("🔄 Page check: flow stuck — reloading to resume…", "warn");
        setTimeout(() => location.reload(), 1000);
        return;
      }

      if (st && st.paused && !isBotWall() && !CREATE.working && !resumeBusy) {
        log("page check: verification cleared — resuming");
        UI && UI.status("Verification cleared — resuming the signup…", "warn");
        await persistCreate({ paused: false, running: true });
        await maybeResumeCreate();
        return;
      }

      if (st && (st.active || st.postSignup)) {
        if (isBotWall()) {
          if (CREATE.agreed) {
            await persistCreate({ active: false, running: false, paused: false, postSignup: false });
            UI && UI.status("⚠️ Verification wall after Agree — stopped.", "err");
            return;
          }
          if (!CREATE.wallRestarting) {
            CREATE.wallRestarting = true;
            log("page check: verification wall — retrying instead of stopping");
            UI && UI.status("⚠️ Verification wall — retrying instead of stopping…", "warn");
            await retryCreateWithNewMail("verification wall");
            CREATE.wallRestarting = false;
          }
          return;
        }
        if (!st.paused && !CREATE.working && !resumeBusy) {
          log("page check: resuming create");
          await maybeResumeCreate();
          return;
        }
      }

      if (onAccountsCenter() || /\/two_factor/.test(location.href)) {
        let t = null;
        try { t = (await chrome.storage.local.get(["ig_2fa_setup"])).ig_2fa_setup; } catch (e) {}
        if (t && t.active && !TWOFA_SETUP.running && !TWOFA_SETUP.finishing) {
          log("page check: resuming 2FA");
          runTwoFaSetup();
          return;
        }
      }

      if (st && st.active && !CREATE.working && Date.now() - lastPageChangeAt > 30000) {
        log("page check: no progress for 30s — trying fallbacks");
        await dismissDialogs();
        const labels = ["Next", "Continue", "I agree", "Agree", "Get started", "Confirm", "Done", "Save"];
        for (const label of labels) {
          if (await clickText(label, 1500, { exact: true })) {
            log("page check: clicked " + label);
            break;
          }
        }
        lastPageChangeAt = Date.now();
      }

      if (Date.now() - lastPageCheckLogAt > 60000) {
        lastPageCheckLogAt = Date.now();
        log("page check: alive (active=" + !!BACKEND.active +
          ", working=" + CREATE.working + ", url=" + location.pathname + ")");
      }
    } catch (e) {
      log("page check failed: " + e.message);
    } finally {
      pageCheckBusy = false;
    }
  };

  const startPageWatch = () => {
    if (pageWatchTimer) return;
    pageWatchTimer = setInterval(pageCheck, 5000);
    log("page check module started (5s)");
  };

  /* ------------------------------------------------------------------ *
   *  floating mod menu (Shadow DOM)
   * ------------------------------------------------------------------ */

  const MOD_CSS = `
    :host { all: initial; }
    * { box-sizing: border-box; }

    #fab {
      position: fixed;
      right: 18px;
      bottom: 18px;
      width: 58px;
      height: 58px;
      border-radius: 50%;
      background: linear-gradient(135deg, #0095f6 0%, #00489d 100%);
      color: #fff;
      font: 26px/1 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      display: flex;
      align-items: center;
      justify-content: center;
      box-shadow: 0 6px 20px rgba(0,0,0,.45), 0 0 0 3px rgba(255,255,255,.18) inset;
      cursor: grab;
      user-select: none;
      -webkit-user-select: none;
      touch-action: none;
      pointer-events: auto;
      z-index: 2147483647;
      transition: transform .12s ease, background .2s ease;
    }
    #fab:hover { transform: scale(1.06); }
    #fab.pressed { transform: scale(.92); }
    #fab.running { background: linear-gradient(135deg, #00c853 0%, #00701f 100%); }
    #fab.stopped { background: linear-gradient(135deg, #ed4956 0%, #8e0f1a 100%); }

    #panel {
      position: fixed;
      right: 18px;
      bottom: 88px;
      width: 292px;
      max-width: calc(100vw - 24px);
      max-height: calc(100vh - 120px);
      overflow-y: auto;
      overflow-x: hidden;
      background: rgba(22,22,24,.97);
      color: #fff;
      border: 1px solid rgba(255,255,255,.14);
      border-radius: 16px;
      box-shadow: 0 18px 48px rgba(0,0,0,.6);
      font: 14px/1.4 -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
      pointer-events: auto;
      z-index: 2147483647;
      padding: 8px 0 4px;
      -webkit-backdrop-filter: blur(14px);
      backdrop-filter: blur(14px);
    }
    #panel[hidden] { display: none !important; }

    .head {
      display: flex;
      align-items: center;
      gap: 8px;
      padding: 8px 16px 10px;
      border-bottom: 1px solid rgba(255,255,255,.1);
    }
    .dot { width: 9px; height: 9px; border-radius: 50%; background: #666; flex: 0 0 auto; }
    .dot.on { background: #00e676; box-shadow: 0 0 8px #00e676; }
    .dot.err { background: #ff5252; }
    .title { font-size: 12px; letter-spacing: .8px; text-transform: uppercase; color: #b9b9bd; font-weight: 600; }
    .cycle { margin-left: auto; font-size: 11px; color: #9aa0a6; }

    .item {
      display: flex;
      align-items: center;
      gap: 10px;
      width: 100%;
      padding: 12px 16px;
      background: transparent;
      border: 0;
      color: #f5f5f7;
      font: inherit;
      text-align: left;
      cursor: pointer;
      -webkit-tap-highlight-color: transparent;
    }
    .item:hover, .item:focus-visible { background: rgba(255,255,255,.08); outline: none; }
    .item:active { background: rgba(255,255,255,.14); }
    .item .ico { width: 20px; text-align: center; flex: 0 0 20px; }
    .item .lbl { flex: 1; }
    .item .tag {
      font-size: 10px;
      padding: 2px 8px;
      border-radius: 10px;
      background: rgba(255,255,255,.12);
      color: #d0d0d5;
      letter-spacing: .3px;
    }
    .item.on .tag { background: rgba(0,230,118,.2); color: #00e676; }
    .item.off .tag { background: rgba(255,82,82,.18); color: #ff8a80; }
    .item.danger { color: #ff8a80; }
    .divider { height: 1px; background: rgba(255,255,255,.1); margin: 6px 0; }

    #foot {
      padding: 8px 16px 10px;
      font-size: 11px;
      line-height: 1.45;
      color: #9aa0a6;
      border-top: 1px solid rgba(255,255,255,.1);
      white-space: pre-wrap;
      word-break: break-word;
      max-height: 84px;
      overflow-y: auto;
    }
    #foot.ok { color: #7ee2a8; }
    #foot.err { color: #ff8a80; }
    #foot.warn { color: #ffd54f; }

    #debuglog {
      margin: 0 16px 10px;
      padding: 8px;
      max-height: 180px;
      overflow: auto;
      white-space: pre-wrap;
      word-break: break-word;
      background: rgba(0,0,0,.35);
      border: 1px solid rgba(255,255,255,.12);
      border-radius: 8px;
      color: #b9b9bd;
      font: 10px/1.45 ui-monospace, SFMono-Regular, Menlo, monospace;
    }
    #debuglog[hidden] { display: none !important; }

    #codebox {
      padding: 10px 16px 12px;
      border-top: 1px solid rgba(255,255,255,.12);
      background: rgba(255,255,255,.03);
    }
    #codebox[hidden] { display: none !important; }
    .codelabel { font-size: 11px; color: #ffd54f; margin-bottom: 7px; word-break: break-all; }
    .coderow { display: flex; gap: 6px; }
    #codeinput {
      flex: 1; min-width: 0;
      padding: 9px 10px;
      border-radius: 8px;
      border: 1px solid #3a3a3c;
      background: #0f0f10;
      color: #fff;
      font: inherit;
      font-size: 14px;
      letter-spacing: 3px;
    }
    #codeinput:focus { outline: none; border-color: #0095f6; }
    #codesubmit {
      padding: 9px 14px;
      border-radius: 8px;
      border: 0;
      background: #0095f6;
      color: #fff;
      font: inherit;
      font-weight: 600;
      cursor: pointer;
    }
    #codesubmit:active { transform: scale(.96); }

    .sec { padding: 10px 16px 12px; }
    .seclabel {
      display: flex; align-items: center; gap: 6px;
      font-size: 10px; letter-spacing: .8px; text-transform: uppercase;
      color: #8e8e93; font-weight: 700; margin-bottom: 7px;
    }
    .seclabel .pill {
      margin-left: auto; font-size: 9.5px; letter-spacing: .4px; text-transform: none;
      padding: 2px 8px; border-radius: 999px;
      background: rgba(0,230,118,.16); color: #00e676;
    }
    .seclabel .pill.off { background: rgba(255,255,255,.1); color: #b9b9bd; }

    select.sel {
      width: 100%;
      padding: 9px 28px 9px 10px;
      font: inherit; font-size: 12.5px;
      color: #f5f5f7;
      background-color: #101012;
      background-image: url("data:image/svg+xml;charset=utf-8,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='6'%3E%3Cpath fill='%238e8e93' d='M0 0h10L5 6z'/%3E%3C/svg%3E");
      background-repeat: no-repeat;
      background-position: right 10px center;
      border: 1px solid #3a3a3c;
      border-radius: 9px;
      appearance: none;
      -webkit-appearance: none;
      cursor: pointer;
    }
    select.sel:focus { outline: none; border-color: #0095f6; }

    .mailaddr {
      margin-top: 7px; padding: 7px 9px;
      font-size: 11.5px; line-height: 1.35; color: #d0d0d5;
      background: rgba(255,255,255,.05);
      border: 1px solid rgba(255,255,255,.08);
      border-radius: 8px;
      overflow-wrap: anywhere;
    }
    .mailaddr.empty { color: #8e8e93; font-style: italic; }

    .btnrow { display: flex; gap: 5px; margin-top: 7px; }
    .minibtn {
      flex: 1 1 auto; min-width: 0; padding: 8px 7px;
      font: inherit; font-size: 11.5px; font-weight: 600;
      color: #e8e8ec; background: rgba(255,255,255,.08);
      border: 0; border-radius: 8px; cursor: pointer;
      white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
      -webkit-tap-highlight-color: transparent;
    }
    .minibtn:hover { background: rgba(255,255,255,.14); }
    .minibtn:active { transform: scale(.97); }
    .minibtn.blue { background: rgba(0,149,246,.18); color: #63b6ff; }
    .minibtn.danger { color: #ff8a80; border-color: rgba(255,138,128,.35); }
    .minibtn.on { background: rgba(0,230,118,.16); color: #6cf0a6; }
    .mailhint { margin-top: 6px; font-size: 10.5px; line-height: 1.4; color: #8e8e93; }

    .totprow { display: flex; align-items: center; gap: 8px; }
    .totp {
      flex: 1; padding: 6px 10px;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 19px; letter-spacing: 4px; text-align: center;
      color: #00e676;
      background: rgba(0,230,118,.08);
      border: 1px solid rgba(0,230,118,.2);
      border-radius: 9px;
    }
    .totp.empty {
      font-size: 13px; letter-spacing: 1px; color: #6f6f76;
      background: rgba(255,255,255,.04);
      border-color: rgba(255,255,255,.1);
    }
  `;

  const buildMenu = () => {
    if (document.getElementById("ig-mod-host")) return;

    const host = document.createElement("div");
    host.id = "ig-mod-host";
    host.style.cssText =
      "all:initial;position:fixed;left:0;top:0;width:0;height:0;z-index:2147483647;pointer-events:none;";
    (document.documentElement || document.body).appendChild(host);

    const root = host.attachShadow({ mode: "open" });

    // Constructable stylesheet avoids page CSP blocking inline <style>.
    let styled = false;
    try {
      const sheet = new CSSStyleSheet();
      sheet.replaceSync(MOD_CSS);
      root.adoptedStyleSheets = [sheet];
      styled = true;
    } catch (e) { styled = false; }
    if (!styled) {
      const style = document.createElement("style");
      style.textContent = MOD_CSS;
      root.appendChild(style);
    }

    const fab = document.createElement("div");
    fab.id = "fab";
    fab.setAttribute("role", "button");
    fab.setAttribute("tabindex", "0");
    fab.setAttribute("aria-label", "Open IG mod menu");
    fab.setAttribute("aria-expanded", "false");
    fab.textContent = "⚙️";
    root.appendChild(fab);

    const panel = document.createElement("div");
    panel.id = "panel";
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-label", "IG Account Creator menu");
    panel.hidden = true;
    panel.innerHTML = `
      <div class="head">
        <span class="dot" id="dot"></span>
        <span class="title">IG Account Creator</span>
      </div>
      <button class="item" id="btn-create" type="button">
        <span class="ico">➕</span><span class="lbl">Create account</span><span class="tag" id="tag-create">NEW</span>
      </button>
      <button class="item danger" id="btn-stop" type="button">
        <span class="ico">⏹</span><span class="lbl">Stop create</span>
      </button>
      <button class="item" id="btn-desktop" type="button">
        <span class="ico">🖥️</span><span class="lbl">Desktop mode</span><span class="tag" id="tag-desktop">ON</span>
      </button>
      <div class="divider"></div>
      <div class="sec">
        <div class="seclabel">Backend preset <span class="pill off" id="backend-pill">idle</span></div>
        <div class="btnrow">
          <button class="minibtn blue" id="backend-run" type="button">Run preset</button>
          <button class="minibtn" id="backend-stop" type="button">Stop</button>
        </div>
        <div class="btnrow">
          <button class="minibtn" id="backend-balance" type="button">💰 Balance</button>
          <button class="minibtn" id="backend-cancel" type="button">❌ Cancel</button>
          <button class="minibtn danger" id="backend-force" type="button">Force stop</button>
        </div>
        <select class="sel" id="backend-bot" aria-label="Instagram task bot">
          <option value="EasyIncomeX0Bot">@EasyIncomeX0Bot — 2FA only</option>
          <option value="Taskl1_bot">@Taskl1_bot — cookie only</option>
          <option value="taskazk_bot">@taskazk_bot — cookie only</option>
          <option value="PayGoeasy_bot">@PayGoeasy_bot — email + 2FA</option>
        </select>
        <select class="sel" id="backend-task" aria-label="Task mode">
          <option value="auto">Task mode: auto</option>
          <option value="twofa">Task mode: 2FA only</option>
          <option value="cookies">Task mode: cookie only</option>
          <option value="twofa+cookies">Task mode: 2FA + cookie</option>
        </select>
        <div class="mailhint" id="backend-probe">bot: —</div>
        <label class="mailhint" style="display:flex;gap:7px;align-items:center;cursor:pointer">
          <input type="checkbox" id="backend-loop" checked> Loop: start another account after each one
        </label>
        <div class="mailhint" id="backend-hint">One click gets the bot account info and starts the Instagram signup.</div>
      </div>
      <div class="divider"></div>
      <div class="sec">
        <div class="seclabel">Mail service <span class="pill" id="mail-pill">AUTO</span></div>
        <select class="sel" id="mail-provider" aria-label="Mail service"></select>
        <div class="mailaddr empty" id="mail-addr">no address yet</div>
        <div class="btnrow">
          <button class="minibtn" id="mail-new" type="button">New address</button>
          <button class="minibtn blue" id="mail-fetch" type="button">Fetch code</button>
          <button class="minibtn" id="mail-open" type="button">Inbox</button>
        </div>
        <div class="mailhint" id="mail-hint">Codes are fetched and filled automatically.</div>
      </div>
      <div class="divider"></div>
      <div class="sec">
        <div class="seclabel">2FA <span class="pill off" id="totp-pill">off</span></div>
        <div class="totprow">
          <div class="totp empty" id="totp-code">no secret</div>
          <button class="minibtn" id="totp-copy" type="button">Copy code</button>
          <button class="minibtn" id="totp-copy-key" type="button">Copy key</button>
        </div>
        <div class="btnrow">
          <button class="minibtn blue" id="totp-auto" type="button">Auto setup</button>
          <button class="minibtn" id="totp-open" type="button">Open 2FA</button>
          <button class="minibtn" id="totp-capture" type="button">Capture</button>
          <button class="minibtn" id="acct-json" type="button">Save JSON</button>
        </div>
        <div class="mailhint" id="totp-hint">Auto setup turns 2FA off (if on), then on again with a fresh key, and downloads {username}.json.</div>
      </div>
      <div class="divider"></div>
      <button class="item" id="btn-status" type="button">
        <span class="ico">📊</span><span class="lbl">Status</span>
      </button>
      <button class="item" id="btn-settings" type="button">
        <span class="ico">⚙</span><span class="lbl">Settings</span>
      </button>
      <div class="divider"></div>
      <button class="item danger" id="btn-close" type="button">
        <span class="ico">✕</span><span class="lbl">Close menu</span>
      </button>
      <div class="divider"></div>
      <div class="sec">
        <div class="seclabel">Debug log <span class="pill off" id="debug-pill">live</span></div>
        <div class="btnrow">
          <button class="minibtn" id="debug-toggle" type="button">Show log</button>
          <button class="minibtn" id="debug-refresh" type="button">Full log</button>
          <button class="minibtn" id="debug-copy" type="button">Copy</button>
          <button class="minibtn danger" id="debug-clear" type="button">Clear</button>
        </div>
        <pre id="debuglog" hidden></pre>
      </div>
      <div id="codebox" hidden>
        <div class="codelabel" id="codelabel">Email code</div>
        <div class="coderow">
          <input id="codeinput" inputmode="numeric" maxlength="8" placeholder="6–8 digit code" />
          <button id="codesubmit" type="button">OK</button>
        </div>
        <div class="btnrow">
          <button class="minibtn blue" id="codefetch" type="button">Fetch from inbox</button>
        </div>
        <div class="mailhint" id="codestatus"></div>
      </div>
      <div id="foot">Tap ⚙ to open. Menu stays open while you use it.</div>
    `;
    root.appendChild(panel);

    const byId = (id) => root.getElementById(id);
    const foot = byId("foot");
    const dot = byId("dot");
    let open = false;
    const setOpen = (v) => {
      open = !!v;
      panel.hidden = !open;
      fab.setAttribute("aria-expanded", open ? "true" : "false");
      fab.textContent = open ? "✕" : "⚙️";
      if (open) { renderStatus(); renderBackend(); }
    };

    let toastTimer = null;
    let pinned = false;

    const toast = (msg, kind) => {
      if (!foot) return;
      pinned = false;
      foot.textContent = msg;
      foot.className = kind || "";
      if (toastTimer) clearTimeout(toastTimer);
      toastTimer = setTimeout(() => {
        if (pinned) return;
        foot.className = "";
        foot.textContent = "Ready.";
      }, 4000);
    };

    /** Persistent footer message (does not auto-clear). */
    const statusMsg = (msg, kind) => {
      if (!foot) return;
      pinned = true;
      if (toastTimer) { clearTimeout(toastTimer); toastTimer = null; }
      foot.textContent = msg;
      foot.className = kind || "";
    };

    const debuglog = byId("debuglog");
    const renderLog = (lines) => {
      if (debuglog && !debuglog.hidden) debuglog.textContent = logLines.join("\n") || "no log lines yet";
      if (!foot || pinned || (toastTimer && foot.className)) return;
      foot.className = "";
      foot.textContent = lines.length ? lines.join("\n") : "Ready.";
    };

    const renderStatus = () => {
      const running = CREATE.running || TWOFA_SETUP.running;
      dot.className = "dot" + (running ? " on" : "");
      fab.classList.toggle("running", running);
      fab.classList.toggle("stopped", !running);
    };

    const codebox = byId("codebox");
    const codeinput = byId("codeinput");

    const showCode = (email, kind = "email") => {
      const label = kind === "mobile" ? "mobile number" : "email";
      byId("codelabel").textContent = "Enter the code sent to " + (email || "your " + label);
      codebox.hidden = false;
      setOpen(true);
      setTimeout(() => { try { codeinput.focus(); } catch (e) {} }, 200);
    };

    const hideCode = () => {
      codebox.hidden = true;
      codeinput.value = "";
      codeStatus("");
    };

    const codeStatus = (msg) => {
      const el = byId("codestatus");
      if (el) el.textContent = msg || "";
    };

    const renderMail = () => {
      const sel = byId("mail-provider");
      if (sel && !sel.options.length) {
        for (const p of Object.values(MAIL_PROVIDERS)) {
          const opt = document.createElement("option");
          opt.value = p.id;
          opt.textContent = p.short + (p.auto ? "" : " — manual");
          sel.appendChild(opt);
        }
      }
      if (sel) sel.value = Mail.provider;

      const pill = byId("mail-pill");
      if (pill) {
        pill.textContent = Mail.auto ? "AUTO" : "MANUAL";
        pill.className = "pill" + (Mail.auto ? "" : " off");
      }

      const addr = byId("mail-addr");
      if (addr) {
        if (!Mail.auto) {
          addr.textContent = "auto-fill off — type the code yourself";
          addr.className = "mailaddr empty";
        } else if (Mail.email) {
          addr.textContent = Mail.email;
          addr.className = "mailaddr";
        } else {
          addr.textContent = "no address yet — press New address";
          addr.className = "mailaddr empty";
        }
      }

      const hint = byId("mail-hint");
      if (hint) {
        hint.textContent = Mail.auto
          ? "Signup + 2FA codes are fetched and filled automatically."
          : "Auto-fill is off for this service. Codes are typed in by hand.";
      }
      renderTotp();
    };

    const renderBackend = async () => {
      const pill = byId("backend-pill");
      const hint = byId("backend-hint");
      const probeEl = byId("backend-probe");
      let r = {};
      try {
        r = await chrome.storage.local.get([
          "ig_backend_key", "ig_backend_last", "ig_backend_probe", "ig_backend_loop", "ig_bot",
          "ig_task_mode",
        ]);
      } catch (e) {}
      const botSelect = byId("backend-bot");
      if (botSelect) botSelect.value = r.ig_bot || "PayGoeasy_bot";
      const taskSelect = byId("backend-task");
      if (taskSelect) taskSelect.value = r.ig_task_mode || "auto";
      const loop = byId("backend-loop");
      if (loop) loop.checked = r.ig_backend_loop !== false;
      const probe = r.ig_backend_probe || null;
      if (probeEl) {
        probeEl.textContent = probe
          ? "bot " + (probe.command || "") + ": " + (probe.reply || probe.error || "no reply")
          : "bot: —";
      }
      const last = r.ig_backend_last || null;
      if (!last) {
        if (pill) { pill.textContent = "idle"; pill.className = "pill off"; }
        if (hint) hint.textContent = "One click gets the bot account info and starts the Instagram signup.";
        return;
      }
      if (last.ok === false) {
        if (pill) { pill.textContent = "error"; pill.className = "pill off"; }
        if (hint) hint.textContent = "Backend error: " + (last.error || "unknown");
        return;
      }
      if (last.forced) {
        if (pill) { pill.textContent = "forced"; pill.className = "pill off"; }
        if (hint) hint.textContent = "All backend tasks stopped. Session and cookies cleared.";
        return;
      }
      if (last.started) {
        if (pill) { pill.textContent = "started"; pill.className = "pill"; }
        const a = last.account || {};
        if (hint) {
          hint.textContent =
            "Signup running in Instagram · " + (a.email || "no email") +
            (a.username ? " · @" + a.username : "");
        }
        return;
      }
      if (pill) {
        pill.textContent = last.completed ? "done" : "partial";
        pill.className = "pill" + (last.completed ? "" : " off");
      }
      if (hint) {
        const caps = last.captures || {};
        const pairs = Object.keys(caps).map((k) => k + "=" + caps[k]).join(" · ");
        hint.textContent = (last.completed ? "Preset completed. " : "Preset incomplete. ") + (pairs || "no captures");
      }
    };

    const renderTotp = async () => {
      const el = byId("totp-code");
      if (!el) return;
      const code = await TwoFA.codeFor(STATE.current);
      const pill = byId("totp-pill");
      if (code) {
        el.textContent = code;
        el.className = "totp";
        if (pill) { pill.textContent = "auto"; pill.className = "pill"; }
      } else {
        el.textContent = "no secret";
        el.className = "totp empty";
        if (pill) { pill.textContent = "off"; pill.className = "pill off"; }
      }
    };

    UI = {
      toast,
      status: statusMsg,
      renderLog,
      renderStatus,
      showCode,
      hideCode,
      renderMail,
      codeStatus,
    };

    /* ---- open/close: ONE code path, pointer events only ---- */

    const toggle = () => setOpen(!open);

    let drag = null;
    let moved = false;

    fab.addEventListener("pointerdown", (e) => {
      if (e.button !== undefined && e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      const r = fab.getBoundingClientRect();
      drag = { id: e.pointerId, x: e.clientX, y: e.clientY, left: r.left, top: r.top };
      moved = false;
      fab.classList.add("pressed");
      try { fab.setPointerCapture(e.pointerId); } catch (err) {}
    });

    fab.addEventListener("pointermove", (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      const dx = e.clientX - drag.x;
      const dy = e.clientY - drag.y;
      if (!moved && Math.hypot(dx, dy) < 8) return;
      moved = true;
      const maxL = window.innerWidth - fab.offsetWidth - 4;
      const maxT = window.innerHeight - fab.offsetHeight - 4;
      fab.style.left = Math.max(4, Math.min(maxL, drag.left + dx)) + "px";
      fab.style.top = Math.max(4, Math.min(maxT, drag.top + dy)) + "px";
      fab.style.right = "auto";
      fab.style.bottom = "auto";
    });

    let lastPointerAt = 0;
    const endPointer = (e) => {
      if (!drag || e.pointerId !== drag.id) return;
      drag = null;
      fab.classList.remove("pressed");
      lastPointerAt = Date.now();
      if (!moved) toggle();
    };
    fab.addEventListener("pointerup", endPointer);
    fab.addEventListener("pointercancel", () => { drag = null; fab.classList.remove("pressed"); });
    fab.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (Date.now() - lastPointerAt < 450) return;
      toggle();
    });

    // Keyboard access
    fab.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(); }
      if (e.key === "Escape") setOpen(false);
    });

    // Never let a click inside the panel reach Instagram's handlers.
    panel.addEventListener("pointerdown", (e) => e.stopPropagation());
    panel.addEventListener("pointerup", (e) => e.stopPropagation());
    panel.addEventListener("click", (e) => e.stopPropagation());

    /* ---- menu actions: panel NEVER closes on its own ---- */

    const on = (id, fn) => {
      const el = byId(id);
      if (!el) return;
      el.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        try { fn(); } catch (err) { toast("Error: " + err.message, "err"); }
      });
    };

    const renderDesktopMode = async () => {
      const r = await chrome.storage.local.get(["ig_desktop_mode"]).catch(() => ({}));
      const on = r.ig_desktop_mode !== false;
      const btn = byId("btn-desktop");
      const tag = byId("tag-desktop");
      if (btn) btn.className = "item " + (on ? "on" : "off");
      if (tag) tag.textContent = on ? "ON" : "OFF";
      CREATE.desktopMode = on;
    };

    on("btn-desktop", async () => {
      const r = await chrome.storage.local.get(["ig_desktop_mode"]).catch(() => ({}));
      const next = r.ig_desktop_mode === false;
      await chrome.storage.local.set({ ig_desktop_mode: next });
      CREATE.desktopMode = next;
      await setWindowMode(next);
      await renderDesktopMode();
      toast(next ? "Desktop mode on for signup." : "Mobile window mode on.", "warn");
    });

    on("btn-create", async () => {
      BACKEND.active = false;
      try { await chrome.storage.local.set({ ig_backend_assist: false }); } catch (e) {}
      const r = await chrome.storage.local.get(["ig_signup_email", "ig_signup_mobile", "ig_signup_use_mobile", "ig_desktop_mode", "ig_signup_name", "ig_signup_user", "ig_signup_pass", "ig_signup_auto"]);
      await Mail.init();
      await TwoFA.init();
      CREATE.email = (r.ig_signup_email || "").trim();
      CREATE.mobile = String(r.ig_signup_mobile || "").replace(/\D/g, "");
      CREATE.useMobile = !!r.ig_signup_use_mobile && !!CREATE.mobile;
      CREATE.desktopMode = r.ig_desktop_mode !== false;
      CREATE.fullName = (r.ig_signup_name || "Alex Morgan").trim();
      CREATE.username = (r.ig_signup_user || "").trim();
      CREATE.password = (r.ig_signup_pass || "").trim() || randomPassword();
      CREATE.codeTried = false;
      CREATE.metaSubmitted = false;
      CREATE.metaSubmittedAt = 0;
      CREATE.autoEmail = !CREATE.useMobile && Mail.auto;
      CREATE.attempts = 0;
      CREATE.agreed = false;
      CREATE.postSignup = false;

      if (!CREATE.useMobile && Mail.auto && CREATE.autoEmail) {
        toast("Getting a fresh address from " + Mail.label + "…", "warn");
        const fresh = await Mail.newBox();
        if (fresh) {
          CREATE.email = fresh;
          await chrome.storage.local.set({ ig_signup_email: fresh });
        }
        renderMail();
      }

      if (!CREATE.email && !CREATE.useMobile) {
        toast("Set a signup email in Settings, or pick a mail service.", "err");
        return;
      }

      await persistCreate({
        active: true,
        running: true,
        email: CREATE.email,
        mobile: CREATE.mobile,
        useMobile: CREATE.useMobile,
        desktopMode: CREATE.desktopMode,
        fullName: CREATE.fullName,
        username: CREATE.username,
        password: CREATE.password,
        autoEmail: CREATE.autoEmail,
      });
      await setWindowMode(CREATE.desktopMode);
      toast("Creating " + signupValue() + "…", "ok");
      runCreateAccount();
    });

    on("btn-stop", async () => {
      STATE.stop = true;
      BACKEND.active = false;
      try { await chrome.storage.local.set({ ig_backend_assist: false }); } catch (e) {}
      await persistCreate({ active: false, running: false, paused: false, postSignup: false });
      await setWindowMode(false);
      toast("Create stopped.", "warn");
    });

    on("backend-run", async () => {
      foot.textContent = "Running backend create-task preset…";
      const r = await chrome.runtime.sendMessage({ action: "ig.backend.preset" }).catch((e) => ({ ok: false, error: e.message }));
      await renderBackend();
      if (r && r.ok && r.started) {
        toast("Preset started — creating " + ((r.account && r.account.email) || "the account") + " in Instagram.", "ok");
      } else if (r && r.ok) {
        toast(r.completed ? "Backend preset completed." : "Backend preset incomplete — check captures.", r.completed ? "ok" : "warn");
      } else {
        toast("Backend preset failed: " + ((r && r.error) || "unknown"), "err");
      }
    });

    const botBox = byId("backend-bot");
    if (botBox) {
      botBox.addEventListener("change", async () => {
        try {
          await chrome.storage.local.set({ ig_bot: botBox.value });
        } catch (e) {}
        toast("Instagram bot: @" + botBox.value, "warn");
      });
    }
    const taskBox = byId("backend-task");
    if (taskBox) {
      taskBox.addEventListener("change", async () => {
        try { await chrome.storage.local.set({ ig_task_mode: taskBox.value }); } catch (e) {}
        toast("Task mode: " + taskBox.value, "warn");
      });
    }

    const loopBox = byId("backend-loop");
    if (loopBox) {
      loopBox.addEventListener("change", async () => {
        try {
          await chrome.storage.local.set({ ig_backend_loop: !!loopBox.checked });
        } catch (e) {}
        toast(loopBox.checked ? "Backend loop on." : "Backend loop off.", "warn");
      });
    }

    try {
      chrome.storage.onChanged.addListener((changes, area) => {
        if (area === "local" && (changes.ig_backend_last || changes.ig_backend_probe || changes.ig_backend_loop || changes.ig_bot || changes.ig_task_mode)) {
          renderBackend();
        }
        if (area === "local" && changes.ig_desktop_mode) renderDesktopMode();
      });
    } catch (e) {}

    on("backend-balance", async () => {
      foot.textContent = "Asking the bot for its balance…";
      const r = await bg("ig.backend.balance");
      await renderBackend();
      toast(r && r.ok
        ? "Bot balance: " + (r.reply || "no reply")
        : "Balance failed: " + ((r && r.error) || "unknown"), r && r.ok ? "ok" : "err");
    });

    on("backend-cancel", async () => {
      foot.textContent = "Sending ❌ Cancel to the bot…";
      const r = await bg("ig.backend.cancel");
      await renderBackend();
      toast(r && r.ok
        ? "Bot cancel: " + (r.reply || "sent")
        : "Cancel failed: " + ((r && r.error) || "unknown"), r && r.ok ? "warn" : "err");
    });

    on("backend-force", async () => {
      foot.textContent = "Force-stopping every backend task…";
      const r = await bg("ig.backend.force");
      await renderBackend();
      toast(r && r.ok
        ? "Force stop: " + (r.message || "all tasks stopped")
        : "Force stop failed: " + ((r && r.error) || "unknown"), r && r.ok ? "warn" : "err");
    });

    on("backend-stop", async () => {
      const r = await chrome.runtime.sendMessage({ action: "ig.backend.stop" }).catch((e) => ({ ok: false, error: e.message }));
      await renderBackend();
      toast(r && r.ok ? "Backend session stopped." : "Backend stop failed: " + ((r && r.error) || "unknown"), r && r.ok ? "warn" : "err");
    });

    on("codefetch", async () => {
      if (!Mail.auto) {
        codeStatus("This mail service is manual — type the code.");
        return;
      }
      codeStatus("Reading " + Mail.label + "…");
      const code = await Mail.latestCode(0);
      if (!code) { codeStatus("No code in the inbox yet. Waiting…"); return; }
      codeinput.value = code;
      codeStatus("Fetched " + code);
      byId("codesubmit").click();
    });

    on("codesubmit", () => {
      const v = (codeinput.value || "").replace(/\D/g, "");
      if (v.length < 4) { toast("Enter the 6–8 digit code.", "err"); return; }
      if (codeWaiter) {
        toast("Code submitted.", "ok");
        codeWaiter(v);
      } else {
        CREATE.code = v;
        toast("Code saved — it will be used on the next code step.", "warn");
      }
    });

    codeinput.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        e.stopPropagation();
        byId("codesubmit").click();
      }
    });

    const mailSelect = byId("mail-provider");
    if (mailSelect) {
      mailSelect.addEventListener("change", async (e) => {
        e.stopPropagation();
        await Mail.setProvider(mailSelect.value);
        renderMail();
        toast(
          Mail.auto
            ? "Mail service: " + Mail.label + " — codes fill automatically."
            : "Mail service: custom — auto-fill is off, type the code yourself.",
          Mail.auto ? "ok" : "warn"
        );
      });
      mailSelect.addEventListener("pointerdown", (e) => e.stopPropagation());
    }

    on("mail-new", async () => {
      if (!Mail.auto) { toast("Custom service — no address to create.", "warn"); return; }
      toast("Getting a new address…", "warn");
      const email = await Mail.newBox();
      renderMail();
      toast(email ? "New address: " + email : "Could not get a new address.", email ? "ok" : "err");
    });

    on("mail-fetch", async () => {
      if (!Mail.auto) { toast("Custom service — auto-fill is off.", "warn"); return; }
      toast("Reading " + Mail.label + "…", "warn");
      const code = await Mail.latestCode(0);
      renderMail();
      toast(code ? "Latest code: " + code : "No code in the inbox yet.", code ? "ok" : "warn");
    });

    on("mail-open", async () => {
      const r = await bg("ig.mail.inbox.open");
      toast(r && r.ok ? "Inbox opened in a tab." : "Could not open the inbox.", r && r.ok ? "ok" : "err");
    });

    on("totp-copy", async () => {
      const code = await TwoFA.codeFor(STATE.current);
      if (!code) { toast("No authenticator secret saved yet.", "warn"); return; }
      const ok = await copyText(code);
      toast(ok ? "Copied " + code + " to the clipboard." : "Current code: " + code, "ok");
    });

    on("totp-copy-key", async () => {
      const params = TwoFA.paramsFor(STATE.current);
      if (!params.secret) { toast("No authenticator key saved yet.", "warn"); return; }
      const ok = await copyText(formatTotpKey(params.secret));
      toast(ok ? "Authenticator key copied to clipboard." : "Could not copy the key.", ok ? "ok" : "err");
    });

    on("totp-capture", async () => {
      const secret = findTotpSecretOnPage();
      if (!secret) {
        toast("No 2FA key on this page. Open the 2FA setup screen first.", "warn");
        return;
      }
      await TwoFA.rememberSecret(STATE.username || "default", secret);
      const copied = await copyText(formatTotpKey(secret));
      await renderTotp();
      const file = await downloadAccountJson("2fa key captured");
      toast(
        "2FA secret saved for " + (STATE.username || "this account") + "." +
          (copied ? " Key copied to clipboard." : "") +
          (file ? " Downloaded " + file : ""),
        "ok"
      );
    });

    on("totp-setup", () => {
      toast("Opening Accounts Center 2FA settings…", "warn");
      location.href = AC_TWOFA_URL;
    });

    on("totp-open", () => {
      location.href = AC_TWOFA_ENTRY_URL;
    });

    on("totp-auto", () => runTwoFaSetup());

    on("acct-json", async () => {
      const file = await downloadAccountJson("manual");
      toast(file ? "Downloaded " + file : "Nothing to save yet — log in first.", file ? "ok" : "warn");
    });

    on("debug-toggle", () => {
      if (!debuglog) return;
      debuglog.hidden = !debuglog.hidden;
      byId("debug-toggle").textContent = debuglog.hidden ? "Show log" : "Hide log";
      if (!debuglog.hidden) debuglog.textContent = logLines.join("\n") || "no log lines yet";
    });

    on("debug-refresh", async () => {
      const result = await bg("getLogs");
      if (result && Array.isArray(result.logs) && debuglog) {
        debuglog.textContent = result.logs.map((item) => item && item.msg ? item.msg : "").filter(Boolean).join("\n");
        toast("Full background log loaded.", "ok");
      }
    });

    on("debug-copy", async () => {
      const text = debuglog ? debuglog.textContent : logLines.join("\n");
      const ok = await copyText(text);
      toast(ok ? "Debug log copied." : "Could not copy the debug log.", ok ? "ok" : "warn");
    });

    on("debug-clear", () => {
      if (logStore) logStore.clear();
      else logLines.length = 0;
      if (debuglog) debuglog.textContent = "no log lines yet";
      toast("Debug log cleared.", "ok");
    });

    on("btn-status", async () => {
      const st = await getCreateState();
      toast(
        "Create active: " + !!(st && st.active) +
        "\nPost-signup: " + !!(st && st.postSignup) +
        "\n2FA: " + (TWOFA_SETUP.running ? "running" : "idle") +
        "\nVerification wall: " + (detectHumanCheck() ? "YES" : "no") +
        "\nPage mode: " + (window.IGPageMode ? window.IGPageMode.detect().mode : "unknown") +
        "\nEmail: " + (CREATE.email || Mail.email || "not set") +
        "\nMobile: " + (CREATE.mobile || "not set") +
        "\nUsername: " + (CREATE.username || STATE.username || "auto"),
        "ok"
      );
    });

    on("btn-settings", () => {
      const r = bg("ig.openPopup");
      r.then((res) => {
        if (!res || !res.ok) toast("Click the extension icon in the toolbar to open Settings.", "warn");
      });
    });

    on("btn-close", () => setOpen(false));

    renderStatus();
    renderMail();
    renderDesktopMode();
    setInterval(() => { if (open) renderTotp(); }, 1000);
    log("mod menu injected (shadow DOM)");
  };

  /* ------------------------------------------------------------------ *
   *  messages from popup / background
   * ------------------------------------------------------------------ */

  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (!msg || !msg.action) return false;

    if (msg.action === "backendForceStop") {
      (async () => {
        STATE.stop = true;
        BACKEND.active = false;
        BACKEND.account = null;
        BACKEND.confirmed = false;
        await persistCreate({ active: false, running: false, paused: false, postSignup: false }).catch(() => {});
        try { await wipeAccountData({ keepCookies: !!msg.keepCookies }); } catch (e) {}
        UI && UI.status(
          msg.keepCookies
            ? "Force stopped — backend session cleared; cookies kept."
            : "Force stopped — backend session and cookies cleared.",
          "warn"
        );
        sendResponse({ ok: true });
      })();
      return true;
    }

    if (msg.action === "backendWipe") {
      (async () => {
        try { await wipeAccountData({ keepCookies: !!msg.keepCookies }); } catch (e) {}
        sendResponse({ ok: true });
      })();
      return true;
    }

    if (msg.action === "backendDetach") {
      BACKEND.active = false;
      BACKEND.account = null;
      BACKEND.confirmed = false;
      sendResponse({ ok: true });
      return true;
    }

    if (msg.action === "backendCreate") {
      (async () => {
        const account = msg.account || {};
        const mobile = String(msg.mobile || account.mobile || account.phone || "").replace(/\D/g, "");
        if ((!account.email && !mobile) || !account.username) {
          sendResponse({ ok: false, error: "backend account details missing" });
          return;
        }
        BACKEND.active = true;
        BACKEND.account = account;
        BACKEND.confirmed = false;
        BACKEND.mail = !!msg.mail;
        BACKEND.cookieOnly = !!msg.cookieOnly;
        BACKEND.task = String(msg.task || (BACKEND.cookieOnly ? "cookies" : "twofa"));
        BACKEND.sendCookie = !!msg.sendCookie || BACKEND.task === "cookies" || BACKEND.task === "twofa+cookies";
        BACKEND.twofaBot = !!msg.twofaBot;
        STATE.stop = false;
        CREATE.email = String(account.email || "").trim();
        CREATE.mobile = mobile;
        CREATE.useMobile = !!msg.useMobile && !!mobile;
        const dm = await chrome.storage.local.get(["ig_desktop_mode"]);
        CREATE.desktopMode = dm.ig_desktop_mode !== false;
        CREATE.fullName = String(account.fullName || "Alex Morgan").trim();
        CREATE.username = String(account.username || "").trim();
        CREATE.password = String(account.password || "").trim() || randomPassword();
        CREATE.autoEmail = !!msg.mail;
        CREATE.code = "";
        CREATE.codeTried = false;
        CREATE.metaSubmitted = false;
        CREATE.metaSubmittedAt = 0;
        CREATE.errorSince = 0;
        CREATE.otpSince = 0;
        CREATE.otpRestarting = false;
        CREATE.codeRejectSince = 0;
        CREATE.codeRestarting = false;
        CREATE.pageRestarting = false;
        CREATE.humanRestarting = false;
        CREATE.agreed = false;
        CREATE.postSignup = false;
        CREATE.attempts = Number(msg.restarts) || 0;

        await Mail.init();
        await TwoFA.init();
        await chrome.storage.local.set({
          ig_signup_email: CREATE.email,
          ig_signup_mobile: CREATE.mobile,
          ig_signup_use_mobile: CREATE.useMobile,
          ig_signup_name: CREATE.fullName,
          ig_signup_user: CREATE.username,
          ig_signup_pass: CREATE.password,
          ig_signup_auto: !!msg.mail,
          ig_backend_assist: true,
          ig_backend_account: account,
          ig_backend_mail: !!msg.mail,
          ig_backend_cookie_only: BACKEND.task === "cookies",
          ig_backend_task: BACKEND.task,
          ig_backend_send_cookie: BACKEND.sendCookie,
        });
        await persistCreate({
          active: true,
          running: true,
          email: CREATE.email,
          mobile: CREATE.mobile,
          useMobile: CREATE.useMobile,
          fullName: CREATE.fullName,
          username: CREATE.username,
          password: CREATE.password,
          codeTried: false,
          autoEmail: CREATE.autoEmail,
          agreed: false,
          postSignup: false,
          attempts: CREATE.attempts,
        });
        await setWindowMode(CREATE.desktopMode);
        sendResponse({ ok: true, email: CREATE.email, username: CREATE.username });
        let waits = 0;
        const kick = () => {
          if (CREATE.working && waits++ < 120) {
            setTimeout(kick, 1000);
          } else if (!CREATE.working) {
            runCreateAccount();
          }
        };
        kick();
      })();
      return true;
    }

    if (msg.action === "createAccount") {
      (async () => {
        BACKEND.active = false;
        try { await chrome.storage.local.set({ ig_backend_assist: false }); } catch (e) {}
        CREATE.email = (msg.email || "").trim();
        CREATE.mobile = String(msg.mobile || "").replace(/\D/g, "");
        CREATE.useMobile = !!msg.useMobile && !!CREATE.mobile;
        CREATE.desktopMode = msg.desktopMode !== false;
        CREATE.fullName = (msg.fullName || "Alex Morgan").trim();
        CREATE.username = (msg.username || "").trim();
        CREATE.password = (msg.password || "").trim() || randomPassword();
        CREATE.autoEmail = !CREATE.useMobile && !!msg.autoEmail;
        CREATE.code = (msg.code || "").trim();
        CREATE.codeTried = false;
        CREATE.metaSubmitted = false;
        CREATE.metaSubmittedAt = 0;
        CREATE.agreed = false;
        CREATE.postSignup = false;

        await Mail.init();
        await TwoFA.init();
        if (!CREATE.useMobile && Mail.auto && CREATE.autoEmail) {
          const fresh = await Mail.newBox();
          if (fresh) CREATE.email = fresh;
        }
        if (!CREATE.email && !CREATE.useMobile) {
          sendResponse({ ok: false, error: "no signup email or mobile" });
          return;
        }

        await chrome.storage.local.set({
          ig_signup_email: CREATE.email,
          ig_signup_mobile: CREATE.mobile,
          ig_signup_use_mobile: CREATE.useMobile,
          ig_desktop_mode: CREATE.desktopMode,
          ig_signup_name: CREATE.fullName,
          ig_signup_user: CREATE.username,
          ig_signup_pass: CREATE.password,
          ig_signup_auto: CREATE.autoEmail,
        });
        await persistCreate({
          active: true,
          running: true,
          email: CREATE.email,
          mobile: CREATE.mobile,
          useMobile: CREATE.useMobile,
          desktopMode: CREATE.desktopMode,
          fullName: CREATE.fullName,
          username: CREATE.username,
          password: CREATE.password,
          codeTried: false,
          autoEmail: CREATE.autoEmail,
          agreed: false,
          postSignup: false,
        });
        await setWindowMode(CREATE.desktopMode);
        sendResponse({ ok: true, email: CREATE.email, mobile: CREATE.mobile, username: CREATE.username });
        runCreateAccount();
      })();
      return true;
    }

    if (msg.action === "twofaSetup") {
      runTwoFaSetup()
        .then((result) => sendResponse({ ok: true, result }))
        .catch((e) => sendResponse({ ok: false, error: e.message }));
      return true;
    }

    if (msg.action === "resume") { sendResponse({ ok: true }); return true; }

    if (msg.action === "stop") {
      STATE.stop = true;
      CREATE.running = false;
      persistCreate({ running: false });
      sendResponse({ ok: true });
      return true;
    }

    if (msg.action === "status") {
      sendResponse({
        ok: true,
        running: CREATE.running,
        active: CREATE.active,
        twoFa: TWOFA_SETUP.running,
      });
      return true;
    }

    if (msg.action === "ping") { sendResponse({ ok: true }); return true; }

    return false;
  });

  /* ------------------------------------------------------------------ *
   *  boot
   * ------------------------------------------------------------------ */

  const boot = async () => {
    try { await Mail.init(); await TwoFA.init(); } catch (e) {}
    try {
      const b = await chrome.storage.local.get([
        "ig_backend_assist", "ig_backend_account", "ig_backend_mail", "ig_backend_cookie_only",
        "ig_backend_task", "ig_backend_send_cookie", "ig_backend_twofa_bot",
      ]);
      BACKEND.active = !!b.ig_backend_assist;
      BACKEND.account = b.ig_backend_account || null;
      BACKEND.mail = !!b.ig_backend_mail;
      BACKEND.cookieOnly = !!b.ig_backend_cookie_only;
      BACKEND.task = b.ig_backend_task || (BACKEND.cookieOnly ? "cookies" : "twofa");
      BACKEND.sendCookie = !!b.ig_backend_send_cookie;
      BACKEND.twofaBot = !!b.ig_backend_twofa_bot;
    } catch (e) {}
    buildMenu();
    try { await loadAccountIdentity(); } catch (e) {}
    try { await maybeResumeCreate(); } catch (e) { log("resume create failed: " + e.message); }
    try { await maybeResumeTwoFa(); } catch (e) { log("resume 2fa failed: " + e.message); }
    startPageWatch();

    try {
      chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
        if (!msg || msg.action !== "downloadAccountJson") return;
        downloadAccountJson("popup")
          .then((file) => sendResponse({ ok: !!file, file }))
          .catch((e) => sendResponse({ ok: false, error: e.message }));
        return true;
      });
    } catch (e) {}
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot, { once: true });
  } else {
    boot();
  }
})();


/**
 * Facebook signup worker for the EARNOTPPANELBOT number task flow.
 *
 * The background worker supplies the name, password and a fresh inbox. This
 * script fills the signup form, fetches the email code, waits for the session
 * cookie, then hands the UID and cookie back to the background worker.
 */

(() => {
  if (!/(^|\.)facebook\.com$/i.test(location.hostname)) return;
  const chrome = globalThis.__igbChromeContent || globalThis.chrome;
  const FB_SIGNUP = "https://www.facebook.com/reg/";
  const FB_TWOFA_URL = "https://www.facebook.com/security/2fac/setup/intro/";
  const CODE_WAIT_MS = 40000;
  const OTP_WAIT_MS = 120000;
  const CODE_ROUNDS = 3;
  const FLOW_TIMEOUT_MS = 180000;
  const FB_START_WAIT_MS = 1500;
  const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

  const Shared = window.IGShared;
  const { sleep, $, $$, visible, textOf, waitFor, setInput, setSelect, clickElement, buttonByText } = Shared;

  const b32decode = (input) => {
    const clean = String(input || "").toUpperCase().replace(/[^A-Z2-7]/g, "");
    if (clean.length < 8) return new Uint8Array(0);
    let bits = 0;
    let value = 0;
    const out = [];
    for (const ch of clean) {
      const idx = B32.indexOf(ch);
      if (idx < 0) continue;
      value = (value << 5) | idx;
      bits += 5;
      if (bits >= 8) {
        out.push((value >>> (bits - 8)) & 0xff);
        bits -= 8;
      }
    }
    return new Uint8Array(out);
  };

  const totpNow = async (secret, period = 30, digits = 6) => {
    const keyBytes = b32decode(secret);
    if (!keyBytes.length) return "";
    try {
      const key = await crypto.subtle.importKey(
        "raw", keyBytes, { name: "HMAC", hash: "SHA-1" }, false, ["sign"]
      );
      const counter = Math.floor(Date.now() / 1000 / period);
      const buf = new ArrayBuffer(8);
      const dv = new DataView(buf);
      dv.setUint32(0, Math.floor(counter / 2 ** 32));
      dv.setUint32(4, counter >>> 0);
      const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, buf));
      const off = sig[sig.length - 1] & 0x0f;
      const bin =
        ((sig[off] & 0x7f) << 24) | (sig[off + 1] << 16) | (sig[off + 2] << 8) | sig[off + 3];
      return String(bin % 10 ** digits).padStart(digits, "0");
    } catch (e) {
      return "";
    }
  };

  const fbLogStore = Shared.createLogStore(300);
  let fbLogNode = null;

  const renderFbLog = () => {
    if (fbLogNode) fbLogNode.textContent = fbLogStore.text();
  };

  const log = (message) => {
    fbLogStore.push(new Date().toLocaleTimeString() + "  " + message);
    renderFbLog();
    chrome.runtime.sendMessage({ action: "log", msg: "[fb] " + message }).catch(() => {});
  };

  const progress = (status, message) => {
    chrome.runtime.sendMessage({ action: "fb.progress", status, message }).catch(() => {});
  };

  const bg = (action, payload = {}) =>
    chrome.runtime.sendMessage({ action, ...payload }).catch((error) => ({
      ok: false,
      error: error && error.message ? error.message : String(error),
    }));

  const inputByLabel = (pattern) =>
    $$("input").find((input) => visible(input) && pattern.test(
      [input.name, input.id, input.getAttribute("aria-label"), input.placeholder, input.autocomplete]
        .filter(Boolean)
        .join(" ")
    )) || null;


  const submitButton = () => {
    const candidates = [
      $("button[name='websubmit']"),
      $("button[type='submit']"),
      $("input[type='submit']"),
    ];
    return candidates.find(visible) || buttonByText(/^(sign up|create account|submit|continue|next)$/i);
  };

  const confirmationPage = () =>
    /confirmemail|confirm_email|confirmation/i.test(location.pathname + location.search) ||
    /enter the confirmation code|confirmation code/i.test(pageText());

  const inputHint = (input) => [
    input.name, input.id, input.getAttribute("aria-label"),
    input.placeholder, input.autocomplete,
  ].filter(Boolean).join(" ");

  const birthdayLikeInput = (input) => Boolean(input) && (
    String(input.type || "").toLowerCase() === "date" ||
    /birthday|date of birth|birth date|\bdob\b|(?:^|\s)date(?:\s|$)|mm\/dd\/yyyy|dd\/mm\/yyyy/i.test(inputHint(input))
  );

  const findCodeInput = () => {
    const named = [
      $("input[name='email_confirmation_code']"),
      $("input[name='confirmation_code']"),
      $("input[autocomplete='one-time-code']"),
    ].find(visible);
    if (named) return named;
    const described = $$("input").find((input) => visible(input) && !birthdayLikeInput(input) && (
      /code|confirmation/i.test(inputHint(input)) ||
      (confirmationPage() && (
        String(input.inputMode || "").toLowerCase() === "numeric" ||
        input.maxLength === 6
      ))
    ));
    if (described) return described;
    if (confirmationPage()) {
      return $$("input").find((input) => visible(input) && !birthdayLikeInput(input) &&
        !/hidden|password|checkbox|radio|submit/i.test(input.type || "")) || null;
    }
    return null;
  };

  const pageText = () => textOf(document.body);

  const errorText = () => {
    const text = pageText();
    const match = text.match(/(something went wrong[^.]*|we couldn.t create your account[^.]*|this email is already[^.]*|please enter a valid[^.]*|your account has been (?:suspended|disabled)[^.]*|confirm your identity[^.]*)/i);
    return match ? match[1].trim() : "";
  };

  const dismissConsent = async () => {
    const button = buttonByText(/^(allow all cookies|only allow essential cookies|accept all|accept)$/i);
    if (button) {
      log("dismissing cookie dialog");
      await clickElement(button);
      await sleep(800);
    }
  };

  const MONTH_NAMES = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December",
  ];

  const inputByAutocomplete = (value) =>
    $$("input").find((input) => visible(input) && String(input.autocomplete || "").toLowerCase() === value) || null;

  const visibleNamed = (selector) => {
    const element = $(selector);
    return element && visible(element) ? element : null;
  };

  const firstInput = () =>
    visibleNamed("input[name='firstname']") || inputByAutocomplete("given-name") ||
    inputByLabel(/first name|given name/i);

  const lastInput = () =>
    visibleNamed("input[name='lastname']") || inputByAutocomplete("family-name") ||
    inputByLabel(/last name|surname|family name/i);

  const emailInput = () =>
    visibleNamed("input[name='reg_email__']") || inputByAutocomplete("email") ||
    inputByLabel(/mobile number or email|email/i);

  const passwordInput = () =>
    visibleNamed("input[name='reg_passwd__']") || inputByAutocomplete("new-password") ||
    visibleNamed("input[type='password']") || inputByLabel(/new password|password/i);

  const comboboxByLabel = (pattern) =>
    $$("[role='combobox']").find((element) => visible(element) &&
      pattern.test(element.getAttribute("aria-label") || textOf(element))) || null;

  const chooseCombobox = async (labelPattern, value) => {
    const combo = comboboxByLabel(labelPattern);
    if (!combo) return false;
    await clickElement(combo);
    await sleep(400);
    const target = String(value).toLowerCase();
    const option = $$("[role='option']").filter(visible)
      .find((element) => textOf(element).toLowerCase() === target);
    if (!option) return false;
    await clickElement(option);
    await sleep(250);
    return true;
  };

  const birthdayInput = () => {
    const direct = $$("input").find((input) => visible(input) &&
      /birthday|date of birth|birth date|\bdob\b|(?:^|\s)date(?:\s|$)|mm\/dd\/yyyy|dd\/mm\/yyyy/i.test(
        [input.getAttribute("aria-label"), input.name, input.placeholder, input.autocomplete]
          .filter(Boolean).join(" ")
      ));
    if (direct) return direct;
    if (!/what.s your (?:date of birth|birthday)|choose your date of birth/i.test(pageText())) return null;
    return $$("input").find((input) => visible(input) &&
      !/hidden|password|email|checkbox|radio|submit|search/i.test(input.type || "") &&
      !/email/i.test(input.name || "")
    ) || null;
  };

  const dateInput = () => $$("input[type='date']").find(visible) || null;

  const birthdaySelect = (label) => $$("select").find((select) => visible(select) &&
    new RegExp(label, "i").test(
      [select.name, select.id, select.getAttribute("aria-label")].filter(Boolean).join(" ")
    )) || null;

  const birthdayParts = (birthday) => {
    const raw = String(birthday || "1993-05-15").trim();
    const iso = raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    if (iso) return { year: iso[1], month: iso[2].padStart(2, "0"), day: iso[3].padStart(2, "0") };
    const dmy = raw.match(/^(\d{1,2})[\/. -](\d{1,2})[\/. -](\d{4})$/);
    if (dmy) return { year: dmy[3], month: dmy[2].padStart(2, "0"), day: dmy[1].padStart(2, "0") };
    return { year: "1993", month: "05", day: "15" };
  };

  const selectByOption = async (select, wanted) => {
    if (!select || !select.options) return false;
    const match = [...select.options].find((option) => {
      const text = String(option.textContent || "").trim().toLowerCase();
      const value = String(option.value || "").trim().toLowerCase();
      return wanted.some((item) => text === item.toLowerCase() || value === item.toLowerCase());
    });
    if (!match) return false;
    await setSelect(select, match.value);
    return Boolean(select.value);
  };

  const fillBirthday = async (birthday) => {
    const { year, month, day } = birthdayParts(birthday);
    const iso = `${year}-${month}-${day}`;
    const date = dateInput();
    if (date) {
      await setInput(date, iso);
      return Boolean(date.value);
    }
    const textInput = birthdayInput();
    if (textInput) {
      if (String(textInput.type || "").toLowerCase() === "date") {
        await setInput(textInput, iso);
        return Boolean(textInput.value);
      }
      const hint = [
        textInput.getAttribute("aria-label"), textInput.name,
        textInput.placeholder, textInput.autocomplete,
      ].filter(Boolean).join(" ");
      const dayFirst = Number(day) > 12 ||
        /dd\s*[\/.-]\s*mm/i.test(hint) || /day\s*[\/.-]\s*month/i.test(hint);
      await setInput(textInput, dayFirst ? `${day}/${month}/${year}` : `${month}/${day}/${year}`);
      return Boolean(textInput.value);
    }

    const allSelects = $$("select").filter(visible);
    const monthSelect = $("select[name='birthday_month']") || birthdaySelect("month") ||
      allSelects.find((select) => [...select.options].some((option) =>
        /^(january|february|march|april|may|june|july|august|september|october|november|december)$/i.test(String(option.textContent || "").trim())
      ));
    const daySelect = $("select[name='birthday_day']") || birthdaySelect("day") ||
      allSelects.find((select) => [...select.options].some((option) => /^(1|15|31)$/.test(String(option.value || option.textContent || "").trim())));
    const yearSelect = $("select[name='birthday_year']") || birthdaySelect("year") ||
      allSelects.find((select) => [...select.options].some((option) => /^19\d\d$/.test(String(option.value || option.textContent || "").trim())));
    if (monthSelect && daySelect && yearSelect) {
      const monthName = MONTH_NAMES[Number(month) - 1] || "May";
      await selectByOption(monthSelect, [monthName, month, String(Number(month))]);
      await selectByOption(daySelect, [String(Number(day)), day]);
      await selectByOption(yearSelect, [year]);
      return Boolean(monthSelect.value && daySelect.value && yearSelect.value);
    }

    const monthName = MONTH_NAMES[Number(month) - 1] || "May";
    const okMonth = await chooseCombobox(/select month|month/i, monthName);
    const okDay = await chooseCombobox(/select day|day/i, String(Number(day)));
    const okYear = await chooseCombobox(/select year|year/i, String(Number(year)));
    return okMonth && okDay && okYear;
  };

  const fillGender = async (gender) => {
    const value = String(gender || "2");
    const label = value === "1" ? "Female" : "Male";
    const radio = $$("[role='radio']").find((element) => visible(element) &&
      new RegExp(`^${label}$`, "i").test(element.getAttribute("aria-label") || textOf(element)));
    if (radio) {
      await clickElement(radio);
      return true;
    }
    const inputRadio = $(`input[name='sex'][value='${value}']`);
    if (inputRadio && visible(inputRadio)) {
      await clickElement(inputRadio);
      return true;
    }
    if (await chooseCombobox(/gender/i, label)) return true;
    const button = buttonByText(new RegExp(`^${label}$`, "i"));
    if (button) {
      await clickElement(button);
      return true;
    }
    return false;
  };

  const nextButton = () => buttonByText(/^(next|continue|submit|sign up|create account)$/i);

  const clickNext = async (wait = 1500) => {
    const button = nextButton();
    if (!button) return false;
    await clickElement(button);
    await sleep(wait);
    return true;
  };

  const twoFaSecretOnPage = () => {
    const text = pageText();
    const otp = text.match(/otpauth:\/\/[^\s"']+/i);
    if (otp) {
      try {
        const secret = new URL(otp[0]).searchParams.get("secret") || "";
        if (secret) return secret.toUpperCase();
      } catch (e) {}
    }
    const labelled = text.match(
      /(?:secret(?:\s*key)?|setup key|manual key|authentication key|2fa key)\s*[:=]?\s*([A-Z2-7]{4}(?:[ -][A-Z2-7]{4}){3,7})/i
    );
    if (labelled) {
      const parts = [];
      for (const part of labelled[1].trim().split(/[\s-]+/)) {
        if (/^(next|continue|done|enter|code|cancel|back|submit|verify|confirm)$/i.test(part)) break;
        if (!/^[A-Z2-7]{4}$/i.test(part)) break;
        parts.push(part.toUpperCase());
      }
      const clean = parts.join("");
      if (clean.length >= 16 && /^[A-Z2-7]+$/.test(clean)) return clean;
    }
    for (const element of $$("[href],[src],[data-href],[data-uri],[data-qr],[data-url]")) {
      const value = element.getAttribute("href") || element.getAttribute("src") ||
        element.getAttribute("data-href") || element.getAttribute("data-uri") ||
        element.getAttribute("data-qr") || element.getAttribute("data-url") || "";
      const match = String(value).match(/[?&]secret=([A-Z2-7]{16,})/i);
      if (match) return match[1].toUpperCase();
    }
    return "";
  };

  const revealTwoFaSecret = async () => {
    if (twoFaSecretOnPage()) return true;
    const patterns = [
      /can.t scan/i,
      /enter (?:the )?key manually/i,
      /setup key/i,
      /show (?:the )?key/i,
      /having trouble/i,
      /enter code manually/i,
    ];
    for (const pattern of patterns) {
      const button = buttonByText(pattern);
      if (button) {
        await clickElement(button);
        await sleep(900);
        if (twoFaSecretOnPage()) return true;
      }
    }
    return false;
  };

  const setupTwoFa = async (account) => {
    const deadline = Date.now() + 150000;
    let secret = "";
    let authClicked = false;
    while (Date.now() < deadline) {
      const text = pageText();
      if (secret && /two-factor authentication (?:is )?(?:on|enabled|set up)|2fa is (?:on|enabled)|authentication app (?:is )?(?:on|added|connected)|turn off (?:two-factor|2fa)/i.test(text)) {
        return { ok: true, secret };
      }

      if (!secret) {
        secret = twoFaSecretOnPage();
        if (!secret && await revealTwoFaSecret()) secret = twoFaSecretOnPage();
        if (secret) log("2FA key captured");
      }

      const password = $("input[type='password']");
      if (password && visible(password)) {
        await setInput(password, account.password);
        await clickNext(1500);
        continue;
      }

      if (secret) {
        const codeInput = findCodeInput();
        if (codeInput) {
          const code = await totpNow(secret, 30, 6);
          if (code) {
            await setInput(codeInput, code);
            await clickNext(1800);
            continue;
          }
        }
      }

      const auth = buttonByText(/authentication app|authenticator app|use an authentication app/i);
      if (auth && !authClicked) {
        authClicked = true;
        await clickElement(auth);
        await sleep(1000);
        continue;
      }
      const start = buttonByText(
        /^(get started|set up|set up two-factor authentication|use two-factor authentication|use authentication app|continue|next|add|manage authentication|enter code)$/i
      );
      if (start) {
        await clickElement(start);
        await sleep(1200);
        continue;
      }
      await sleep(1000);
    }
    return { ok: false, error: secret ? "2FA confirmation did not finish" : "2FA key was not found" };
  };

  const startTwoFa = async (account) => {
    if (!/2fac|two_factor|security/i.test(location.pathname) &&
        !/two-factor|authentication app|authenticator/i.test(pageText())) {
      location.href = FB_TWOFA_URL;
      return { ok: false, navigating: true };
    }
    return setupTwoFa(account);
  };

  const signupFirstName = () => {
    const named = $("input[name='firstname']");
    return named && visible(named) ? named : firstInput();
  };

  const waitForSignupForm = async (timeout = 20000) => {
    const deadline = Date.now() + timeout;
    let lastClick = 0;
    while (Date.now() < deadline) {
      const first = signupFirstName();
      if (first) return first;
      const getStarted = buttonByText(/^get started\b/i);
      if (getStarted && Date.now() - lastClick > FB_START_WAIT_MS) {
        lastClick = Date.now();
        log("clicking Get Started");
        await clickElement(getStarted);
        await sleep(FB_START_WAIT_MS);
        continue;
      }
      const create = buttonByText(/create new account/i);
      if (create && Date.now() - lastClick > FB_START_WAIT_MS) {
        lastClick = Date.now();
        log("clicking Create new account");
        await clickElement(create);
        await sleep(1500);
        continue;
      }
      await sleep(500);
    }
    return null;
  };

  const openSignupForm = async () => {
    const first = await waitFor(signupFirstName, 2500);
    if (first) return first;
    return await waitForSignupForm(20000);
  };

  const visibleInputs = () => $$("input").filter(visible);

  const switchToEmailSignup = async (account) => {
    if (account && account.phone) return false;
    if (!/what.s your mobile number|sign up with email address/i.test(pageText())) return false;
    const button = buttonByText(/^sign up with email address$/i);
    if (!button) return false;
    log("switching from mobile number to email signup");
    await clickElement(button);
    await sleep(700);
    return true;
  };

  const fillBirthdayIfVisible = async (account) => {
    if (birthdayInput()) return await fillBirthday(account.birthday);
    if (dateInput() || birthdaySelect("month") || birthdaySelect("day") || birthdaySelect("year")) {
      return await fillBirthday(account.birthday);
    }
    if (comboboxByLabel(/select month|month/i)) return await fillBirthday(account.birthday);
    return false;
  };

  const fillGenderIfVisible = async (account) => {
    const radio = $$("[role='radio']").find((element) => visible(element) &&
      /^(male|female)$/i.test(element.getAttribute("aria-label") || textOf(element)));
    if (radio) return await fillGender(account.gender);
    if (comboboxByLabel(/gender/i)) return await fillGender(account.gender);
    if ($("input[name='sex']") || buttonByText(/^(male|female|custom)$/i)) return await fillGender(account.gender);
    return false;
  };

  const digitsOnly = (value) => String(value || "").replace(/\D/g, "");

  const samePhone = (element, value) =>
    Boolean(element) && digitsOnly(element.value) === digitsOnly(value);

  const countryAliases = (account) => {
    const raw = String(account.country || "").replace(/\s+V\d+$/i, "").trim();
    const phone = String(account.phone || "");
    const byPhone = [
      [/^\+44/, "United Kingdom"], [/^\+39/, "Italy"], [/^\+49/, "Germany"],
      [/^\+880/, "Bangladesh"], [/^\+224/, "Guinea"],
    ].find(([re]) => re.test(phone));
    const name = byPhone ? byPhone[1] : raw;
    const map = {
      "united": ["United Kingdom", "UK", "GB", "+44", "44"],
      "united kingdom": ["United Kingdom", "UK", "GB", "+44", "44"],
      "italy": ["Italy", "IT", "+39", "39"],
      "germany": ["Germany", "DE", "+49", "49"],
      "bangladesh": ["Bangladesh", "BD", "+880", "880"],
      "guinea": ["Guinea", "GN", "+224", "224"],
    };
    return map[name.toLowerCase()] || [name, raw].filter(Boolean);
  };

  const selectCountry = async (account) => {
    if (!account.phone) return false;
    const aliases = countryAliases(account).map((item) => String(item).toLowerCase());
    const selects = $$("select").filter(visible).filter((select) => {
      const hint = [select.name, select.id, select.getAttribute("aria-label"), select.autocomplete]
        .filter(Boolean).join(" ");
      return /country|phone|dial/i.test(hint);
    });
    for (const select of selects) {
      const match = [...select.options].find((option) => {
        const text = String(option.textContent || "").toLowerCase();
        const value = String(option.value || "").toLowerCase();
        return aliases.some((alias) => text === alias || value === alias ||
          text.includes(alias) || value.includes(alias));
      });
      if (match) {
        await setSelect(select, match.value);
        log("Facebook phone country: " + String(match.textContent || "").trim());
        return true;
      }
    }
    const combo = comboboxByLabel(/country|phone country|country code/i);
    if (combo) {
      await clickElement(combo);
      await sleep(350);
      const option = $$("[role='option']").filter(visible).find((item) => {
        const text = textOf(item).toLowerCase();
        return aliases.some((alias) => text === alias || text.includes(alias));
      });
      if (option) {
        await clickElement(option);
        log("Facebook phone country: " + textOf(option));
        return true;
      }
    }
    return false;
  };

  const fillCurrentStep = async (account) => {
    let filled = false;
    const first = firstInput();
    if (first && first.value !== account.firstName) {
      await setInput(first, account.firstName);
      filled = true;
    }
    const last = lastInput();
    if (last && last.value !== account.lastName) {
      await setInput(last, account.lastName);
      filled = true;
    }
    const contact = String(account.phone || account.email || "");
    const email = emailInput();
    const emailSame = account.phone ? samePhone(email, contact) : Boolean(email) && email.value === contact;
    if (email && !emailSame) {
      await setInput(email, contact);
      filled = true;
    }
    const mobile = account.phone ? mobileNumberInput() : null;
    if (mobile && !samePhone(mobile, contact)) {
      await setInput(mobile, contact);
      filled = true;
    }
    if (account.phone && await selectCountry(account)) filled = true;
    if (!account.phone) {
      const emailConfirm = visibleNamed("input[name='reg_email_confirmation__']");
      if (emailConfirm && emailConfirm.value !== contact) {
        await setInput(emailConfirm, contact);
        filled = true;
      }
    }
    const password = passwordInput();
    if (password && password.value !== account.password) {
      await setInput(password, account.password);
      filled = true;
    }
    const passwordConfirm = visibleNamed("input[name='reg_passwd__2']");
    if (passwordConfirm && passwordConfirm.value !== account.password) {
      await setInput(passwordConfirm, account.password);
      filled = true;
    }
    if (await fillBirthdayIfVisible(account)) filled = true;
    if (await fillGenderIfVisible(account)) filled = true;
    return filled;
  };

  const hasEmptyKnownField = (account) => {
    const checks = [
      [firstInput(), account.firstName],
      [lastInput(), account.lastName],
      [emailInput(), String(account.phone || account.email || "")],
      [account.phone ? mobileNumberInput() : null, String(account.phone || "")],
      [passwordInput(), account.password],
    ];
    return checks.some(([element, value]) => {
      if (!element || !visible(element)) return false;
      if (account.phone && (element === mobileNumberInput() || element === emailInput())) {
        return !samePhone(element, value);
      }
      return String(element.value || "") !== String(value);
    });
  };

  const PAGE_CHECK_MS = 5000;

  const mobileNumberInput = () =>
    inputByLabel(/mobile number|phone number/i) || visibleNamed("input[type='tel']");

  const hasBirthday = () =>
    Boolean(birthdayInput() || dateInput() || birthdaySelect("month") ||
      birthdaySelect("day") || birthdaySelect("year") || comboboxByLabel(/select month|month/i));

  const hasGender = () =>
    Boolean($$("[role='radio']").find((element) => visible(element) &&
      /^(male|female)$/i.test(element.getAttribute("aria-label") || textOf(element))) ||
      comboboxByLabel(/gender/i) || $("input[name='sex']") ||
      buttonByText(/^(male|female|custom)$/i));

  const startButton = () =>
    buttonByText(/^get started\b/i) || buttonByText(/create new account/i);

  const agreeButton = () =>
    buttonByText(/^(i agree|agree|accept|allow all|ok|got it)$/i) ||
    buttonByText(/i agree/i);

  const dismissButton = () =>
    buttonByText(/^(not now|not right now|later|skip|no thanks|close|dismiss)$/i) ||
    buttonByText(/not now/i);

  const safeButton = () =>
    buttonByText(/^(continue|next|ok|got it|done|allow|accept|agree|i agree|not now|not right now|skip|later|close|dismiss)$/i);

  const handlePagePrompts = async () => {
    const agree = agreeButton();
    if (agree) {
      log("Facebook terms page — clicking " + textOf(agree));
      await clickElement(agree);
      await sleep(600);
      return true;
    }
    const dismiss = dismissButton();
    if (dismiss) {
      log("Facebook save-login page — clicking " + textOf(dismiss));
      await clickElement(dismiss);
      await sleep(500);
      return true;
    }
    return false;
  };

  const pageFacts = () => ({
    code: Boolean(findCodeInput()),
    error: errorText(),
    mobile: Boolean(mobileNumberInput()) && !emailInput(),
    first: Boolean(firstInput()),
    last: Boolean(lastInput()),
    birthday: hasBirthday(),
    gender: hasGender(),
    email: Boolean(emailInput()),
    password: Boolean(passwordInput()),
    next: Boolean(nextButton()),
    start: Boolean(startButton()),
    agree: Boolean(agreeButton()),
    dismiss: Boolean(dismissButton()),
  });

  const pageHasFields = (state) =>
    Boolean(state.first || state.last || state.birthday || state.gender ||
      state.email || state.password);

  const pageLabel = (state) => {
    const parts = [];
    if (state.code) parts.push("code");
    if (state.error) parts.push("error");
    if (state.mobile) parts.push("mobile number");
    if (state.first || state.last) parts.push("name");
    if (state.birthday) parts.push("birthday");
    if (state.gender) parts.push("gender");
    if (state.email) parts.push("email");
    if (state.password) parts.push("password");
    if (state.next) parts.push("next");
    if (state.start) parts.push("start");
    if (state.agree) parts.push("terms");
    if (state.dismiss) parts.push("save login");
    return parts.join(" + ") || "unknown";
  };

  const resetVisibleInputs = async () => {
    for (const input of visibleInputs()) {
      if (String(input.value || "") !== "") await setInput(input, "");
    }
  };

  const handlePageError = async (account, text) => {
    log("Facebook error page: " + text);
    if (/email is already|suspended|disabled|confirm your identity/i.test(text)) {
      throw new Error("Facebook rejected the signup: " + text);
    }
    if (/please enter a valid|invalid/i.test(text)) {
      log("Facebook validation error — clearing and filling again");
      await resetVisibleInputs();
      await fillCurrentStep(account);
      await sleep(500);
      const next = nextButton();
      if (next) {
        log("Facebook validation error — clicking Next again");
        await clickElement(next);
        await sleep(1200);
      }
      return "retry";
    }
    const retry = buttonByText(/^(try again|retry|back|ok|continue)$/i);
    if (retry) {
      log("Facebook error page — clicking " + textOf(retry));
      await clickElement(retry);
      await sleep(1500);
      return "retry";
    }
    return "wait";
  };

  const mobileConfirmPage = () =>
    /confirm your (?:mobile|phone) number|choose how you want to confirm|confirm your number/i.test(pageText());

  const smsOptionText = (value) => /send code via sms|send code by sms|send.*\bsms\b|\bsms\b.*code/i.test(value);

  const smsConfirmOption = () => {
    const direct = $$("[role='radio'], label, button, [role='button']").filter(visible);
    for (const element of direct) {
      const hint = [textOf(element), element.getAttribute("aria-label"), element.value]
        .filter(Boolean).join(" ");
      if (smsOptionText(hint)) return element;
    }
    for (const input of $$("input[type='radio']").filter(visible)) {
      const parent = input.closest("label, [role='radio']");
      const hint = [
        input.getAttribute("aria-label"), input.value, parent ? textOf(parent) : "",
      ].filter(Boolean).join(" ");
      if (smsOptionText(hint)) return input;
    }
    // Some mobile builds render the choices as plain divs/spans.
    return $$("div, span, p").filter(visible)
      .filter((element) => smsOptionText(textOf(element)))
      .sort((a, b) => textOf(a).length - textOf(b).length)[0] || null;
  };

  const chooseSmsConfirmation = async () => {
    if (!mobileConfirmPage()) return false;
    const sms = smsConfirmOption();
    if (!sms) return false;
    log("Facebook confirmation: selecting Send code via SMS");
    const radio = sms.matches("input[type='radio']") ? sms : sms.querySelector("input[type='radio']");
    await clickElement(radio || sms);
    await sleep(500);
    const button = buttonByText(/^(continue|next|send code)$/i);
    if (button) {
      await clickElement(button);
      await sleep(1000);
    }
    return true;
  };

  const actOnPage = async (account) => {
    const state = pageFacts();
    log("Facebook page: " + pageLabel(state));

    if (await chooseSmsConfirmation()) return "retry";
    if (state.code && !state.birthday) return "code";
    if (state.error) return await handlePageError(account, state.error);
    if (state.mobile) {
      if (await switchToEmailSignup(account)) return "retry";
    }
    if (state.agree || state.dismiss) {
      await handlePagePrompts();
      return "retry";
    }
    if (state.start) {
      const button = startButton();
      log("Facebook page: clicking " + textOf(button));
      await clickElement(button);
      await waitFor(() => pageLabel(pageFacts()) !== pageLabel(state), 2500, 150);
      return "retry";
    }

    await fillCurrentStep(account);
    const before = pageLabel(pageFacts());

    const next = nextButton();
    if (next) {
      if (hasEmptyKnownField(account)) {
        log("Facebook page: visible fields still empty — filling again");
        await fillCurrentStep(account);
      }
      log("Facebook page: clicking Next on " + before);
      await clickElement(next);
      await waitFor(() => pageLabel(pageFacts()) !== before, 2500, 150);
      return "retry";
    }

    if (!pageHasFields(state)) {
      const safe = safeButton();
      if (safe) {
        log("Facebook page: clicking " + textOf(safe));
        await clickElement(safe);
        await waitFor(() => pageLabel(pageFacts()) !== pageLabel(state), 2000, 150);
        return "retry";
      }
      await sleep(1200);
      const cookies = await bg("fb.cookies");
      if (cookies && cookies.ok !== false && cookies.uid) return "done";
      log("Facebook page: no fields or button — waiting for the page to settle");
    }
    return "wait";
  };

  const fillSignupForm = async (account) => {
    if (!signupFirstName() && !visibleInputs().length) {
      const firstName = await openSignupForm();
      if (!firstName) throw new Error("Facebook signup form did not appear");
    }

    const deadline = Date.now() + 90000;
    let lastPage = "";
    let unchanged = 0;
    for (let step = 0; step < 60 && Date.now() < deadline; step++) {
      await dismissConsent();
      const action = await actOnPage(account);
      if (action === "code" || action === "done") return;
      const current = pageLabel(pageFacts());
      if (lastPage && current === lastPage) {
        unchanged += 1;
        log("Facebook page unchanged — retrying " + current);
        for (let tick = 0; tick < PAGE_CHECK_MS / 500; tick++) await sleep(500);
        if (unchanged >= 4) throw new Error("Facebook signup page is stuck");
      } else {
        unchanged = 0;
        await sleep(150);
      }
      lastPage = current;
    }

    if (!findCodeInput() && !emailInput() && !passwordInput()) {
      throw new Error("Facebook signup form stopped advancing");
    }
  };

  const usedCodes = new Set();

  const readCode = async (since) => {
    const state = await bg("fb.mail.read");
    if (!state || state.ok === false) return "";
    const codes = (state.codes || []).filter((item) => item && item.code && !usedCodes.has(item.code));
    const fresh = codes.find((item) => !since || Number(item.at || 0) >= since);
    const hit = fresh || codes[0];
    if (!hit) return "";
    usedCodes.add(hit.code);
    return hit.code;
  };

  const resendCode = async () => {
    const button = buttonByText(/resend|send a new code|get a new code|didn.t get|didn.t receive/i);
    if (button) {
      log("requesting a new email code");
      await clickElement(button);
      await sleep(2000);
    }
  };

  const waitForCode = async (since, account) => {
    if (account && account.phone) {
      const stored = await chrome.storage.local.get(["fb_otp_wait_ms"]).catch(() => ({}));
      const waitMs = Math.max(5000, Number(stored.fb_otp_wait_ms) || OTP_WAIT_MS);
      const deadline = Date.now() + waitMs;
      progress("waiting for code", "Waiting up to " + Math.round(waitMs / 1000) + "s for the Facebook SMS code");
      while (Date.now() < deadline) {
        const remaining = Math.max(5000, deadline - Date.now());
        const reply = await bg("fb.sms.code", { timeout: remaining });
        if (reply && reply.ok && reply.code) {
          log("SMS code received from the bot");
          return reply.code;
        }
        await sleep(2000);
      }
      return "";
    }
    await bg("fb.mail.warm");
    for (let round = 1; round <= CODE_ROUNDS; round++) {
      progress("waiting for code", "Waiting for the Facebook email code (" + round + "/" + CODE_ROUNDS + ")");
      const deadline = Date.now() + CODE_WAIT_MS;
      while (Date.now() < deadline) {
        const code = await readCode(since);
        if (code) {
          log("email code received");
          return code;
        }
        await sleep(2500);
      }
      if (round < CODE_ROUNDS) await resendCode();
    }
    return "";
  };

  const setCodeValue = async (input, value) => {
    if (!input) return false;
    await setInput(input, value);
    if (String(input.value || "") === String(value)) return true;
    input.focus();
    try {
      input.select();
      document.execCommand("insertText", false, String(value));
    } catch (e) {}
    input.dispatchEvent(new InputEvent("input", {
      bubbles: true, data: String(value), inputType: "insertText",
    }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
    return String(input.value || "") === String(value);
  };

  const submitCode = async (code) => {
    const value = String(code || "").trim();
    const split = confirmationPage()
      ? $$("input").filter((input) => visible(input) && !birthdayLikeInput(input) &&
        Number(input.maxLength) === 1)
      : [];
    if (split.length >= value.length && value.length > 1) {
      for (let index = 0; index < value.length; index++) {
        await setCodeValue(split[index], value[index]);
      }
    } else {
      const input = findCodeInput();
      if (!input) throw new Error("Facebook code input was not found");
      const ok = await setCodeValue(input, value);
      if (!ok) log("Facebook code input did not accept the code; trying Next anyway");
    }
    const button = submitButton() || buttonByText(/^(next|continue|confirm|submit)$/i);
    if (button) {
      await clickElement(button);
    } else {
      const input = findCodeInput();
      if (input) {
        input.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, key: "Enter", keyCode: 13 }));
        input.dispatchEvent(new KeyboardEvent("keyup", { bubbles: true, key: "Enter", keyCode: 13 }));
      }
    }
    await sleep(800);
  };

  const readCookies = async () => {
    const result = await bg("fb.cookies");
    return result && result.ok !== false ? result : { uid: "", cookie: "" };
  };

  const ensureLoggedIn = async (account) => {
    if (!/\/login/i.test(location.pathname)) return false;
    const email = $("input[name='email']") || inputByLabel(/email|phone/i);
    const password = $("input[name='pass']") || $("input[type='password']");
    if (!email || !password) return false;
    log("signing in with the new account");
    await setInput(email, String(account.phone || account.email || ""));
    await setInput(password, account.password);
    const button = submitButton() || buttonByText(/^(log in|login|sign in)$/i);
    if (button) await clickElement(button);
    return true;
  };

  const waitForAccount = async (account, since) => {
    const deadline = Date.now() + FLOW_TIMEOUT_MS;
    let codeTries = 0;
    let loginTries = 0;
    while (Date.now() < deadline) {
      if (await handlePagePrompts()) {
        await sleep(800);
        continue;
      }

      if (await chooseSmsConfirmation()) {
        await sleep(800);
        continue;
      }

      const codeInput = findCodeInput();
      if (codeInput) {
        if (codeTries >= CODE_ROUNDS) throw new Error("OTP_TIMEOUT: Facebook code did not arrive");
        codeTries += 1;
        const code = await waitForCode(since, account);
        if (!code) throw new Error("OTP_TIMEOUT: Facebook code did not arrive");
        await submitCode(code);
        await sleep(1200);
        continue;
      }

      const error = errorText();
      if (error) throw new Error("Facebook rejected the signup: " + error);

      // Never read an old c_user cookie while the signup or confirmation page
      // is still showing. That cookie belongs to the previous session.
      if (confirmationPage() || mobileConfirmPage() || (!codeTries && signupSurface())) {
        await sleep(800);
        continue;
      }

      const cookies = await readCookies();
      if (cookies.uid) return cookies;

      if (loginTries < 1 && await ensureLoggedIn(account)) {
        loginTries += 1;
        await sleep(3000);
        continue;
      }

      const next = submitButton();
      if (next && /continue|next|confirm|ok/i.test(textOf(next))) {
        await clickElement(next);
      }
      await sleep(800);
    }
    throw new Error("Facebook account was not created before the timeout");
  };

  const finish = async (account, cookies) => {
    if (!cookies.uid || !cookies.cookie) throw new Error("Facebook session cookie was not found");
    await chrome.storage.local.set({
      fb_task: { active: false, account, uid: cookies.uid, verified: true, repair: 0, at: Date.now() },
    });
    progress("submitting", "Sending the UID and cookie to the bot");
    await bg("fb.created", { uid: cookies.uid, cookie: cookies.cookie, account });
  };

  const signupSurface = () =>
    /\/reg|\/r\.php|\/ig\/login_via\/app/i.test(location.pathname + location.search) ||
    !!signupFirstName() ||
    !!buttonByText(/^get started\b/i) ||
    !!buttonByText(/create new account/i);

  const run = async (account) => {
    if (!account || !(account.phone || account.email) || !account.password) throw new Error("Facebook account details are incomplete");
    await dismissConsent();
    if (findCodeInput() || confirmationPage() || mobileConfirmPage()) {
      progress("waiting for code", "Resuming the Facebook code step");
      const cookies = await waitForAccount(account, Date.now() - 60000);
      await finish(account, cookies);
      return;
    }
    if (!signupSurface()) {
      progress("opening signup", "Opening the Facebook signup page");
      location.href = FB_SIGNUP;
      return;
    }

    progress("filling form", "Creating the Facebook account");
    // Resume from the current step when the page already has fields or a
    // button. Only wait for a fresh form when the page is still blank.
    await sleep(FB_START_WAIT_MS);
    if (!signupFirstName() && !visibleInputs().length) {
      const ready = await waitForSignupForm(15000);
      if (!ready) throw new Error("Facebook signup form did not appear after the 5s wait");
    }
    const since = Date.now() - FB_START_WAIT_MS;
    await fillSignupForm(account);
    const cookies = await waitForAccount(account, since);
    await finish(account, cookies);
  };

  let running = false;

  const FIXABLE_ERROR = /stuck|unchanged|validation|invalid|code|confirmation|stopped advancing|did not arrive|code input|visible fields still empty/i;
  const MAX_REPAIRS = 3;

  const start = async (account) => {
    if (running) return;
    running = true;
    try {
      const stored = await chrome.storage.local.get(["fb_task"]).catch(() => ({}));
      const previous = stored.fb_task || {};
      let repair = previous.active ? Number(previous.repair || 0) : 0;
      while (true) {
        await chrome.storage.local.set({ fb_task: { active: true, account, repair, at: Date.now() } });
        try {
          await run(account);
          return;
        } catch (error) {
          const message = error && error.message ? error.message : String(error);
          if (/OTP_TIMEOUT|code did not arrive/i.test(message)) {
            log("OTP timeout — restarting Facebook signup");
            progress("restarting", "No OTP after 2 minutes; restarting Facebook signup…");
            running = false;
            const storedTask = await chrome.storage.local.get(["fb_task_type"]).catch(() => ({}));
            const result = await bg("fb.preset", {
              task: storedTask.fb_task_type === "twofa" ? "twofa" : "cookies",
            }).catch((e) => ({ ok: false, error: e.message || String(e) }));
            if (!result || result.ok === false) {
              await bg("fb.clearSite").catch(() => null);
              location.href = FB_SIGNUP;
            }
            return;
          }
          if (/email is already|suspended|disabled|confirm your identity|invalid password/i.test(message)) {
            log("flow stopped: " + message);
            progress("error", message);
            await chrome.storage.local.set({ fb_task: { active: false, account, error: message, repair: 0, at: Date.now() } });
            return;
          }
          if (FIXABLE_ERROR.test(message) && repair < MAX_REPAIRS) {
            repair += 1;
            log("repairing current step " + repair + "/" + MAX_REPAIRS + " after: " + message);
            progress("repairing", "Fixing the current Facebook step (" + repair + "/" + MAX_REPAIRS + ")");
            await chrome.storage.local.set({ fb_task: { active: true, account, repair, at: Date.now() } });
            await sleep(1500);
            continue;
          }
          const reason = FIXABLE_ERROR.test(message)
            ? "3 repairs failed"
            : "unknown error";
          log("restarting signup from the start (" + reason + "): " + message);
          progress("restarting", "Restarting Facebook signup from the start…");
          await chrome.storage.local.set({ fb_task: { active: true, account, repair: 0, at: Date.now() } });
          await sleep(1000);
          location.href = FB_SIGNUP;
          return;
        }
      }
    } finally {
      running = false;
    }
  };

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (!message) return false;
    if (message.action === "fbStop") {
      running = false;
      chrome.storage.local.set({ fb_task: { active: false, account: null, at: Date.now() } }).catch(() => {});
      sendResponse({ ok: true });
      return true;
    }
    if (message.action === "fb2faSetup") {
      startTwoFa(message.account)
        .then(sendResponse)
        .catch((error) => sendResponse({ ok: false, error: error && error.message ? error.message : String(error) }));
      return true;
    }
    if (message.action !== "fbCreate") return false;
    start(message.account);
    sendResponse({ ok: true, started: true });
    return true;
  });


  /* ---------------- floating Facebook task menu ---------------- */

  const mountMenu = () => {
    if (document.getElementById("fab")) return;
    const root = document.createElement("div");
    root.id = "fb-menu-root";
    root.style.cssText = "all:initial;position:fixed;z-index:2147483647;right:18px;bottom:18px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif;";
    root.innerHTML = `
      <style>
        #fab{width:56px;height:56px;border-radius:50%;border:1px solid rgba(255,255,255,.18);background:#1877f2;color:#fff;font-size:24px;cursor:pointer;box-shadow:0 8px 30px rgba(0,0,0,.45);display:flex;align-items:center;justify-content:center}
        #fab:hover{transform:scale(1.05)}
        #panel{position:absolute;right:0;bottom:68px;width:250px;background:#111827;color:#f9fafb;border:1px solid rgba(255,255,255,.12);border-radius:14px;padding:12px;box-shadow:0 18px 50px rgba(0,0,0,.55);font-size:12px}
        #panel[hidden]{display:none}
        #panel h3{margin:0 0 8px;font-size:13px;font-weight:600;color:#93c5fd}
        #panel .fb-row{display:flex;gap:6px;margin-top:6px}
        #panel button{flex:1;border:1px solid rgba(255,255,255,.16);background:rgba(255,255,255,.08);color:#f9fafb;border-radius:8px;padding:7px 8px;font-size:11px;cursor:pointer}
        #panel button:hover{background:rgba(255,255,255,.16)}
        #panel button.primary{background:#1877f2;border-color:#1877f2}
        #panel button.danger{color:#fca5a5;border-color:rgba(252,165,165,.35)}
        #fb-status{margin-top:8px;color:#cbd5e1;line-height:1.35;word-break:break-word;max-height:80px;overflow:auto}
        #fb-log{margin:8px 0 0;padding:8px;max-height:190px;overflow:auto;white-space:pre-wrap;word-break:break-word;background:#0b1220;border:1px solid rgba(255,255,255,.12);border-radius:8px;color:#cbd5e1;font:10px/1.45 ui-monospace,SFMono-Regular,Menlo,monospace}
        #fb-log[hidden]{display:none}
      </style>
      <div id="panel" hidden>
        <h3>Facebook task</h3>
        <div class="fb-row"><button class="primary" id="fb-run">Run cookies</button><button class="primary" id="fb-run-2fa">Run 2FA</button></div>
        <div class="fb-row"><button id="fb-cookies">Copy cookies</button><button id="fb-cancel" class="danger">❌ Cancel</button></div>
        <div class="fb-row"><button id="fb-force" class="danger">Force stop</button></div>
        <div class="fb-row"><button id="fb-log-toggle">Show logs</button><button id="fb-log-refresh">Full log</button><button id="fb-log-copy">Copy logs</button><button id="fb-log-clear">Clear</button></div>
        <pre id="fb-log" hidden></pre>
        <div id="fb-status">ready</div>
      </div>
      <button id="fab" type="button" aria-label="Open Facebook task menu" aria-expanded="false">⚙️</button>`;
    document.documentElement.appendChild(root);
    const fab = root.querySelector("#fab");
    const panel = root.querySelector("#panel");
    const status = root.querySelector("#fb-status");
    const toggle = (open) => {
      panel.hidden = !open;
      fab.setAttribute("aria-expanded", open ? "true" : "false");
      fab.textContent = open ? "✕" : "⚙️";
    };
    fab.addEventListener("click", (event) => {
      event.stopPropagation();
      toggle(panel.hidden);
    });
    panel.addEventListener("click", (event) => event.stopPropagation());
    const run = async (task) => {
      status.textContent = "starting " + task + "…";
      const result = await bg("fb.preset", { task });
      status.textContent = result && result.error ? result.error : (result && result.status) || "started";
    };
    root.querySelector("#fb-run").addEventListener("click", () => run("cookies"));
    root.querySelector("#fb-run-2fa").addEventListener("click", () => run("twofa"));
    root.querySelector("#fb-cancel").addEventListener("click", async () => {
      status.textContent = "cancelling…";
      await bg("fb.cancel");
      status.textContent = "cancelled";
    });
    root.querySelector("#fb-force").addEventListener("click", async () => {
      status.textContent = "forcing…";
      await bg("fb.force");
      status.textContent = "forced";
    });
    const logNode = root.querySelector("#fb-log");
    fbLogNode = logNode;
    renderFbLog();
    const logToggle = root.querySelector("#fb-log-toggle");
    logToggle.addEventListener("click", () => {
      logNode.hidden = !logNode.hidden;
      logToggle.textContent = logNode.hidden ? "Show logs" : "Hide logs";
      if (!logNode.hidden) renderFbLog();
    });
    root.querySelector("#fb-log-refresh").addEventListener("click", async () => {
      const result = await bg("getLogs");
      if (result && Array.isArray(result.logs)) {
        fbLogStore.clear();
        for (const item of result.logs) {
          if (item && item.msg) fbLogStore.push(item.msg);
        }
        renderFbLog();
        status.textContent = "full log loaded";
      }
    });
    root.querySelector("#fb-log-copy").addEventListener("click", async () => {
      const ok = await Shared.copyText(logNode.textContent || "");
      status.textContent = ok ? "logs copied" : "could not copy logs";
    });
    root.querySelector("#fb-log-clear").addEventListener("click", async () => {
      fbLogStore.clear();
      renderFbLog();
      await bg("clearLogs");
      status.textContent = "logs cleared";
    });
    root.querySelector("#fb-cookies").addEventListener("click", async () => {
      const result = await bg("fb.cookies");
      if (result && result.cookie) {
        await navigator.clipboard.writeText(result.cookie).catch(() => {});
        status.textContent = "cookies copied (" + (result.names || []).length + " names)";
      } else {
        status.textContent = "no cookies";
      }
    });
    chrome.runtime.onMessage.addListener((message) => {
      if (!message || message.action !== "fb.updated" || !message.state) return;
      const state = message.state;
      status.textContent = [state.status, state.message, state.error].filter(Boolean).join(" — ") || "ready";
      fab.style.background = state.completed ? "#16a34a" : state.error ? "#dc2626" : "#1877f2";
    });
    chrome.storage.local.get(["fb_last"]).then((stored) => {
      const state = stored.fb_last;
      if (state) status.textContent = [state.status, state.message, state.error].filter(Boolean).join(" — ") || "ready";
    }).catch(() => {});
  };

  mountMenu();

  (async () => {
    const stored = await chrome.storage.local.get(["fb_task"]).catch(() => ({}));
    const task = stored.fb_task;
    if (!task || !task.active || !task.account) return;
    if (!/facebook\.com$/i.test(location.hostname)) return;
    if (/2fac|two_factor|security/i.test(location.pathname)) return;
    if (findCodeInput() || confirmationPage() || mobileConfirmPage()) {
      await waitForAccount(task.account, 0).catch(() => {});
      return;
    }
    if (signupSurface()) {
      await start(task.account);
      return;
    }
    const cookies = await readCookies();
    if (cookies.uid && cookies.cookie) {
      await finish(task.account, cookies).catch(() => {});
      return;
    }
    // A code submit can redirect away from /reg; wait for the session instead of
    // starting a second signup on the landing page.
    if (!signupSurface()) {
      const deadline = Date.now() + 30000;
      while (Date.now() < deadline) {
        await sleep(1500);
        const next = await readCookies();
        if (next.uid && next.cookie) {
          await finish(task.account, next).catch(() => {});
          return;
        }
      }
      return;
    }
    await start(task.account);
  })();
})();


/**
 * Facebook OTP farm worker.
 *
 * Drives the mobile Facebook signup wizard up to the SMS confirmation screen.
 * The background worker supplies a generated identity and one number from the
 * current three-number batch. The worker stops at the code screen; the
 * background resets all windows after the first OTP or the batch timeout.
 */
(() => {
  if (!/(^|\.)facebook\.com$/i.test(location.hostname)) return;
  const chrome = globalThis.__igbChromeContent || globalThis.chrome;
  const Shared = window.IGShared;
  if (!Shared) return;
  const {
    sleep, $, $$, visible, textOf, waitFor, setInput, setSelect, clickElement, buttonByText,
  } = Shared;

  const FB_SIGNUP = "https://www.facebook.com/reg/";
  const MONTHS = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December",
  ];

  const task = { index: 0, account: null, phone: "", code: "", stage: "idle" };

  const pageText = () => textOf(document.body);
  const sendStatus = (stage, message, extra = {}) => {
    task.stage = stage;
    chrome.runtime.sendMessage({
      action: "fbFarm.window",
      index: task.index,
      stage,
      message: String(message || ""),
      phone: task.phone,
      code: task.code,
      ...extra,
    }).catch(() => {});
  };

  const inputHint = (input) => [
    input.name, input.id, input.getAttribute("aria-label"),
    input.placeholder, input.autocomplete,
  ].filter(Boolean).join(" ");

  const visibleNamed = (selector) => {
    const element = $(selector);
    return element && visible(element) ? element : null;
  };

  const inputByLabel = (pattern) =>
    $$("input").find((input) => visible(input) && pattern.test(inputHint(input))) || null;

  const firstInput = () =>
    visibleNamed("input[name='firstname']") ||
    $$("input").find((input) => visible(input) && String(input.autocomplete || "").toLowerCase() === "given-name") ||
    inputByLabel(/first name|given name/i);

  const lastInput = () =>
    visibleNamed("input[name='lastname']") ||
    $$("input").find((input) => visible(input) && String(input.autocomplete || "").toLowerCase() === "family-name") ||
    inputByLabel(/last name|surname|family name/i);

  const passwordInput = () =>
    visibleNamed("input[name='reg_passwd__']") ||
    visibleNamed("input[type='password']") ||
    inputByLabel(/new password|password/i);

  const contactInput = () =>
    visibleNamed("input[name='reg_email__']") ||
    visibleNamed("input[type='tel']") ||
    inputByLabel(/mobile number|phone number|email address|email/i);

  const dateInput = () => $$("input[type='date']").find(visible) || null;

  const birthdayInput = () => $$("input").find((input) => visible(input) &&
    /birthday|date of birth|birth date|\bdob\b|mm\/dd\/yyyy|dd\/mm\/yyyy/i.test(inputHint(input))) || null;

  const birthdaySelect = (label) => $$("select").find((select) => visible(select) &&
    new RegExp(label, "i").test(
      [select.name, select.id, select.getAttribute("aria-label")].filter(Boolean).join(" ")
    )) || null;

  const nextButton = () => buttonByText(/^(next|continue|submit|sign up|create account)$/i);

  const pageKind = () => {
    const text = pageText();
    if (/enter the confirmation code|confirmation code/i.test(text)) return "code";
    if (/confirm your (?:mobile|phone) number|choose how you want to confirm/i.test(text)) return "confirm";
    if (/save your login info/i.test(text)) return "save";
    if (/agree to facebook.s terms|terms and policies/i.test(text)) return "terms";
    if (/create a password/i.test(text)) return "password";
    if (/what.s your mobile number|enter a mobile number/i.test(text)) return "phone";
    if (/what.s your gender/i.test(text)) return "gender";
    if (/what.s your (?:date of birth|birthday)|choose your date of birth/i.test(text)) return "birthday";
    if (/what.s your name/i.test(text)) return "name";
    if (/get started on facebook|get started with a meta account/i.test(text)) return "home";
    if (firstInput() || lastInput()) return "form";
    return "unknown";
  };

  const rejectionText = () => {
    const text = pageText();
    const match = text.match(
      /(?:phone number|mobile number).{0,80}recently used[^.]*|recently used to verify[^.]*|try a different number|something went wrong[^.]*|please enter a valid[^.]*/i
    );
    return match ? match[0].trim() : "";
  };

  const findCodeInput = () => {
    const named = [
      $("input[name='email_confirmation_code']"),
      $("input[name='confirmation_code']"),
      $("input[autocomplete='one-time-code']"),
    ].find(visible);
    if (named) return named;
    const described = $$("input").find((input) => visible(input) && (
      /code|confirmation/i.test(inputHint(input)) ||
      String(input.inputMode || "").toLowerCase() === "numeric" ||
      Number(input.maxLength) === 5 ||
      Number(input.maxLength) === 6
    ));
    if (described) return described;
    return $$("input").find((input) => visible(input) &&
      !/hidden|password|checkbox|radio|submit|search/i.test(input.type || "")) || null;
  };

  const setCodeValue = async (input, value) => {
    if (!input) return false;
    await setInput(input, value);
    if (String(input.value || "") === String(value)) return true;
    input.focus();
    try {
      input.select();
      document.execCommand("insertText", false, String(value));
    } catch (e) {}
    input.dispatchEvent(new InputEvent("input", {
      bubbles: true, data: String(value), inputType: "insertText",
    }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
    return String(input.value || "") === String(value);
  };

  const submitCode = async (code) => {
    const value = String(code || "").trim();
    const split = $$("input").filter((input) => visible(input) && Number(input.maxLength) === 1);
    if (split.length >= value.length && value.length > 1) {
      for (let index = 0; index < value.length; index += 1) {
        await setCodeValue(split[index], value[index]);
      }
    } else {
      await setCodeValue(findCodeInput(), value);
    }
    const button = nextButton() || buttonByText(/^(verify|confirm|submit)$/i);
    if (button) await clickElement(button);
  };

  const smsOption = () => {
    const candidates = $$("[role='radio'], label, button, [role='button']").filter(visible);
    for (const element of candidates) {
      const hint = [textOf(element), element.getAttribute("aria-label"), element.value]
        .filter(Boolean).join(" ");
      if (/send code via sms|send code by sms|send.*\bsms\b|\bsms\b.*code/i.test(hint)) return element;
    }
    for (const input of $$("input[type='radio']").filter(visible)) {
      const parent = input.closest("label, [role='radio']");
      const hint = [input.getAttribute("aria-label"), input.value, parent ? textOf(parent) : ""]
        .filter(Boolean).join(" ");
      if (/send code via sms|send code by sms|send.*\bsms\b|\bsms\b.*code/i.test(hint)) return input;
    }
    return $$("div, span, p").filter(visible)
      .filter((element) => /send code via sms|send code by sms|send.*\bsms\b/i.test(textOf(element)))
      .sort((a, b) => textOf(a).length - textOf(b).length)[0] || null;
  };

  const chooseSms = async () => {
    if (pageKind() !== "confirm") return false;
    const option = smsOption();
    if (option) {
      const radio = option.matches("input[type='radio']") ? option : option.querySelector("input[type='radio']");
      await clickElement(radio || option);
      await sleep(500);
    }
    const button = buttonByText(/^(continue|next|send code)$/i);
    if (button) {
      await clickElement(button);
      await sleep(1100);
    }
    return true;
  };

  const birthdayParts = (birthday) => {
    const raw = String(birthday || "1994-06-12").trim();
    const match = raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    if (!match) return { year: "1994", month: "06", day: "12" };
    return { year: match[1], month: match[2].padStart(2, "0"), day: match[3].padStart(2, "0") };
  };

  const selectOption = async (select, wanted) => {
    if (!select || !select.options) return false;
    const match = [...select.options].find((option) => {
      const text = String(option.textContent || "").trim().toLowerCase();
      const value = String(option.value || "").trim().toLowerCase();
      return wanted.some((item) => text === item.toLowerCase() || value === item.toLowerCase());
    });
    if (!match) return false;
    await setSelect(select, match.value);
    return Boolean(select.value);
  };

  const fillBirthday = async (birthday) => {
    const { year, month, day } = birthdayParts(birthday);
    const iso = `${year}-${month}-${day}`;
    const date = dateInput() || birthdayInput();
    if (date) {
      const type = String(date.type || "").toLowerCase();
      await setInput(date, type === "date" ? iso : `${day}/${month}/${year}`);
      if (String(date.value || "")) return true;
    }
    const selects = $$("select").filter(visible);
    const monthSelect = $("select[name='birthday_month']") || birthdaySelect("month") ||
      selects.find((select) => [...select.options].some((option) =>
        /^(january|february|march|april|may|june|july|august|september|october|november|december)$/i.test(String(option.textContent || "").trim())
      ));
    const daySelect = $("select[name='birthday_day']") || birthdaySelect("day");
    const yearSelect = $("select[name='birthday_year']") || birthdaySelect("year");
    if (!monthSelect || !daySelect || !yearSelect) return false;
    await selectOption(monthSelect, [MONTHS[Number(month) - 1], month, String(Number(month))]);
    await selectOption(daySelect, [String(Number(day)), day]);
    await selectOption(yearSelect, [year]);
    return Boolean(monthSelect.value && daySelect.value && yearSelect.value);
  };

  const fillGender = async (gender) => {
    const value = String(gender || "2");
    const label = value === "1" ? "Female" : "Male";
    const radio = $$("[role='radio'], label").find((element) => visible(element) &&
      new RegExp(`^${label}$`, "i").test(element.getAttribute("aria-label") || textOf(element)));
    if (radio) {
      const input = radio.querySelector("input[type='radio']");
      await clickElement(input || radio);
      return true;
    }
    const input = $(`input[name='sex'][value='${value}']`);
    if (input && visible(input)) {
      await clickElement(input);
      return true;
    }
    const button = buttonByText(new RegExp(`^${label}$`, "i"));
    if (button) {
      await clickElement(button);
      return true;
    }
    return false;
  };

  const clickNext = async (wait = 1000) => {
    const button = nextButton();
    if (!button) return false;
    await clickElement(button);
    await sleep(wait);
    return true;
  };

  const clickGetStarted = async () => {
    const button = buttonByText(/^(get started|create new account|sign up)$/i);
    if (!button) return false;
    await clickElement(button);
    await sleep(1200);
    return true;
  };

  const fillAll = async (account, phone) => {
    const first = firstInput();
    const last = lastInput();
    const password = passwordInput();
    const contact = contactInput();
    if (first) await setInput(first, account.firstName || "Alex");
    if (last) await setInput(last, account.lastName || "Morgan");
    if (password) await setInput(password, account.password || "PanelPass19!");
    await fillBirthday(account.birthday);
    await fillGender(account.gender);
    if (phone && contact) await setInput(contact, phone);
    return Boolean(first || last || contact || password);
  };

  const fillPhone = async (phone) => {
    const input = contactInput();
    if (!input) return false;
    await setInput(input, phone);
    return true;
  };

  const clickNotNow = async () => {
    const button = buttonByText(/^not now$/i);
    if (!button) return false;
    await clickElement(button);
    await sleep(900);
    return true;
  };

  const agreeTerms = async () => {
    const button = buttonByText(/^(i agree|agree|accept)$/i);
    if (!button) return false;
    await clickElement(button);
    await sleep(1200);
    return true;
  };

  const drive = async (account, phone) => {
    task.account = account || task.account || {};
    if (phone) task.phone = String(phone);
    for (let step = 0; step < 20; step += 1) {
      await sleep(350);
      const error = rejectionText();
      if (error) {
        sendStatus("error", error);
        return false;
      }
      const kind = pageKind();
      if (kind === "home") {
        if (!(await clickGetStarted())) await sleep(500);
        continue;
      }
      if (kind === "name") {
        if (firstInput()) await setInput(firstInput(), task.account.firstName || "Alex");
        if (lastInput()) await setInput(lastInput(), task.account.lastName || "Morgan");
        if (!(await clickNext())) {
          sendStatus("error", "Name page did not have a Next button");
          return false;
        }
        continue;
      }
      if (kind === "birthday") {
        await fillBirthday(task.account.birthday);
        if (!(await clickNext())) {
          sendStatus("error", "Birthday page did not have a Next button");
          return false;
        }
        continue;
      }
      if (kind === "gender") {
        await fillGender(task.account.gender);
        if (!(await clickNext())) {
          sendStatus("error", "Gender page did not have a Next button");
          return false;
        }
        continue;
      }
      if (kind === "form") {
        await fillAll(task.account, phone || "");
        if (!task.phone) {
          sendStatus("details", "Details filled; waiting for a number");
          return true;
        }
        if (!(await clickNext())) {
          sendStatus("error", "Signup page did not have a Next button");
          return false;
        }
        continue;
      }
      if (kind === "phone") {
        if (!task.phone) {
          sendStatus("details", "Details filled; waiting for a number");
          return true;
        }
        if (!(await fillPhone(task.phone))) {
          sendStatus("error", "Mobile number field was not found");
          return false;
        }
        if (!(await clickNext())) {
          sendStatus("error", "Mobile number page did not have a Next button");
          return false;
        }
        continue;
      }
      if (kind === "password") {
        const password = passwordInput();
        if (password) await setInput(password, task.account.password || "PanelPass19!");
        if (!(await clickNext())) {
          sendStatus("error", "Password page did not have a Next button");
          return false;
        }
        continue;
      }
      if (kind === "save") {
        if (!(await clickNotNow())) await clickNext();
        continue;
      }
      if (kind === "terms") {
        if (!(await agreeTerms())) await clickNext();
        continue;
      }
      if (kind === "confirm") {
        await chooseSms();
        continue;
      }
      if (kind === "code") {
        sendStatus("waiting_otp", "Number submitted; waiting for OTP");
        return true;
      }
      if (kind === "unknown") {
        if (await clickNext(900)) continue;
        await sleep(700);
        continue;
      }
    }
    sendStatus("error", "Could not reach the confirmation-code page");
    return false;
  };

  const resendCode = async () => {
    const trigger = buttonByText(/didn.t receive|resend|send again|send new code|try another way/i);
    if (!trigger) {
      sendStatus("waiting_otp", "Waiting for OTP; resend button not found");
      return false;
    }
    await clickElement(trigger);
    await sleep(700);
    const sms = buttonByText(/resend code to sms|resend.*\bsms\b|send code via sms|send code by sms|send.*\bsms\b/i);
    if (sms) {
      await clickElement(sms);
      await sleep(700);
    } else {
      const confirm = buttonByText(/^(send|resend|send code|send new code)$/i);
      if (confirm) {
        await clickElement(confirm);
        await sleep(500);
      }
    }
    sendStatus("waiting_otp", "Resend requested");
    return true;
  };

  const fillCode = async (code) => {
    task.code = String(code || "").trim();
    if (!findCodeInput()) {
      sendStatus("waiting_otp", "Code field is not visible yet");
      return false;
    }
    await submitCode(task.code);
    await sleep(1200);
    if (!findCodeInput()) {
      sendStatus("verified", "OTP accepted");
      return true;
    }
    const error = rejectionText();
    if (error) {
      sendStatus("error", error);
      return false;
    }
    sendStatus("waiting_otp", "Code submitted; waiting for page");
    return false;
  };

  const reset = async () => {
    task.phone = "";
    task.code = "";
    task.stage = "resetting";
    sendStatus("resetting", "Returning to signup");
    location.href = FB_SIGNUP;
    return true;
  };

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (!message || !String(message.action || "").startsWith("fbFarm")) return false;
    if (message.action === "fbFarmPrepare") {
      task.index = Number(message.index) || 0;
      task.account = message.account || null;
      task.phone = "";
      drive(task.account, "")
        .then((ok) => sendResponse({ ok, stage: task.stage }))
        .catch((error) => sendResponse({ ok: false, error: error.message || String(error) }));
      return true;
    }
    if (message.action === "fbFarmPhone") {
      task.index = Number(message.index) || task.index;
      drive(task.account, message.phone)
        .then((ok) => sendResponse({ ok, stage: task.stage }))
        .catch((error) => sendResponse({ ok: false, error: error.message || String(error) }));
      return true;
    }
    if (message.action === "fbFarmResend") {
      resendCode()
        .then((ok) => sendResponse({ ok, stage: task.stage }))
        .catch((error) => sendResponse({ ok: false, error: error.message || String(error) }));
      return true;
    }
    if (message.action === "fbFarmCode") {
      fillCode(message.code)
        .then((ok) => sendResponse({ ok, stage: task.stage }))
        .catch((error) => sendResponse({ ok: false, error: error.message || String(error) }));
      return true;
    }
    if (message.action === "fbFarmReset") {
      reset().then(() => sendResponse({ ok: true })).catch((error) =>
        sendResponse({ ok: false, error: error.message || String(error) }));
      return true;
    }
    if (message.action === "fbFarmState") {
      sendResponse({
        ok: true,
        stage: task.stage,
        phone: task.phone,
        code: task.code,
        url: location.href,
      });
      return true;
    }
    return false;
  });
})();


/* Browser-script popup initializer. Loaded with @require; no eval. */
globalThis.__igbPopupInit = function (win) {
  const document = win.document;
  const window = win;
  const chrome = globalThis.__igbChromePopup;
/* Instagram Account Creator - popup logic */

const K = {
  twofa: "ig_2fa",
  mailProvider: "ig_mail_provider",
  mailBox: "ig_mail_box",
  mailInbox: "ig_mail_inbox",
  backendUrl: "ig_backend_url",
  backendKey: "ig_backend_key",
  backendTwofa: "ig_backend_twofa",
  backendBot: "ig_bot",
  backendTask: "ig_task_mode",
  backendSession: "ig_backend_session",
  backendLast: "ig_backend_last",
};

const BACKEND_DEFAULT_URL = "https://telegram-userbot-bridge-dhcr.onrender.com";
const BACKEND_DEFAULT_TWOFA = "rnd_XKCMd5WEk1pekpjGO1uvohiBOEpB";
const BACKEND_LEGACY_TWOFA = "rnd_jzIfJRf9nWnzP4sQ1pW1Ax4ErMLv";

const $ = (id) => document.getElementById(id);

/* ---------------- shared UI bits ---------------- */

const setStatus = (text, kind) => {
  const el = $("status");
  if (!text) { el.className = "status"; el.textContent = ""; return; }
  el.textContent = text;
  el.className = "status show " + (kind || "info");
};

const log = (msg) => {
  const box = $("log");
  const line = document.createElement("div");
  line.textContent = new Date().toLocaleTimeString() + "  " + msg;
  box.appendChild(line);
  while (box.children.length > 150) box.removeChild(box.firstChild);
  box.scrollTop = box.scrollHeight;
  $("logCount").textContent = String(box.children.length);
};

/* ---------------- tabs ---------------- */

document.querySelectorAll("nav.tabs button").forEach((btn) => {
  btn.addEventListener("click", () => {
    document.querySelectorAll("nav.tabs button").forEach((b) => b.classList.toggle("active", b === btn));
    document.querySelectorAll("section[data-pane]").forEach((pane) => {
      pane.classList.toggle("active", pane.dataset.pane === btn.dataset.tab);
    });
  });
});

/* ---------------- TOTP ---------------- */

const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

const b32decode = (input) => {
  const clean = String(input || "").toUpperCase().replace(/[^A-Z2-7]/g, "");
  if (clean.length < 8) return new Uint8Array(0);
  let bits = 0;
  let value = 0;
  const out = [];
  for (const ch of clean) {
    const idx = B32.indexOf(ch);
    if (idx < 0) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return new Uint8Array(out);
};

const totpNow = async (secret, period = 30, digits = 6) => {
  const keyBytes = b32decode(secret);
  if (!keyBytes.length) return "";
  try {
    const key = await crypto.subtle.importKey("raw", keyBytes, { name: "HMAC", hash: "SHA-1" }, false, ["sign"]);
    const counter = Math.floor(Date.now() / 1000 / period);
    const buf = new ArrayBuffer(8);
    const dv = new DataView(buf);
    dv.setUint32(0, Math.floor(counter / 2 ** 32));
    dv.setUint32(4, counter >>> 0);
    const sig = new Uint8Array(await crypto.subtle.sign("HMAC", key, buf));
    const off = sig[sig.length - 1] & 0x0f;
    const bin = ((sig[off] & 0x7f) << 24) | (sig[off + 1] << 16) | (sig[off + 2] << 8) | sig[off + 3];
    return String(bin % 10 ** digits).padStart(digits, "0");
  } catch (e) {
    return "";
  }
};

const secretParams = (raw, defaultDigits = 6) => {
  const s = String(raw || "").trim();
  if (/^otpauth:\/\//i.test(s)) {
    try {
      const u = new URL(s);
      return {
        secret: u.searchParams.get("secret") || "",
        digits: parseInt(u.searchParams.get("digits") || "6", 10) || 6,
        period: parseInt(u.searchParams.get("period") || "30", 10) || 30,
      };
    } catch (e) { /* fall through */ }
  }
  return { secret: s.replace(/[\s-]/g, ""), digits: defaultDigits, period: 30 };
};

/* ---------------- mail ---------------- */

let mailProviders = [];
let mailState = { provider: "custom", auto: false, email: "", inbox: null };

const providerInfo = (id) => mailProviders.find((p) => p.id === id) || { id, label: id, short: id, auto: false };

const fillProviderSelect = (sel, autoOnly = false) => {
  if (!sel || sel.options.length) return;
  for (const p of mailProviders) {
    if (autoOnly && !p.auto) continue;
    const opt = document.createElement("option");
    opt.value = p.id;
    opt.textContent = p.label;
    sel.appendChild(opt);
  }
};

let fbMailProvider = "mailcx";

const renderFbMail = () => {
  const sel = $("fbMailProvider");
  if (!sel) return;
  fillProviderSelect(sel, true);
  const allowed = mailProviders.filter((p) => p.auto).map((p) => p.id);
  if (!allowed.includes(fbMailProvider)) fbMailProvider = "mailcx";
  sel.value = fbMailProvider;
};

const renderMail = () => {
  const sel = $("mailProvider");
  fillProviderSelect(sel);
  fillProviderSelect($("suMailProvider"));
  if (sel) sel.value = mailState.provider;
  if ($("suMailProvider")) $("suMailProvider").value = mailState.provider;

  const info = providerInfo(mailState.provider);
  const badge = $("mailBadge");
  badge.textContent = info.auto ? "auto code" : "manual code";
  badge.className = "badge " + (info.auto ? "green" : "grey");

  const addr = $("mailAddr");
  if (!info.auto) {
    addr.textContent = "auto-fill is off — type codes when Instagram asks";
    addr.className = "addr empty";
  } else if (mailState.email) {
    addr.textContent = mailState.email;
    addr.className = "addr";
  } else {
    addr.textContent = "no address yet — press New address";
    addr.className = "addr empty";
  }

  const codes = (mailState.inbox && mailState.inbox.codes) || [];
  const latest = codes.length ? codes[0] : null;
  $("mailStatus").textContent = info.auto
    ? (latest
        ? "Latest code " + latest.code + " · " + new Date(latest.at).toLocaleTimeString()
        : "Waiting for the first verification mail…")
    : "Custom service selected: the floating menu asks you for every code.";

  $("mailNewBtn").disabled = !info.auto;
  $("mailFetchBtn").disabled = !info.auto;
  $("mailOpenBtn").disabled = !info.auto;
  $("suGenEmail").disabled = !info.auto;

  // The dropdown is the switch: an automatic service fills everything itself,
  // a custom one means "my own mailbox, I type the codes".
  const autoRow = document.querySelector(".checkline");
  if (autoRow) autoRow.style.display = info.auto ? "none" : "flex";
  $("suAuto").checked = info.auto;
  $("suEmail").disabled = info.auto;
  if (info.auto) $("suEmail").value = mailState.email || "";
  $("suEmail").placeholder = info.auto ? "filled from the inbox" : "you@outlook.com";
};

const refreshMail = async () => {
  try {
    const r = await chrome.runtime.sendMessage({ action: "ig.mail.state" });
    if (r && r.ok) {
      mailState = { provider: r.provider, auto: r.auto, email: r.email || "", inbox: r.inbox || null };
    }
  } catch (e) { /* worker asleep */ }
  renderMail();
};

const loadProviders = async () => {
  try {
    const r = await chrome.runtime.sendMessage({ action: "ig.mail.providers" });
    if (r && r.ok) mailProviders = r.providers || [];
  } catch (e) { /* worker asleep */ }
  renderFbMail();
};

/* ---------------- credentials + 2FA ---------------- */

const loadSaved = async () => {
  const r = await chrome.storage.local.get([K.twofa, K.mailProvider]);
  const t = r[K.twofa] || {};
  $("twofaMode").value = t.mode || "auto";
  $("twofaSecret").value = t.secret || "";
  $("twofaDigits").value = String(t.digits || 6);
  renderTwofaBadge();
};

const renderTwofaBadge = () => {
  const mode = $("twofaMode").value;
  const badge = $("twofaBadge");
  const labels = { auto: "auto", totp: "authenticator", email: "email", manual: "manual" };
  badge.textContent = labels[mode] || mode;
  badge.className = "badge " + (mode === "manual" ? "grey" : "green");
};

const renderTwofaCode = async () => {
  const el = $("twofaCode");
  const digits = parseInt($("twofaDigits").value || "6", 10) === 8 ? 8 : 6;
  const { secret, digits: secretDigits, period } = secretParams($("twofaSecret").value, digits);
  const code = secret ? await totpNow(secret, period, secretDigits) : "";
  if (code) {
    el.textContent = code;
    el.className = "totp";
  } else {
    el.textContent = "no secret saved";
    el.className = "totp empty";
  }
  return code;
};

const formatTotpKey = (value) => {
  const clean = String(value || "").toUpperCase().replace(/[^A-Z2-7]/g, "");
  return clean.replace(/(.{4})/g, "$1 ").trim();
};

const saveTwofa = async () => {
  const cur = (await chrome.storage.local.get([K.twofa]))[K.twofa] || {};
  await chrome.storage.local.set({
    [K.twofa]: {
      ...cur,
      mode: $("twofaMode").value,
      secret: $("twofaSecret").value.trim(),
      digits: parseInt($("twofaDigits").value || "6", 10) === 8 ? 8 : 6,
    },
  });
  renderTwofaBadge();
  await renderTwofaCode();
};

/* ---------------- 2FA buttons ---------------- */

$("twofaMode").addEventListener("change", renderTwofaBadge);

$("twofaSecret").addEventListener("input", () => {
  renderTwofaCode();
});

$("twofaDigits").addEventListener("change", () => {
  renderTwofaCode();
});

$("twofaTest").addEventListener("click", async () => {
  const code = await renderTwofaCode();
  setStatus(code ? "Current code: " + code : "Enter a base32 secret first.", code ? "ok" : "warn");
});

$("twofaCopyKey").addEventListener("click", async () => {
  const { secret } = secretParams($("twofaSecret").value, 6);
  const key = formatTotpKey(secret);
  if (!key) { setStatus("Enter a base32 secret first.", "warn"); return; }
  try {
    await navigator.clipboard.writeText(key);
    setStatus("Key copied: " + key, "ok");
  } catch (e) {
    setStatus("Copy failed.", "err");
  }
});

$("twofaOpen").addEventListener("click", async () => {
  await chrome.tabs.create({ url: "https://accountscenter.instagram.com/?theme=dark&entry_point=app_settings" });
  setStatus("Opened Accounts Center 2FA setup.", "ok");
});

$("twofaSetup").addEventListener("click", async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !/instagram\.com/.test(tab.url || "")) {
    setStatus("Open an Instagram tab first.", "warn");
    return;
  }
  chrome.tabs.sendMessage(tab.id, { action: "twofaSetup" }, (r) => {
    if (chrome.runtime.lastError) {
      setStatus("Reload the Instagram tab, then retry.", "err");
      return;
    }
    setStatus(r && r.ok ? "2FA setup started in the page." : "2FA setup could not start.", r && r.ok ? "ok" : "warn");
  });
});

$("acctJson").addEventListener("click", async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab || !/instagram\.com/.test(tab.url || "")) {
    setStatus("Open an Instagram tab first.", "warn");
    return;
  }
  chrome.tabs.sendMessage(tab.id, { action: "downloadAccountJson" }, (r) => {
    if (chrome.runtime.lastError) {
      setStatus("Reload the Instagram tab, then retry.", "err");
      return;
    }
    setStatus(r && r.ok ? "Downloaded " + r.file : "Nothing to save yet — log in first.", r && r.ok ? "ok" : "warn");
  });
});

$("twofaSave").addEventListener("click", async () => {
  await saveTwofa();
  const code = await renderTwofaCode();
  setStatus(code ? "2FA saved — current code " + code : "2FA saved (no secret, mail/manual code will be used).", "ok");
  log("2FA settings saved (" + $("twofaMode").value + ").");
});

/* ---------------- page helpers ---------------- */

const directSignupUrl = () => "https://www.instagram.com/accounts/signup/email/";

const ensureInstagramTab = async () => {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab && tab.url && tab.url.includes("instagram.com") && !tab.url.includes("accountscenter.instagram.com")) return tab;
  const all = await chrome.tabs.query({ url: ["https://www.instagram.com/*", "https://instagram.com/*"] });
  if (all.length) {
    await chrome.tabs.update(all[0].id, { active: true });
    return all[0];
  }
  const created = await chrome.tabs.create({ url: directSignupUrl() });
  log("Opened the signup page directly: " + directSignupUrl());
  return created;
};

const waitForTabReady = async (tabId, tries = 40) => {
  for (let i = 0; i < tries; i++) {
    const t = await chrome.tabs.get(tabId);
    if (t.status === "complete") return t;
    await new Promise((r) => setTimeout(r, 500));
  }
  return chrome.tabs.get(tabId);
};

const sendToTab = (tabId, msg) =>
  new Promise((resolve) => {
    chrome.tabs.sendMessage(tabId, msg, (resp) => {
      if (chrome.runtime.lastError) resolve({ ok: false, error: chrome.runtime.lastError.message });
      else resolve(resp || { ok: true });
    });
  });

const injectContent = async (tabId) => {
  try {
    await chrome.scripting.executeScript({ target: { tabId }, files: ["content.js"] });
    return true;
  } catch (e) {
    log("Inject failed: " + e.message);
    return false;
  }
};

/* ---------------- mail actions ---------------- */

const setMailProvider = async (provider) => {
  await chrome.runtime.sendMessage({ action: "ig.mail.provider.set", provider }).catch(() => {});
  await refreshMail();
  const info = providerInfo(provider);
  setStatus(
    info.auto
      ? "Mail service: " + info.short + " — codes are fetched and filled automatically."
      : "Mail service: custom — auto-fill is off, type the codes yourself.",
    info.auto ? "ok" : "warn"
  );
  log("Mail service: " + info.short);
};

$("mailProvider").addEventListener("change", () => setMailProvider($("mailProvider").value));
$("suMailProvider").addEventListener("change", () => setMailProvider($("suMailProvider").value));
if ($("fbMailProvider")) {
  $("fbMailProvider").addEventListener("change", async () => {
    fbMailProvider = $("fbMailProvider").value || "mailcx";
    await chrome.storage.local.set({ [FB_KEYS.mail]: fbMailProvider });
    const info = providerInfo(fbMailProvider);
    setStatus("Facebook mail service: " + info.short + ".", "ok");
    log("Facebook mail service: " + info.short);
  });
}

$("mailNewBtn").addEventListener("click", async () => {
  setStatus("Getting a new address…", "info");
  const r = await chrome.runtime.sendMessage({ action: "ig.mail.box.new" }).catch(() => null);
  await refreshMail();
  if (r && r.ok) {
    setStatus("New address: " + r.email, "ok");
    log("New address: " + r.email);
  } else {
    setStatus("Could not get an address: " + ((r && r.error) || "unknown"), "err");
  }
});

$("mailFetchBtn").addEventListener("click", async () => {
  setStatus("Reading the inbox…", "info");
  const r = await chrome.runtime.sendMessage({ action: "ig.mail.code" }).catch(() => null);
  await refreshMail();
  if (r && r.ok && r.code) {
    setStatus("Latest code: " + r.code, "ok");
    log("Inbox code: " + r.code);
  } else {
    setStatus("No code in the inbox yet.", "warn");
  }
});

$("mailOpenBtn").addEventListener("click", async () => {
  const r = await chrome.runtime.sendMessage({ action: "ig.mail.inbox.open" }).catch(() => null);
  if (!r || !r.ok) setStatus("Could not open the inbox.", "err");
});

/* ---------------- render backend preset ---------------- */

const backendText = (state) => {
  if (!state) return "";
  const lines = [];
  if (state.sessionId) lines.push("session: " + state.sessionId);
  if (state.status) lines.push("status: " + state.status);
  const captures = state.captures || {};
  for (const key of Object.keys(captures)) lines.push(key + ": " + captures[key]);
  (state.steps || []).forEach((step, i) => {
    const target = step.label || step.text || "";
    const codes = step.codes && step.codes.length ? " [" + step.codes.join(", ") + "]" : "";
    lines.push((i + 1) + ". " + step.action + " " + target + " → " + step.status + codes);
  });
  return lines.join("\n");
};

const renderBackend = (state) => {
  const badge = $("backendBadge");
  const status = $("backendStatus");
  const out = $("backendResult");
  if (!badge || !status || !out) return;
  if (!state) {
    badge.textContent = "idle";
    badge.className = "badge grey";
    out.style.display = "none";
    out.textContent = "";
    return;
  }
  if (state.ok === false) {
    badge.textContent = "error";
    badge.className = "badge grey";
    status.textContent = "Backend error: " + (state.error || "unknown");
    out.style.display = "none";
    out.textContent = "";
    return;
  }
  if (state.forced) {
    badge.textContent = "forced";
    badge.className = "badge grey";
    status.textContent = "All backend tasks stopped. Session and cookies cleared.";
    out.style.display = "none";
    out.textContent = "";
    return;
  }
  if (state.started) {
    badge.textContent = "started";
    badge.className = "badge green";
    const a = state.account || {};
    status.textContent =
      "Preset started — creating " + (a.email || "the account") +
      (a.username ? " (@" + a.username + ")" : "") + " in Instagram.";
    const started = ["session: " + (state.sessionId || "")];
    if (a.fullName) started.push("name: " + a.fullName);
    if (a.username) started.push("login: " + a.username);
    if (a.password) started.push("password: " + a.password);
    if (a.email) started.push("email: " + a.email);
    out.style.display = "block";
    out.textContent = started.join("\n");
    return;
  }
  badge.textContent = state.completed ? "done" : "incomplete";
  badge.className = "badge " + (state.completed ? "green" : "grey");
  status.textContent = state.completed
    ? "Preset completed. Captures are ready."
    : "Preset finished with status: " + (state.status || "unknown");
  const text = backendText(state);
  out.style.display = text ? "block" : "none";
  out.textContent = text;
};

const renderProbe = (probe) => {
  const el = $("backendProbe");
  if (!el) return;
  el.textContent = probe
    ? "bot " + (probe.command || "") + ": " + (probe.reply || probe.error || "no reply")
    : "bot: —";
};

const loadBackend = async () => {
  const r = await chrome.storage.local.get([
    K.backendUrl, K.backendKey, K.backendTwofa, K.backendBot, K.backendTask, K.backendLast,
    "ig_backend_probe", "ig_backend_loop",
  ]);
  const storedTwofa = String(r[K.backendTwofa] || "").trim();
  $("backendUrl").value = r[K.backendUrl] || BACKEND_DEFAULT_URL;
  $("backendKey").value = r[K.backendKey] || "";
  $("backendTwofa").value = !storedTwofa || storedTwofa === BACKEND_LEGACY_TWOFA
    ? BACKEND_DEFAULT_TWOFA
    : storedTwofa;
  $("backendBot").value = r[K.backendBot] || "PayGoeasy_bot";
  $("backendTask").value = r[K.backendTask] || "auto";
  $("backendLoop").checked = r.ig_backend_loop !== false;
  renderBackend(r[K.backendLast] || null);
  renderProbe(r.ig_backend_probe || null);
};

const saveBackend = async () => {
  await chrome.storage.local.set({
    [K.backendUrl]: $("backendUrl").value.trim().replace(/\/+$/, ""),
    [K.backendKey]: $("backendKey").value.trim(),
    [K.backendTwofa]: $("backendTwofa").value.trim(),
    [K.backendBot]: $("backendBot").value,
    [K.backendTask]: $("backendTask").value,
  });
};

$("backendRun").addEventListener("click", async () => {
  await saveBackend();
  const btn = $("backendRun");
  btn.disabled = true;
  btn.textContent = "Running preset…";
  $("backendBadge").textContent = "running";
  $("backendBadge").className = "badge grey";
  $("backendStatus").textContent = "Getting the bot account info and starting the Instagram signup…";
  setStatus("Backend preset running…", "info");
  let result = null;
  try {
    result = await chrome.runtime.sendMessage({ action: "ig.backend.preset" });
  } catch (e) {
    result = { ok: false, error: e.message };
  }
  renderBackend(result);
  btn.disabled = false;
  btn.textContent = "Run create-task preset";
  if (result && result.ok && result.started) {
    setStatus("Preset started — account creation is running in Instagram.", "ok");
    log("Backend preset started for " + ((result.account && result.account.email) || "account"));
  } else if (result && result.ok) {
    setStatus("Backend preset " + (result.completed ? "completed." : "incomplete."), result.completed ? "ok" : "warn");
    log("Backend preset " + (result.status || "done"));
  } else {
    setStatus("Backend preset failed: " + ((result && result.error) || "unknown"), "err");
    log("Backend preset failed: " + ((result && result.error) || "unknown"));
  }
});

$("backendBalance").addEventListener("click", async () => {
  await saveBackend();
  $("backendProbe").textContent = "sending 💰 Balance…";
  const r = await chrome.runtime.sendMessage({ action: "ig.backend.balance" }).catch((e) => ({ ok: false, error: e.message }));
  renderProbe(r && r.ok ? { command: "💰 Balance", reply: r.reply } : { command: "💰 Balance", error: (r && r.error) || "unknown" });
  setStatus(r && r.ok ? "Bot balance: " + (r.reply || "no reply") : "Balance failed: " + ((r && r.error) || "unknown"), r && r.ok ? "ok" : "err");
});

$("backendCancel").addEventListener("click", async () => {
  await saveBackend();
  $("backendProbe").textContent = "sending ❌ Cancel…";
  const r = await chrome.runtime.sendMessage({ action: "ig.backend.cancel" }).catch((e) => ({ ok: false, error: e.message }));
  renderProbe(r && r.ok ? { command: "❌ Cancel", reply: r.reply } : { command: "❌ Cancel", error: (r && r.error) || "unknown" });
  setStatus(r && r.ok ? "Bot cancel sent." : "Cancel failed: " + ((r && r.error) || "unknown"), r && r.ok ? "warn" : "err");
});

$("backendForce").addEventListener("click", async () => {
  await saveBackend();
  $("backendProbe").textContent = "force stopping every task…";
  const r = await chrome.runtime.sendMessage({ action: "ig.backend.force" }).catch((e) => ({ ok: false, error: e.message }));
  if (r && r.ok) {
    renderBackend(r);
    renderProbe({ command: "❌ Cancel", reply: r.message || "stopped" });
    setStatus("All backend tasks stopped. Session and cookies cleared.", "warn");
  } else {
    renderProbe({ command: "❌ Cancel", error: (r && r.error) || "unknown" });
    setStatus("Force stop failed: " + ((r && r.error) || "unknown"), "err");
  }
});

$("backendTest").addEventListener("click", async () => {
  await saveBackend();
  $("backendStatus").textContent = "Testing backend…";
  const r = await chrome.runtime.sendMessage({ action: "ig.backend.health" }).catch((e) => ({ ok: false, error: e.message }));
  if (r && r.ok) {
    const h = r.health || {};
    const tg = h.telegram || {};
    $("backendStatus").textContent =
      "Connected to " + (h.service || "backend") +
      " · Telegram " + (tg.connected ? "connected" : "offline") +
      " · target " + (tg.target_configured ? "configured" : "missing");
    setStatus("Backend reachable.", "ok");
  } else {
    $("backendStatus").textContent = "Backend test failed: " + ((r && r.error) || "unknown");
    setStatus("Backend test failed.", "err");
  }
});

$("backendStop").addEventListener("click", async () => {
  await saveBackend();
  $("backendStatus").textContent = "Stopping backend session…";
  const r = await chrome.runtime.sendMessage({ action: "ig.backend.stop" }).catch((e) => ({ ok: false, error: e.message }));
  if (r && r.ok) {
    $("backendStatus").textContent = "Backend session stopped.";
    setStatus("Backend session stopped.", "warn");
  } else {
    $("backendStatus").textContent = "Stop failed: " + ((r && r.error) || "unknown");
    setStatus("Backend stop failed.", "err");
  }
});

for (const id of ["backendUrl", "backendKey", "backendTwofa", "backendBot", "backendTask"]) {
  $(id).addEventListener("change", async () => {
    await saveBackend();
  });
}

$("backendLoop").addEventListener("change", async () => {
  await chrome.storage.local.set({ ig_backend_loop: $("backendLoop").checked });
  setStatus($("backendLoop").checked ? "Backend loop on." : "Backend loop off.", "warn");
});

/* ---------------- Facebook task ---------------- */

const FB_KEYS = {
  last: "fb_last", task: "fb_task_type", mail: "fb_mail_provider",
  country: "fb_number_country", contact: "fb_contact_mode", numberBot: "fb_number_bot",
};

const renderFbContact = () => {
  const mode = $("fbContactMode") ? $("fbContactMode").value : "number";
  const numberFields = $("fbNumberFields");
  const mailFields = $("fbMailFields");
  if (numberFields) numberFields.style.display = mode === "mail" ? "none" : "";
  if (mailFields) mailFields.style.display = mode === "mail" ? "" : "none";
};

const renderFb = (state) => {
  const badge = $("fbBadge");
  const status = $("fbStatus");
  const out = $("fbResult");
  if (!badge || !status || !out) return;
  if (!state) {
    badge.textContent = "idle";
    badge.className = "badge grey";
    out.style.display = "none";
    out.textContent = "";
    return;
  }
  const account = state.account || {};
  const lines = [];
  if (state.status) lines.push("status: " + state.status);
  if (state.uid) lines.push("uid: " + state.uid);
  if (account.firstName) lines.push("name: " + [account.firstName, account.lastName].filter(Boolean).join(" "));
  if (account.phone) lines.push("phone: " + account.phone);
  if (account.email) lines.push("email: " + account.email);
  if (account.password) lines.push("password: " + account.password);
  if (state.message) lines.push("bot: " + state.message);

  if (state.ok === false || state.status === "error") {
    badge.textContent = "error";
    badge.className = "badge grey";
    status.textContent = "Facebook task failed: " + (state.error || state.message || "unknown");
  } else if (state.forced || state.status === "cancelled") {
    badge.textContent = "cancelled";
    badge.className = "badge grey";
    status.textContent = state.message || "Facebook task cancelled.";
  } else if (state.completed) {
    badge.textContent = "done";
    badge.className = "badge green";
    status.textContent = "Facebook task complete. The bot is reviewing the account.";
  } else if (state.started) {
    badge.textContent = "running";
    badge.className = "badge grey";
    status.textContent = state.message || "Creating the Facebook account…";
  } else {
    badge.textContent = "idle";
    badge.className = "badge grey";
    status.textContent = state.message || "Facebook task is idle.";
  }
  out.style.display = lines.length ? "block" : "none";
  out.textContent = lines.join("\n");
};

const renderFbState = async (state) => {
  let next = state;
  if (state && !state.account) {
    const stored = await chrome.storage.local.get(["fb_account", "fb_task"]);
    next = {
      ...state,
      account: stored.fb_account || (stored.fb_task && stored.fb_task.account) || null,
    };
  }
  renderFb(next);
};

const loadFb = async () => {
  const stored = await chrome.storage.local.get([
    FB_KEYS.last, FB_KEYS.task, FB_KEYS.mail, FB_KEYS.country, FB_KEYS.contact, FB_KEYS.numberBot,
  ]);
  $("fbTask").value = stored[FB_KEYS.task] || "cookies";
  $("fbContactMode").value = stored[FB_KEYS.contact] === "mail" ? "mail" : "number";
  $("fbNumberBot").value = stored[FB_KEYS.numberBot] || "EARNOTPPANELBOT";
  $("fbNumberCountry").value = stored[FB_KEYS.country] || "United V1";
  fbMailProvider = stored[FB_KEYS.mail] || "mailcx";
  renderFbMail();
  renderFbContact();
  await renderFbState(stored[FB_KEYS.last] || null);
};

$("fbTask").addEventListener("change", async () => {
  await chrome.storage.local.set({ [FB_KEYS.task]: $("fbTask").value });
});
$("fbNumberCountry").addEventListener("change", async () => {
  await chrome.storage.local.set({ [FB_KEYS.country]: $("fbNumberCountry").value });
});
$("fbContactMode").addEventListener("change", async () => {
  await chrome.storage.local.set({ [FB_KEYS.contact]: $("fbContactMode").value });
  renderFbContact();
});
$("fbNumberBot").addEventListener("change", async () => {
  await chrome.storage.local.set({ [FB_KEYS.numberBot]: $("fbNumberBot").value });
});

$("fbRun").addEventListener("click", async () => {
  const button = $("fbRun");
  button.disabled = true;
  button.textContent = "Starting…";
  $("fbBadge").textContent = "running";
  $("fbBadge").className = "badge grey";
  const contact = $("fbContactMode").value === "mail" ? "mail" : "number";
  $("fbStatus").textContent = contact === "mail"
    ? "Getting Facebook details from @EasyIncomeX0Bot and creating a mailbox…"
    : "Getting Facebook details from @EasyIncomeX0Bot and a number from the number bot…";
  setStatus("Facebook task starting…", "info");
  const task = $("fbTask").value;
  const country = $("fbNumberCountry").value || "United V1";
  const numberBot = $("fbNumberBot").value || "EARNOTPPANELBOT";
  fbMailProvider = ($("fbMailProvider") && $("fbMailProvider").value) || fbMailProvider || "mailcx";
  await chrome.storage.local.set({
    [FB_KEYS.task]: task, [FB_KEYS.mail]: fbMailProvider, [FB_KEYS.country]: country,
    [FB_KEYS.contact]: contact, [FB_KEYS.numberBot]: numberBot,
  });
  const result = await chrome.runtime.sendMessage({ action: "fb.preset", task })
    .catch((error) => ({ ok: false, error: error.message }));
  renderFb(result);
  button.disabled = false;
  button.textContent = "Start Facebook task";
  if (result && result.ok && result.started) {
    setStatus("Facebook task started. The account is being created.", "ok");
    log("Facebook task started for " + ((result.account && (result.account.phone || result.account.email)) || "account"));
  } else {
    setStatus("Facebook task failed: " + ((result && result.error) || "unknown"), "err");
    log("Facebook task failed: " + ((result && result.error) || "unknown"));
  }
});

$("fbTest").addEventListener("click", async () => {
  $("fbStatus").textContent = "Testing backend…";
  const result = await chrome.runtime.sendMessage({ action: "ig.backend.health" })
    .catch((error) => ({ ok: false, error: error.message }));
  if (result && result.ok) {
    const telegram = (result.health && result.health.telegram) || {};
    const bots = telegram.target_bots || [];
    const ready = telegram.connected && (bots.includes("EasyIncomeX0Bot") || bots.includes("EARNOTPPANELBOT") || telegram.target_configured);
    $("fbStatus").textContent = ready
      ? "Backend reachable. Telegram connected. Targets: " + (bots.join(", ") || "configured")
      : "Backend reachable, but Telegram or the Facebook target is not ready.";
    setStatus(ready ? "Backend ready for Facebook." : "Backend reachable, target not ready.", ready ? "ok" : "warn");
  } else {
    $("fbStatus").textContent = "Backend test failed: " + ((result && result.error) || "unknown");
    setStatus("Backend test failed.", "err");
  }
});

$("fbCancel").addEventListener("click", async () => {
  $("fbStatus").textContent = "Sending cancel to the bot…";
  const result = await chrome.runtime.sendMessage({ action: "fb.cancel" })
    .catch((error) => ({ ok: false, error: error.message }));
  renderFb(result);
  setStatus(result && result.ok ? "Facebook task cancelled." : "Cancel failed: " + ((result && result.error) || "unknown"), result && result.ok ? "warn" : "err");
});

$("fbForce").addEventListener("click", async () => {
  $("fbStatus").textContent = "Clearing the Facebook session…";
  const result = await chrome.runtime.sendMessage({ action: "fb.force" })
    .catch((error) => ({ ok: false, error: error.message }));
  renderFb(result);
  setStatus(result && result.ok ? "Facebook session and site data cleared." : "Reset failed: " + ((result && result.error) || "unknown"), result && result.ok ? "warn" : "err");
});

if ($("fbMailOpen")) {
  $("fbMailOpen").addEventListener("click", () => {
    document.querySelector("nav.tabs button[data-tab='mail']").click();
  });
}

/* ---------------- create account ---------------- */

const SU = {
  email: "ig_signup_email",
  name: "ig_signup_name",
  user: "ig_signup_user",
  pass: "ig_signup_pass",
  mobile: "ig_signup_mobile",
  useMobile: "ig_signup_use_mobile",
  desktop: "ig_desktop_mode",
  auto: "ig_signup_auto",
  retries: "ig_create_retries",
  cooldown: "ig_cooldown_min",
  wallMode: "ig_wall_mode",
};

const saveSignup = async () => {
  await chrome.storage.local.set({
    [SU.email]: $("suEmail").value.trim(),
    [SU.mobile]: $("suMobile").value.trim(),
    [SU.useMobile]: $("suUseMobile").checked,
    [SU.desktop]: $("suDesktop").checked,
    [SU.name]: $("suName").value.trim(),
    [SU.user]: $("suUser").value.trim(),
    [SU.pass]: $("suPass").value.trim(),
    [SU.auto]: $("suAuto").checked,
    [SU.retries]: Math.min(20, Math.max(1, parseInt($("suRetries").value, 10) || 5)),
    [SU.cooldown]: Math.min(240, Math.max(0, parseInt($("suCooldown").value, 10) || 0)),
    [SU.wallMode]: $("suWallMode").value === "pause" ? "pause" : "retry",
  });
};

const syncSignupMode = () => {
  const mobile = $("suUseMobile").checked;
  $("suEmail").disabled = mobile;
  $("suGenEmail").disabled = mobile;
  $("suAuto").disabled = mobile;
  $("suHint").innerHTML = mobile
    ? "Mobile signup uses <b>instagram.com/accounts/signup/phone/</b>. The SMS code is asked in the floating menu, exactly like the manual email code."
    : "Runs the real Instagram signup. With an automatic mail service the email code is fetched and filled for you; with <b>custom</b> the floating menu asks you for it.";
};

const loadSignup = async () => {
  const r = await chrome.storage.local.get([
    SU.email, SU.mobile, SU.useMobile, SU.desktop, SU.name, SU.user, SU.pass, SU.auto, SU.retries, SU.cooldown, SU.wallMode,
  ]);
  if (r[SU.email]) $("suEmail").value = r[SU.email];
  if (r[SU.mobile]) $("suMobile").value = r[SU.mobile];
  $("suUseMobile").checked = !!r[SU.useMobile];
  $("suDesktop").checked = r[SU.desktop] !== false;
  syncSignupMode();
  if (r[SU.name]) $("suName").value = r[SU.name];
  if (r[SU.user]) $("suUser").value = r[SU.user];
  if (r[SU.pass]) $("suPass").value = r[SU.pass];
  $("suAuto").checked = !!r[SU.auto];
  $("suRetries").value = r[SU.retries] || 5;
  $("suCooldown").value = r[SU.cooldown] || 0;
  $("suWallMode").value = r[SU.wallMode] === "pause" ? "pause" : "retry";
};

$("suAuto").addEventListener("change", renderMail);

$("suGenEmail").addEventListener("click", async () => {
  if (!providerInfo(mailState.provider).auto) {
    setStatus("Custom mail service — type your own email address.", "warn");
    return;
  }
  setStatus("Getting a fresh address…", "info");
  const r = await chrome.runtime.sendMessage({ action: "ig.mail.box.new" }).catch(() => null);
  await refreshMail();
  if (r && r.ok) {
    $("suEmail").value = r.email;
    $("suAuto").checked = true;
    await saveSignup();
    setStatus("Temp address: " + r.email, "ok");
    log("Temp address: " + r.email);
  } else {
    setStatus("Could not get an address: " + ((r && r.error) || "unknown"), "err");
  }
});

$("suUseMobile").addEventListener("change", () => {
  if ($("suUseMobile").checked) $("suAuto").checked = false;
  syncSignupMode();
  saveSignup();
});

$("suDesktop").addEventListener("change", saveSignup);

$("suMobile").addEventListener("input", () => {
  const digits = $("suMobile").value.replace(/\D/g, "");
  if (digits && (digits.length < 8 || digits.length > 15)) {
    setStatus("Mobile number: include country code, digits only, no +.", "warn");
  }
});

$("createBtn").addEventListener("click", async () => {
  const email = $("suEmail").value.trim();
  const mobile = $("suMobile").value.replace(/\D/g, "");
  const useMobile = $("suUseMobile").checked && !!mobile;
  const autoEmail = !useMobile && providerInfo(mailState.provider).auto;

  if (useMobile && (mobile.length < 8 || mobile.length > 15)) {
    setStatus("Mobile number must include the country code, digits only, without +.", "err");
    return;
  }
  if (!useMobile && !email && !autoEmail) {
    setStatus("Enter a signup email or enable the mail service.", "err");
    return;
  }

  await saveSignup();
  setStatus("Starting account creation…", "info");
  log("Create account requested.");

  const tab = await ensureInstagramTab();
  const ready = await waitForTabReady(tab.id);
  try {
    await chrome.windows.update(ready.windowId, $("suDesktop").checked
      ? { width: 1440, height: 950, focused: true }
      : { width: 480, height: 900, focused: true });
  } catch (e) {
    log("Window resize skipped: " + e.message);
  }

  const payload = {
    action: "createAccount",
    email,
    mobile,
    useMobile,
    desktopMode: $("suDesktop").checked,
    fullName: $("suName").value.trim() || "Alex Morgan",
    username: $("suUser").value.trim(),
    password: $("suPass").value.trim(),
    autoEmail,
  };

  let resp = await sendToTab(ready.id, payload);
  if (!resp || !resp.ok) {
    log("Content script not reachable, injecting…");
    if (await injectContent(ready.id)) {
      await new Promise((r) => setTimeout(r, 800));
      resp = await sendToTab(ready.id, payload);
    }
  }

  if (resp && resp.ok) {
    const target = resp.mobile || resp.email || mobile || email;
    setStatus("Creating account" + (target ? " with " + target : "") + "…", "ok");
    log("Create account started" + (target ? " (" + target + ")" : ""));
  } else {
    setStatus("Could not start: " + ((resp && resp.error) || "unknown error"), "err");
    log("Create failed: " + ((resp && resp.error) || "unknown"));
  }
});


/* ---------------- Facebook OTP loop ---------------- */

const FB_FARM_KEY = "fb_farm_last";
const FB_FARM_STAGES = {
  opening: "opening",
  details: "details",
  filling: "submitting",
  waiting_otp: "waiting OTP",
  verified: "verified",
  resetting: "resetting",
  error: "error",
  idle: "idle",
};
let fbFarmState = null;

const farmClock = (state) => {
  if (!state || !state.active || !state.deadline) return "--:--";
  const remaining = Math.max(0, state.deadline - Date.now());
  const seconds = Math.ceil(remaining / 1000);
  return String(Math.floor(seconds / 60)).padStart(2, "0") + ":" + String(seconds % 60).padStart(2, "0");
};

const farmWindowRow = (index, window) => {
  const row = document.createElement("div");
  row.className = "farm-window";
  const number = document.createElement("div");
  number.className = "farm-index";
  number.textContent = String(index + 1).padStart(2, "0");
  const main = document.createElement("div");
  main.className = "farm-main";
  const account = (window && window.account) || {};
  const name = document.createElement("div");
  name.className = "farm-name";
  name.textContent = [account.firstName, account.lastName].filter(Boolean).join(" ") || "Unassigned";
  const phone = document.createElement("div");
  phone.className = "farm-phone";
  phone.textContent = (window && window.phone) || "No number yet";
  main.append(name, phone);
  const stage = document.createElement("span");
  stage.className = "farm-state";
  const key = (window && window.stage) || "idle";
  stage.dataset.stage = key;
  stage.textContent = FB_FARM_STAGES[key] || key;
  row.append(number, main, stage);
  return row;
};

const renderFarm = (state) => {
  fbFarmState = state || null;
  const badge = $("fbFarmBadge");
  const batch = $("fbFarmBatch");
  const clock = $("fbFarmClock");
  const progress = $("fbFarmProgress");
  const windows = $("fbFarmWindows");
  const status = $("fbFarmStatus");
  const log = $("fbFarmLog");
  const start = $("fbFarmStart");
  const stop = $("fbFarmStop");
  if (!badge || !batch || !clock || !progress || !windows || !status || !start || !stop) return;

  const active = Boolean(state && state.active);
  badge.textContent = active ? (state.status || "live") : (state && state.status) || "idle";
  badge.className = "badge " + (active ? "green" : "grey");
  start.disabled = active;
  stop.disabled = !active;

  const numbers = (state && state.numbers) || [];
  const country = (state && state.country) || "";
  batch.textContent = state && state.batchId
    ? "Batch " + String(state.batchId).padStart(2, "0") + (country ? " · " + country : "") + " · " + numbers.length + " numbers"
    : "No active batch";
  clock.textContent = farmClock(state);
  const deadline = state && state.deadline;
  const width = active && deadline ? Math.max(0, Math.min(100, (deadline - Date.now()) / 900)) : 0;
  progress.style.width = width + "%";

  windows.textContent = "";
  for (let index = 0; index < 3; index += 1) {
    windows.append(farmWindowRow(index, state && state.windows ? state.windows[index] : null));
  }

  status.textContent = state && state.message
    ? state.message
    : active
      ? "Waiting for the first OTP. Resend is pressed every 10 seconds."
      : "Fills three windows, requests one three-number batch, and restarts with fresh numbers after the first OTP or 90 seconds.";

  const lines = (state && state.logs) || [];
  log.style.display = lines.length ? "block" : "none";
  log.textContent = lines.slice(-20).join("\n");
  log.scrollTop = log.scrollHeight;
};

const loadFarm = async () => {
  const stored = await chrome.storage.local.get([FB_FARM_KEY, "fb_farm_country"]).catch(() => ({}));
  $("fbFarmCountry").value = stored.fb_farm_country || "random";
  renderFarm(stored[FB_FARM_KEY] || null);
};

$("fbFarmStart").addEventListener("click", async () => {
  const button = $("fbFarmStart");
  button.disabled = true;
  button.textContent = "Opening windows…";
  $("fbFarmStatus").textContent = "Opening three Facebook windows and starting the number bot…";
  const result = await chrome.runtime.sendMessage({ action: "fbFarm.start" })
    .catch((error) => ({ ok: false, error: error.message }));
  button.textContent = "Start OTP loop";
  button.disabled = false;
  if (result && result.state) renderFarm(result.state);
  if (result && result.ok) {
    setStatus("OTP loop started with three Facebook windows.", "ok");
    log("OTP loop started.");
  } else {
    $("fbFarmStatus").textContent = "OTP loop failed: " + ((result && result.error) || "unknown");
    setStatus("OTP loop failed: " + ((result && result.error) || "unknown"), "err");
  }
});

$("fbFarmStop").addEventListener("click", async () => {
  const button = $("fbFarmStop");
  button.disabled = true;
  button.textContent = "Stopping…";
  const result = await chrome.runtime.sendMessage({ action: "fbFarm.stop" })
    .catch((error) => ({ ok: false, error: error.message }));
  button.textContent = "Stop";
  button.disabled = false;
  if (result && result.state) renderFarm(result.state);
  setStatus(result && result.ok ? "OTP loop stopped." : "Stop failed: " + ((result && result.error) || "unknown"), result && result.ok ? "warn" : "err");
});

$("fbFarmCountry").addEventListener("change", async () => {
  await chrome.storage.local.set({ fb_farm_country: $("fbFarmCountry").value });
});

setInterval(() => {
  if (!fbFarmState) return;
  $("fbFarmClock").textContent = farmClock(fbFarmState);
  const deadline = fbFarmState.deadline;
  $("fbFarmProgress").style.width = fbFarmState.active && deadline
    ? Math.max(0, Math.min(100, (deadline - Date.now()) / 900)) + "%"
    : "0%";
}, 500);

/* ---------------- background events ---------------- */

chrome.runtime.onMessage.addListener((msg) => {
  if (!msg) return;
  if (msg.action === "log") {
    log(String(msg.msg || "").replace(/^\[content\]\s*/, ""));
  }
  if (msg.action === "pause") {
    setStatus("Paused — solve the challenge in the browser.", "warn");
    log("Paused: " + (msg.label || "challenge"));
  }
  if (msg.action === "ig.mail.updated") {
    mailState = { ...mailState, ...(msg.state || {}) };
    renderMail();
  }
  if (msg.action === "fb.updated") renderFbState(msg.state || null);
  if (msg.action === "fb.farm.updated") renderFarm(msg.state || null);
});

chrome.storage.onChanged.addListener((changes, area) => {
  if (area !== "local") return;
  if (changes[K.mailInbox] || changes[K.mailBox] || changes[K.mailProvider]) refreshMail();
  if (changes[K.backendLast]) renderBackend(changes[K.backendLast].newValue || null);
  if (changes.ig_backend_probe) renderProbe(changes.ig_backend_probe.newValue || null);
  if (changes[FB_KEYS.last]) renderFbState(changes[FB_KEYS.last].newValue || null);
  if (changes[FB_FARM_KEY]) renderFarm(changes[FB_FARM_KEY].newValue || null);
});

/* ---------------- init ---------------- */

(async () => {
  await loadProviders();
  await loadSaved();
  await loadSignup();
  await loadBackend();
  await loadFb();
  await loadFarm();
  await refreshMail();
  await renderTwofaCode();
  setInterval(renderTwofaCode, 1000);

  const r = await chrome.runtime.sendMessage({ action: "getLogs" }).catch(() => null);
  if (r && r.logs) {
    for (const entry of r.logs.slice(-40)) {
      log(String(entry.msg || "").replace(/^\[content\]\s*/, ""));
    }
  }
})();

};


  /* ------------------------------------------------------------------ *
   *  full in-page GUI (embedded popup.html + popup.js)
   * ------------------------------------------------------------------ */

  let fullMenuHost = null;
  let fullMenuFrame = null;

  const openFullMenu = async () => {
    if (!fullMenuHost) {
      fullMenuHost = document.createElement("div");
      fullMenuHost.id = "igb-fullmenu-host";
      fullMenuHost.style.cssText =
        "all:initial;position:fixed;right:14px;top:14px;z-index:2147483647;" +
        "width:min(420px,calc(100vw - 28px));height:min(640px,calc(100vh - 28px));" +
        "pointer-events:auto;";

      fullMenuFrame = document.createElement("iframe");
      fullMenuFrame.title = "Instagram Account Creator full menu";
      fullMenuFrame.style.cssText =
        "width:100%;height:100%;border:0;border-radius:14px;background:#0b0b0d;" +
        "box-shadow:0 18px 60px rgba(0,0,0,.65);display:block;";
      fullMenuHost.appendChild(fullMenuFrame);

      const close = document.createElement("button");
      close.type = "button";
      close.textContent = "✕";
      close.setAttribute("aria-label", "Close full menu");
      close.style.cssText =
        "all:initial;position:absolute;right:-8px;top:-8px;width:30px;height:30px;" +
        "border-radius:50%;background:#dc2626;color:#fff;font:700 16px/30px sans-serif;" +
        "text-align:center;cursor:pointer;box-shadow:0 4px 14px rgba(0,0,0,.45);";
      close.addEventListener("click", (event) => {
        event.stopPropagation();
        fullMenuHost.style.display = "none";
        const reopen = document.getElementById("igb-fullmenu-reopen");
        if (reopen) reopen.style.display = "flex";
      });
      fullMenuHost.appendChild(close);

      const reopen = document.createElement("button");
      reopen.id = "igb-fullmenu-reopen";
      reopen.type = "button";
      reopen.textContent = "⚙️";
      reopen.title = "Open full menu";
      reopen.style.cssText =
        "all:initial;position:fixed;right:14px;top:14px;z-index:2147483647;" +
        "width:46px;height:46px;border-radius:50%;background:#111827;color:#fff;" +
        "border:1px solid rgba(255,255,255,.2);display:none;align-items:center;" +
        "justify-content:center;font-size:22px;cursor:pointer;box-shadow:0 8px 30px rgba(0,0,0,.5);";
      reopen.addEventListener("click", () => {
        fullMenuHost.style.display = "block";
        reopen.style.display = "none";
      });
      document.documentElement.appendChild(reopen);
      document.documentElement.appendChild(fullMenuHost);
    }

    fullMenuHost.style.display = "block";
    const reopen = document.getElementById("igb-fullmenu-reopen");
    if (reopen) reopen.style.display = "none";

    if (fullMenuFrame.dataset.ready === "1") return;
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => resolve(), 5000);
      fullMenuFrame.onload = () => { clearTimeout(timer); resolve(); };
      fullMenuFrame.onerror = () => { clearTimeout(timer); reject(new Error("popup iframe failed to load")); };
      fullMenuFrame.srcdoc = POPUP_HTML;
    });

    const win = fullMenuFrame.contentWindow;
    try {
      const sheet = new win.CSSStyleSheet();
      sheet.replaceSync(POPUP_CSS);
      win.document.adoptedStyleSheets = [sheet];
    } catch (e) {
      try {
        const style = win.document.createElement("style");
        style.textContent = POPUP_CSS;
        win.document.head.appendChild(style);
      } catch (err) {}
    }

    if (typeof globalThis.__igbPopupInit !== "function") {
      throw new Error("popup code was not loaded");
    }
    globalThis.__igbPopupInit(win);

    if (/(^|\.)facebook\.com$/i.test(location.hostname)) {
      const facebookTab = win.document.querySelector("nav.tabs button[data-tab='facebook']");
      if (facebookTab) facebookTab.click();
    }
    fullMenuFrame.dataset.ready = "1";
  };

  const openFloatingMenu = async () => {
    for (let attempt = 0; attempt < 40; attempt++) {
      const igHost = document.getElementById("ig-mod-host");
      if (igHost && igHost.shadowRoot) {
        const fab = igHost.shadowRoot.getElementById("fab");
        const panel = igHost.shadowRoot.getElementById("panel");
        if (fab && panel && panel.hidden) { fab.click(); return true; }
        if (fab) return true;
      }
      const fbRoot = document.getElementById("fb-menu-root");
      if (fbRoot) {
        const fab = fbRoot.querySelector("#fab");
        const panel = fbRoot.querySelector("#panel");
        if (fab && panel && panel.hidden) { fab.click(); return true; }
        if (fab) return true;
      }
      await igbSleep(250);
    }
    return false;
  };

  const boot = async () => {
    try {
      await openFullMenu();
      console.log("[IG browser script] full menu opened " + VERSION);
    } catch (menuError) {
      console.warn("[IG browser script] full menu failed:", menuError);
      if (fullMenuHost) fullMenuHost.style.display = "none";
      const reopen = document.getElementById("igb-fullmenu-reopen");
      if (reopen) reopen.style.display = "flex";
      await openFloatingMenu();
    }
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", boot, { once: true });
  } else {
    boot();
  }

})();
