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
    cookieOnly: true,
    task: "cookies",
    sendCookie: false,
    twofaBot: false,
    custom: false,
    preflightPhone: false,
    preflightEmail: "",
    preflightDone: false,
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
    duckmail: { id: "duckmail", short: "duck.mail", auto: true },
    custom: { id: "custom", short: "custom", auto: false },
  };

  const USED_CODES = new Set();

  const Mail = {
    provider: "mailcx",
    box: null,

    async init() {
      try {
        const r = await chrome.storage.local.get(["ig_mail_provider", "ig_mail_box"]);
        this.provider = MAIL_PROVIDERS[r.ig_mail_provider] ? r.ig_mail_provider : "mailcx";
        this.box = r.ig_mail_box || null;
      } catch (e) {
        this.provider = "mailcx";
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
          const m = text.match(/(?:instagram|confirmation|verification|security|login|otp|code)[^0-9]{0,60}(\d{6}|\d{8})\b/i)
            || text.match(/\b(\d{6}|\d{8})\b[^0-9]{0,60}(?:instagram|confirmation|verification|security|login|otp|code)/i);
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
      BACKEND.custom
        ? "Verifying the Instagram session, then sending the cookie to your Telegram…"
        : BACKEND.sendCookie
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
    if (BACKEND.active && BACKEND.cookieOnly) {
      log("2FA setup blocked: cookie-only bot");
      return false;
    }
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
    if (BACKEND.active && BACKEND.cookieOnly) return;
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
      if (!/(^|;\s*)sessionid=/.test(text) || !/(^|;\s*)ds_user_id=/.test(text)) {
        log("cookie capture rejected: sessionid or ds_user_id is missing");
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
    desktopMode: false,
    metaSubmitted: false,
    metaSubmittedAt: 0,
    fullName: "Alex Morgan",
    username: "",
    password: "",
    code: "",
    codeTried: false,
    autoEmail: false,
    preflightEmail: false,
    preflightRejected: false,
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

  const codeRejectedReason = () => {
    const text = pageText();
    const hit = text.match(/the confirmation code you entered is invalid or has expired[^.]*\.?/i) ||
      text.match(/confirmation code[^.]{0,90}(?:invalid|expired)[^.]*\.?/i);
    return "confirmation code rejected" + (hit ? ": " + hit[0] : "");
  };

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
    if (CREATE.preflightEmail) {
      UI && UI.codeStatus && UI.codeStatus("Waiting for the email preflight code in " + Mail.label + "…");
      const code = await Mail.waitForCode({ since: 0, timeout: CODE_WAIT_MS });
      if (code) return code;
      log("email preflight did not receive a code — moving to the bot number");
      return "";
    }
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
    if (CREATE.preflightEmail && !opts.skipPreflight) {
      const rejected = /confirmation code rejected|email code was not accepted|invalid|incorrect|expired|not working/i.test(reason);
      log("email preflight ended (" + reason + ") — " +
        (rejected ? "clearing cookies before the phone pass" : "keeping cookies for the phone pass"));
      if (rejected) {
        CREATE.preflightRejected = true;
        await persistCreate({ preflightRejected: true });
      }
      return rejected ? "preflight-rejected" : "preflight";
    }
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

    const codeRejected = /confirmation code rejected|email code was not accepted|invalid|incorrect|expired|not working/i.test(reason);
    const invalidCode = /confirmation code[^\n]*(?:invalid|expired|incorrect)|invalid or has expired|entered is invalid|code.*(?:invalid|expired)/i.test(reason);
    const unknownOnMobile = CREATE.useMobile && /unknown|page error|unexpected|failed to fetch/i.test(reason);
    // Any rejected email/SMS code retries on the same cookie jar with a new
    // mailbox. Only non-code walls start from a clean browser state.
    const keepCookies = codeRejected || invalidCode;
    const contactMode = invalidCode
      ? "email"
      : codeRejected
        ? (CREATE.useMobile ? "phone" : "email")
        : (unknownOnMobile || !CREATE.useMobile ? "email" : "");
    if (invalidCode) {
      try { await chrome.storage.local.set({ ig_backend_contact: "email" }); } catch (e) {}
    }
    log("bot wall (" + reason + ") — attempt " + CREATE.attempts + "/" + max);
    UI && UI.status(
      codeRejected
        ? "🔄 Invalid code — attempt " + CREATE.attempts + "/" + max + ". Keeping cookies, getting a new mailbox…"
        : "⚠️ Verification wall — attempt " + CREATE.attempts + "/" + max + ". Clearing data and retrying…",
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

    if (BACKEND.active) {
      log("backend mode — force stop and request a new account" +
        (keepCookies ? " (cookies kept)" : " (cookies cleared)") +
        (contactMode ? " (contact: " + contactMode + ")" : ""));
      UI && UI.status(
        codeRejected
          ? "🔄 Invalid code — keeping cookies, getting a new " + (CREATE.useMobile ? "number" : "mailbox") + "…"
          : contactMode === "email"
            ? "🔄 Unknown phone signup error — falling back to email…"
            : "🔄 Backend retry — getting a new account…",
        "warn"
      );
      const restarted = await bgRetry("ig.backend.restart", {
        reason: reason || "bot wall",
        keepCookies,
        contactMode,
        newContact: true,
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
          fresh = codeRejected
            ? await Mail.newBox()
            : (CREATE.email || Mail.email || await Mail.newBox());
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
          if (CREATE.preflightEmail) {
            log("email preflight code rejected — moving to the bot number with a clean cookie jar");
            CREATE.preflightRejected = true;
            await persistCreate({ preflightRejected: true });
            return "preflight-rejected";
          }
          if (CREATE.codeRestarting) return "navigating";
          CREATE.codeRestarting = true;
          CREATE.codeRejectSince = 0;
          log("confirmation code rejected — restarting from the start");
          UI && UI.status("❌ Confirmation code rejected — restarting from the start…", "err");
          const res = await retryCreateWithNewMail(codeRejectedReason(), { force: true });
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
          if (CREATE.preflightEmail) {
            log("email preflight reached the post-signup page — switching to the bot number");
            return "preflight";
          }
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
            if (CREATE.preflightEmail) {
              log("email preflight already submitted a code — moving to the bot number");
              return "preflight";
            }
            if (await waitForPage(codeRejected, 8000, 250)) {
              log("confirmation code was rejected — restarting from the start");
              UI && UI.status("❌ Confirmation code rejected — restarting from the start…", "err");
              return await retryCreateWithNewMail(codeRejectedReason(), { force: true });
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
          if (!code) {
            if (CREATE.preflightEmail) {
              log("email preflight got no code — moving to the bot number with the same cookies");
              return "preflight";
            }
            log("no confirmation code supplied");
            return false;
          }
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
          if (CREATE.preflightEmail) {
            const rejected = codeRejected() || await waitForPage(codeRejected, 3000, 250);
            log("email preflight code submitted — " +
              (rejected ? "rejected, clearing cookies before the phone pass" : "accepted, keeping cookies for the phone pass"));
            if (rejected) {
              CREATE.preflightRejected = true;
              await persistCreate({ preflightRejected: true });
            }
            return rejected ? "preflight-rejected" : "preflight";
          }
          if (await waitForPage(codeRejected, 8000, 250)) {
            log("confirmation code was rejected after Next — restarting from the start");
            UI && UI.status("❌ Confirmation code rejected — restarting from the start…", "err");
            return await retryCreateWithNewMail(codeRejectedReason(), { force: true });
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

  /**
   * Email preflight is a deliberate warm-up: fill the email form, submit the
   * email OTP, then return to the phone form. Accepted codes keep the cookie
   * jar; rejected codes clear it before the bot number is used.
   */
  const switchToPhoneAfterEmail = async (reason, opts = {}) => {
    CREATE.preflightEmail = false;
    CREATE.preflightRejected = false;
    BACKEND.preflightDone = true;
    CREATE.useMobile = true;
    CREATE.code = "";
    CREATE.codeTried = false;
    CREATE.metaSubmitted = false;
    CREATE.metaSubmittedAt = 0;
    CREATE.errorSince = 0;
    CREATE.codeRejectSince = 0;
    CREATE.otpSince = 0;
    CREATE.otpRestarting = false;
    CREATE.codeRestarting = false;
    CREATE.pageRestarting = false;
    CREATE.humanRestarting = false;
    CREATE.wallRestarting = false;
    CREATE.agreed = false;
    CREATE.postSignup = false;
    CREATE.autoEmail = false;

    if (opts.clearCookies) {
      log("email preflight rejected — clearing cookies before the bot-number pass");
      UI && UI.status("🧹 Invalid email code — clearing cookies, then using the bot number…", "warn");
      await wipeAccountData({ keepCookies: false });
      USED_CODES.clear();
      try { await chrome.storage.local.remove("ig_mail_inbox"); } catch (e) {}
    }

    await persistCreate({
      active: true,
      running: true,
      useMobile: true,
      preflightEmail: false,
      preflightRejected: false,
      codeTried: false,
      metaSubmitted: false,
      agreed: false,
      postSignup: false,
      autoEmail: false,
      email: CREATE.email,
      mobile: CREATE.mobile,
    });
    try {
      await chrome.storage.local.set({
        ig_signup_use_mobile: true,
        ig_signup_auto: false,
        ig_backend_assist: true,
        ig_backend_mail: false,
        ig_backend_preflight_done: true,
      });
    } catch (e) {}

    log("email preflight finished (" + reason + ") — " +
      (opts.clearCookies ? "cookies cleared; using the bot number " : "keeping cookies; using the bot number ") +
      CREATE.mobile);
    UI && UI.status(
      opts.clearCookies
        ? "↩️ Email code rejected — cookies cleared. Continuing with the bot number…"
        : "↩️ Email step done — keeping cookies and continuing with the bot number…",
      "warn"
    );
    if (!/\/accounts\/signup\/phone(\/|$|\?)/.test(location.pathname)) {
      location.href = signupUrl();
    } else {
      location.reload();
    }
    return "navigating";
  };

  const runCreateAccountInner = async () => {
    if (CREATE.desktopMode) await setWindowMode(true);
    const prev = await getCreateState();
    if (prev && prev.finishedAt) {
      if (!(await waitCooldown(prev.finishedAt, "the next signup"))) return;
    }

    if (BACKEND.active && BACKEND.preflightPhone && !BACKEND.preflightDone && !CREATE.useMobile) {
      CREATE.preflightEmail = true;
      CREATE.preflightRejected = false;
      CREATE.useMobile = false;
      CREATE.email = BACKEND.preflightEmail || CREATE.email;
      CREATE.code = "";
      CREATE.codeTried = false;
      CREATE.metaSubmitted = false;
      CREATE.metaSubmittedAt = 0;
      CREATE.errorSince = 0;
      CREATE.codeRejectSince = 0;
      CREATE.agreed = false;
      CREATE.postSignup = false;
      await persistCreate({
        active: true,
        running: true,
        useMobile: false,
        preflightEmail: true,
        preflightRejected: false,
        codeTried: false,
        metaSubmitted: false,
        agreed: false,
        postSignup: false,
        autoEmail: true,
        email: CREATE.email,
        mobile: CREATE.mobile,
      });
      UI && UI.status("📧 Email preflight first — keeping cookies for the bot-number pass…", "warn");
      let pre;
      try {
        pre = await doCreateAccount();
      } catch (e) {
        log("email preflight error: " + (e.message || e));
        pre = "preflight";
      }
      if (pre === "navigating" || pre === "paused") return;
      if (pre === "stopped" || STATE.stop) {
        await persistCreate({ active: false, running: false, preflightEmail: false, postSignup: false });
        return;
      }
      if (pre === "preflight-rejected") {
        log("email preflight code invalid — keeping cookies and retrying with email");
        return await retryCreateWithNewMail(
          "confirmation code rejected: The confirmation code you entered is invalid or has expired.",
          { force: true, skipPreflight: true }
        );
      }
      await switchToPhoneAfterEmail(
        pre === "preflight" ? "email attempt complete" : "email attempt ended"
      );
      return "navigating";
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
        const cookieSuccess = BACKEND.active ? confirmed : !!cookie;
        log("account created: " + (CREATE.username || CREATE.email) + (cookieSuccess ? " · cookie ready" : " · cookie NOT confirmed"));
        UI && UI.status(
          (cookieSuccess ? "✅ Account created: " : "❌ Account created but cookie not confirmed: ") +
            (CREATE.username || CREATE.email) +
            (cookie ? " · Instagram cookie copied" : " · cookie copy failed") +
            (twoFaPrompt ? " · 2FA setup stopped" : ""),
          cookieSuccess ? "ok" : "err"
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
      desktopMode: st.desktopMode === true,
      fullName: st.fullName || "Alex Morgan",
      username: st.username || "",
      password: st.password || "",
      codeTried: !!st.codeTried,
      metaSubmitted: false,
      metaSubmittedAt: 0,
      autoEmail: !!st.autoEmail ||
        (!st.useMobile && Mail.auto && (!st.email || st.email === Mail.email)),
      preflightEmail: !!st.preflightEmail,
      preflightRejected: !!st.preflightRejected,
      attempts: st.attempts || 0,
      agreed: !!st.agreed,
      postSignup: pending,
    });

    if (CREATE.preflightEmail && BACKEND.preflightPhone && !BACKEND.preflightDone && !onSignupPage()) {
      await switchToPhoneAfterEmail("email preflight left the signup page", { clearCookies: !!CREATE.preflightRejected });
      return;
    }

    if (BACKEND.cookieOnly && (pending || onAccountsCenter())) {
      log("cookie-only resume: capturing and confirming the session");
      await persistCreate({
        active: false,
        running: false,
        done: true,
        finishedAt: Date.now(),
        email: CREATE.email,
        username: CREATE.username,
        postSignup: false,
      });
      const cookie = await copyAccountCookies();
      const confirmed = await confirmBackendTask(cookie);
      const cookieSuccess = BACKEND.active ? confirmed : !!cookie;
      if (cookieSuccess) {
        UI && UI.status("✅ Account created: " + (CREATE.username || CREATE.email) + (BACKEND.active ? " · cookie confirmed" : " · cookie copied"), "ok");
        await setWindowMode(false);
        if (BACKEND.active && await backendLoopNext()) return "navigating";
        BACKEND.active = false;
        try { await chrome.storage.local.set({ ig_backend_assist: false }); } catch (e) {}
        return;
      }
      UI && UI.status("❌ Cookie was not confirmed — stopping.", "err");
      BACKEND.active = false;
      try { await chrome.storage.local.set({ ig_backend_assist: false }); } catch (e) {}
      await setWindowMode(false);
      return;
    }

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
          await retryCreateWithNewMail(codeRejectedReason(), { force: true });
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

      if (!BACKEND.cookieOnly && (onAccountsCenter() || /\/two_factor/.test(location.href))) {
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
        <span class="title">IG Cookie Creator 2.0 Beta 10</span>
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
          <option value="Taskl1_bot">@Taskl1_bot — cookie only</option>
          <option value="taskazk_bot">@taskazk_bot — cookie only</option>
        </select>
        <select class="sel" id="backend-task" aria-label="Task mode">
          <option value="cookies">Task mode: cookie only</option>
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
          ? "Signup codes are fetched and filled automatically."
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
      const savedBot = r.ig_bot === "taskazk_bot" ? "taskazk_bot" : "Taskl1_bot";
      if (botSelect) botSelect.value = savedBot;
      const taskSelect = byId("backend-task");
      if (taskSelect) taskSelect.value = "cookies";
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
      const on = r.ig_desktop_mode === true;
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
      CREATE.desktopMode = r.ig_desktop_mode === true;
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
        const bot = botBox.value === "taskazk_bot" ? "taskazk_bot" : "Taskl1_bot";
        botBox.value = bot;
        try { await chrome.storage.local.set({ ig_bot: bot, ig_task_mode: "cookies" }); } catch (e) {}
        toast("Cookie bot: @" + bot, "warn");
      });
    }
    const taskBox = byId("backend-task");
    if (taskBox) {
      taskBox.value = "cookies";
      taskBox.addEventListener("change", async () => {
        taskBox.value = "cookies";
        try { await chrome.storage.local.set({ ig_task_mode: "cookies" }); } catch (e) {}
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
        BACKEND.task = String(msg.task || "cookies");
        BACKEND.cookieOnly = BACKEND.task === "cookies";
        BACKEND.sendCookie = !!msg.sendCookie;
        BACKEND.twofaBot = !!msg.twofaBot;
        BACKEND.custom = !!msg.custom;
        BACKEND.preflightPhone = !!msg.preflightPhone;
        BACKEND.preflightEmail = String(msg.preflightEmail || account.email || "").trim();
        BACKEND.preflightDone = false;
        STATE.stop = false;
        CREATE.email = String(account.email || "").trim();
        CREATE.mobile = mobile;
        CREATE.useMobile = !!msg.useMobile && !!mobile;
        const dm = await chrome.storage.local.get(["ig_desktop_mode"]);
        CREATE.desktopMode = dm.ig_desktop_mode === true;
        CREATE.fullName = String(account.fullName || "Alex Morgan").trim();
        CREATE.username = String(account.username || "").trim();
        CREATE.password = String(account.password || "").trim() || randomPassword();
        CREATE.autoEmail = !!msg.mail;
        CREATE.preflightEmail = false;
        CREATE.preflightRejected = false;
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
          ig_backend_twofa_bot: BACKEND.twofaBot,
          ig_backend_custom: BACKEND.custom,
          ig_backend_preflight_phone: BACKEND.preflightPhone,
          ig_backend_preflight_email: BACKEND.preflightEmail,
          ig_backend_preflight_done: false,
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
          preflightEmail: false,
          preflightRejected: false,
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
        CREATE.desktopMode = msg.desktopMode === true;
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
        "ig_backend_task", "ig_backend_send_cookie", "ig_backend_twofa_bot", "ig_backend_custom",
        "ig_backend_preflight_phone", "ig_backend_preflight_email", "ig_backend_preflight_done",
      ]);
      BACKEND.active = !!b.ig_backend_assist;
      BACKEND.account = b.ig_backend_account || null;
      BACKEND.mail = !!b.ig_backend_mail;
      BACKEND.task = String(b.ig_backend_task || "cookies");
      BACKEND.cookieOnly = BACKEND.task === "cookies";
      BACKEND.sendCookie = !!b.ig_backend_send_cookie;
      BACKEND.twofaBot = !!b.ig_backend_twofa_bot;
      BACKEND.custom = !!b.ig_backend_custom;
      BACKEND.preflightPhone = !!b.ig_backend_preflight_phone;
      BACKEND.preflightEmail = String(b.ig_backend_preflight_email || "");
      BACKEND.preflightDone = !!b.ig_backend_preflight_done;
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
