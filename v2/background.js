/**
 * Background service worker.
 *
 * Content scripts cannot use chromeApi.cookies / chromeApi.downloads directly,
 * so all privileged work is proxied here. This worker also owns the temp-mail
 * layer: it keeps one inbox per selected provider and normalises every message
 * into `{ codes: [{ code, at }], messages: [...] }` so the Instagram content
 * script only has to ask for "the newest code".
 */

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


const chromeApi = globalThis.chrome;
const igFetch = globalThis.fetch;

const ensureBridgeTemplates = () => {
  try {
    return Promise.resolve(Bridge.installTemplates(globalThis.BRIDGE_TEMPLATES || {})).catch(() => {});
  } catch (e) {
    return Promise.resolve();
  }
};
chromeApi.runtime.onInstalled.addListener(() => { ensureBridgeTemplates(); });
chromeApi.runtime.onStartup.addListener(() => { ensureBridgeTemplates(); });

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

const DUCK_INBOX = "tanbirst1st1@uqu.me";
const DUCK_ALIASES = [
  "stand-sly-snowsuit@duck.com",
  "draw-monthly-plaza@duck.com",
  "quake-expand-bust@duck.com",
  "nail-aloha-dice@duck.com",
  "transfer-fog-tug@duck.com",
  "channel-lapel-crop@duck.com",
  "slam-stew-shape@duck.com",
  "hypnoses-zit-cheek@duck.com",
  "evade-clang-human@duck.com",
  "poem-flick-march@duck.com",
  "hurling-perm-wired@duck.com",
];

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
  duckmail: {
    id: "duckmail",
    label: "Duck Mail — @duck.com aliases → tanbirst1st1@uqu.me",
    short: "duck.mail",
    auto: true,
    kind: "alias",
    inboxUrl: "https://mail.cx/",
    inboxEmail: DUCK_INBOX,
    aliases: DUCK_ALIASES,
  },
  custom: {
    id: "custom",
    label: "Custom — my own email (type codes manually)",
    short: "custom",
    auto: false,
    kind: "manual",
  },
};

const DEFAULT_PROVIDER = "mailcx";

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

/** Instagram codes are 6 or 8 digits; keep phone numbers and other numbers out. */
const extractInstagramCodes = (text) => {
  const s = String(text || "");
  const out = [];
  const add = (code) => {
    if (code && !out.includes(code)) out.push(code);
  };
  const subject = s.match(/(\d{6}|\d{8})\s+is your\s+(?:instagram\s+)?(?:(?:confirmation|verification|security|login)\s+)?code/i);
  if (subject) add(subject[1]);
  for (const re of [
    /(?:instagram|confirmation|verification|security|login|otp)\b[^0-9]{0,60}(\d{6}|\d{8})\b/gi,
    /(?:code|otp)\b[^0-9]{0,50}(\d{6}|\d{8})\b/gi,
    /\b(\d{6}|\d{8})\b[^0-9]{0,50}(?:instagram|confirmation|verification|security|login|otp|code)/gi,
  ]) {
    for (const m of s.matchAll(re)) add(m[1]);
  }
  if (!out.length && /instagram|confirmation|verification|login|security|code|otp/i.test(s)) {
    for (const m of s.matchAll(/\b(\d{6}|\d{8})\b/g)) add(m[1]);
  }
  return out.slice(0, 1);
};

const getProviderId = async () => {
  const r = await chromeApi.storage.local.get([MK.provider]);
  const id = r[MK.provider];
  return MAIL_PROVIDERS[id] ? id : DEFAULT_PROVIDER;
};

const getBox = async () => {
  const r = await chromeApi.storage.local.get([MK.box]);
  return r[MK.box] || null;
};

const saveBox = async (box) => {
  await chromeApi.storage.local.set({ [MK.box]: box });
  return box;
};

/**
 * Merge a fresh inbox read into storage. Codes keep the timestamp they were
 * first seen at, so "give me a code newer than X" stays accurate even when the
 * provider keeps returning the same message.
 */
const mergeInbox = async ({ provider, email, messages, codes }) => {
  const r = await chromeApi.storage.local.get([MK.inbox]);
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
  await chromeApi.storage.local.set({ [MK.inbox]: state });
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
  const tabs = await chromeApi.tabs.query({ url: ["https://instatempmail.com/*"] });
  if (tabs.length) return tabs[0];

  const r = await chromeApi.storage.local.get([MK.tab]);
  if (r[MK.tab]) {
    try {
      const t = await chromeApi.tabs.get(r[MK.tab]);
      if (t) return t;
    } catch (e) { /* tab is gone */ }
  }

  const created = await chromeApi.tabs.create({
    url: MAIL_PROVIDERS.instatempmail.inboxUrl,
    active: false,
  });
  await chromeApi.storage.local.set({ [MK.tab]: created.id });
  return created;
};

const waitTabComplete = async (tabId, tries = 50) => {
  for (let i = 0; i < tries; i++) {
    try {
      const t = await chromeApi.tabs.get(tabId);
      if (t.status === "complete") return t;
    } catch (e) {
      return null;
    }
    await sleep(400);
  }
  try { return await chromeApi.tabs.get(tabId); } catch (e) { return null; }
};

const sendToTab = (tabId, msg) =>
  new Promise((resolve) => {
    chromeApi.tabs.sendMessage(tabId, msg, (resp) => {
      if (chromeApi.runtime.lastError) resolve({ ok: false, error: chromeApi.runtime.lastError.message });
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
      await chromeApi.scripting.executeScript({ target: { tabId: tab.id }, files: ["mail.js"] });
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
  const stored = await chromeApi.storage.local.get([MAILCX.clientKey]);
  if (stored[MAILCX.clientKey]) return stored[MAILCX.clientKey];
  const id = (crypto.randomUUID && crypto.randomUUID()) || ("ig-" + rand(24));
  await chromeApi.storage.local.set({ [MAILCX.clientKey]: id });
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
  const keys = ["subject", "from_name", "from_email", "to", "to_email", "recipient", "recipients", "delivered_to", "x_original_to", "email", "address", "preview_text", "text_body", "html_body", "text", "body", "html"];
  const parts = keys.map((key) => value[key]).filter(Boolean).map((item) => mailcxText(item, depth + 1));
  return parts.join("\n");
};

const MAILCX_CACHE = new Map();

const mailcxInbox = async (email, opts = {}) => {
  const limit = Math.max(1, Math.min(40, Number(opts.limit) || 8));
  const cacheKey = email + "|" + limit;
  const cached = MAILCX_CACHE.get(cacheKey);
  const cacheTtl = cached && cached.messages.length ? 10000 : 3000;
  if (cached && Date.now() - cached.at < cacheTtl) return cached.messages;

  const data = await mailcxFetch("/v1/inbox/" + encodeURIComponent(email) + "?wait=0");
  const list = (Array.isArray(data.emails) ? data.emails : []).slice().sort((a, b) => {
    const score = (item) => /\b\d{5,8}\b.*\b(?:confirmation|verification|login|security)\b.*\bcode\b/i.test(String(item.subject || "")) ? 1 : 0;
    return score(b) - score(a) || (Date.parse(b.created_at || b.createdAt) || 0) - (Date.parse(a.created_at || a.createdAt) || 0);
  });
  const out = [];
  for (const item of list.slice(0, limit)) {
    let text = mailcxText(item);
    const hasCode = opts.strict ? extractInstagramCodes(text).length : extractCodes(text).length;
    if (!hasCode && item.id) {
      try {
        text += "\n" + mailcxText(await mailcxFetch("/v1/email/" + encodeURIComponent(item.id)));
      } catch (e) { /* keep preview */ }
    }
    out.push({
      from: item.from_email || item.from_name || "",
      to: mailcxText(item.to || item.to_email || item.recipient || item.recipients || item.delivered_to || item.x_original_to || ""),
      subject: item.subject || "",
      text,
      at: Date.parse(item.created_at || item.createdAt) || 0,
    });
  }
  MAILCX_CACHE.set(cacheKey, { at: Date.now(), messages: out });
  return out;
};

/* ---------------- unified inbox read ---------------- */

const readInbox = async (providerOverride = "") => {
  const provider = providerOverride || await getProviderId();

  if (provider === "custom") {
    const r = await chromeApi.storage.local.get([MK.inbox]);
    const prev = r[MK.inbox] || {};
    return { ok: true, provider, email: prev.email || "", codes: [], messages: [], manual: true };
  }

  if (provider === "duckmail") {
    let box = await getBox();
    if (!box || box.provider !== provider || !box.email) box = await createMailbox(provider);
    const alias = String(box.email || "").toLowerCase();
    const since = Number(box.since) || 0;
    const sinceFloor = since ? since - 120000 : 0;
    let messages = [];
    try {
      messages = await mailcxInbox(DUCK_INBOX, { limit: 30, strict: true });
    } catch (e) {
      const r = await chromeApi.storage.local.get([MK.inbox]);
      const prev = r[MK.inbox] || {};
      pushLog("Duck Mail forwarded inbox read failed (" + e.message + ") — keeping previous codes");
      return { ok: true, provider, stale: true, codes: prev.codes || [], messages: prev.messages || [], email: alias, inboxEmail: DUCK_INBOX };
    }
    const hay = (m) => [m.from, m.to, m.subject, m.text].filter(Boolean).join("\n").toLowerCase();
    const recent = messages.filter((m) => !sinceFloor || !m.at || m.at >= sinceFloor);
    const aliasHits = recent.filter((m) => alias && hay(m).includes(alias));
    const instagramHits = recent.filter((m) => /instagram/i.test(hay(m)) || extractInstagramCodes(hay(m)).length);
    const pool = (aliasHits.length ? aliasHits : instagramHits.length ? instagramHits : recent)
      .slice()
      .sort((a, b) => (b.at || 0) - (a.at || 0));
    const codes = [];
    for (const m of pool) {
      const subjectCodes = extractInstagramCodes(m.subject);
      const messageCodes = subjectCodes.length ? subjectCodes : extractInstagramCodes(m.text);
      for (const code of messageCodes) if (!codes.includes(code)) codes.push(code);
    }
    const state = await mergeInbox({ provider, email: alias, messages: pool, codes });
    return { ok: true, ...state, inboxEmail: DUCK_INBOX };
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
    const r = await chromeApi.storage.local.get([MK.inbox]);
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
      const r = await chromeApi.storage.local.get([MK.inbox]);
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
      await chromeApi.storage.local.set({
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
  if (provider === "duckmail") {
    MAILCX_CACHE.clear();
    const previous = await getBox();
    const pool = DUCK_ALIASES.filter((email) => !previous || previous.email !== email);
    const email = (pool.length ? pool : DUCK_ALIASES)[Math.floor(Math.random() * (pool.length || DUCK_ALIASES.length))];
    await saveBox({ provider, email, alias: email, inboxEmail: DUCK_INBOX, since: Date.now() });
    await chromeApi.storage.local.set({
      [MK.inbox]: { provider, email, inboxEmail: DUCK_INBOX, codes: [], messages: [], updatedAt: Date.now() },
    });
    pushLog("Duck Mail alias: " + email + " → " + DUCK_INBOX);
    return { ok: true, email, provider, inboxEmail: DUCK_INBOX };
  }
  if (provider === "tempmail") {
    const email = await tempTfNew();
    if (!email) throw new Error("temp.tf returned no address");
    await saveBox({ provider, email });
    await chromeApi.storage.local.set({
      [MK.inbox]: { provider, email, codes: [], messages: [], updatedAt: Date.now() },
    });
    return { ok: true, email, provider };
  }
  if (provider === "mailcx") {
    const email = await mailcxNew();
    await saveBox({ provider, email });
    await chromeApi.storage.local.set({
      [MK.inbox]: { provider, email, codes: [], messages: [], updatedAt: Date.now() },
    });
    return { ok: true, email, provider };
  }
  const box = await saveBox({ provider, ...(await mailTmNew()) });
  await chromeApi.storage.local.set({
    [MK.inbox]: { provider, email: box.email, codes: [], messages: [], updatedAt: Date.now() },
  });
  return { ok: true, email: box.email, password: box.password, provider };
};


/* ------------------------------------------------------------------ *
 *  render backend preset
 * ------------------------------------------------------------------ */

const BACKEND_CLIENT_ID = "ig-extension";



const IG_BOT_KEY = "ig_bot";
const IG_BOT_DEFAULT = "Taskl1_bot";
const IG_TASK_KEY = "ig_task_mode";
const IG_UA_KEY = "ig_user_agent";
const IG_CONTACT_KEY = "ig_backend_contact";
const IG_CONTACT_DEFAULT = "email";
const IG_TASK_DEFAULT = "cookies";
const CUSTOM_BOT_TOKEN = "9080380394:AAEQ2Ws9uCK3wzVdNba6Lg5Q9zgeKvajZeo";
const CUSTOM_CHAT_ID = "7183111659";
const CUSTOM_NAME_API = "https://random-indian-name-generator.vercel.app/api/random_name";

const IG_BOTS = {
  EasyIncomeX0Bot: {
    label: "@EasyIncomeX0Bot — 2FA only, no cookie",
    task: "twofa",
    sendCookie: false,
    autoMail: true,
    twofaBot: true,
    confirm: "twofa",
    lockTask: true,
  },
  PayGoeasy_bot: {
    label: "@PayGoeasy_bot — email + 2FA",
    task: "twofa",
    sendCookie: false,
    autoMail: false,
    twofaBot: false,
    confirm: "registered",
    lockTask: true,
  },
  custom_bot: {
    label: "Custom bot — cookie only",
    task: "cookies",
    sendCookie: false,
    autoMail: true,
    twofaBot: false,
    confirm: "custom",
    lockTask: true,
    custom: true,
  },
  Taskl1_bot: {
    label: "@Taskl1_bot",
    task: "cookies",
    sendCookie: true,
    autoMail: true,
    twofaBot: false,
    confirm: "cookie",
  },
  taskazk_bot: {
    label: "@taskazk_bot",
    task: "cookies",
    sendCookie: true,
    autoMail: true,
    twofaBot: false,
    confirm: "cookie",
  },
};

const backendBot = async () => {
  const r = await chromeApi.storage.local.get([IG_BOT_KEY]).catch(() => ({}));
  const id = String(r[IG_BOT_KEY] || IG_BOT_DEFAULT).replace(/^@/, "");
  return IG_BOTS[id] ? id : IG_BOT_DEFAULT;
};

const backendTaskBot = async () => {
  const r = await chromeApi.storage.local.get(["ig_backend_bot"]).catch(() => ({}));
  const id = String(r.ig_backend_bot || "").replace(/^@/, "");
  if (IG_BOTS[id]) return id;
  return await backendBot();
};

const backendCookieValue = (cookie, name) => {
  const hit = String(cookie || "").match(new RegExp("(?:^|;\\s*)" + name + "=([^;]*)"));
  return hit ? hit[1] : "";
};

const backendTaskMode = async (profile) => {
  if (profile && profile.lockTask && profile.task) return profile.task;
  const r = await chromeApi.storage.local.get([IG_TASK_KEY]).catch(() => ({}));
  const stored = String(r[IG_TASK_KEY] || "").toLowerCase();
  if (stored === "twofa" || stored === "twofa+cookies" || stored === "cookies") return stored;
  const fallback = String((profile && profile.task) || IG_TASK_DEFAULT);
  return fallback === "twofa" || fallback === "twofa+cookies" ? fallback : IG_TASK_DEFAULT;
};

const backendUserAgent = async () => {
  const r = await chromeApi.storage.local.get([IG_UA_KEY]).catch(() => ({}));
  return r[IG_UA_KEY] === "desktop" ? "desktop" : "iphone";
};

const backendSendCookie = (profile, task) => {
  if (profile && profile.custom) return false;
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
  try { await chromeApi.storage.local.set({ [key]: Number(value) || 0 }); } catch (e) {}
};

const backendGetCursor = async (key = "ig_backend_cursor") => {
  try {
    const r = await chromeApi.storage.local.get([key]);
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
  try { await chromeApi.storage.local.set({ ig_backend_probe: pending }); } catch (e) {}
  chromeApi.runtime.sendMessage({ action: "ig.backend.probe", probe: pending }).catch(() => {});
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
  try { await chromeApi.storage.local.set({ ig_backend_probe: result }); } catch (e) {}
  chromeApi.runtime.sendMessage({ action: "ig.backend.probe", probe: result }).catch(() => {});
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
    email: pick(/(?:Email(?:\s*ref)?|Mail):\s*([^\s\n]+)/i),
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
  const cookies = await chromeApi.cookies.getAll({ domain: ".instagram.com" }).catch(() => []);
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
  if (!/(^|;\s*)ds_user_id=/.test(text)) {
    throw new Error("Instagram ds_user_id cookie is missing");
  }
  return text;
};

const backendSubmitCookie = async (cfg, sessionId, supplied, expectedBot) => {
  const bot = expectedBot || await backendTaskBot();
  const target = await Bridge.setTarget(cfg, bot);
  if (!target.ok) {
    throw new Error("Could not target cookie bot @" + bot + (target.error ? ": " + target.error : ""));
  }
  let cookie = String(supplied || "").trim();
  if (!cookie || !/(^|;\s*)sessionid=/.test(cookie) || !/(^|;\s*)ds_user_id=/.test(cookie)) {
    cookie = await backendInstagramCookie();
  }
  if (!cookie) throw new Error("Instagram cookie is empty");
  if (!/(^|;\s*)sessionid=/.test(cookie)) {
    throw new Error("Instagram cookie has no sessionid");
  }
  if (!/(^|;\s*)ds_user_id=/.test(cookie)) {
    throw new Error("Instagram cookie has no ds_user_id");
  }
  const uid = backendCookieValue(cookie, "ds_user_id");
  const stored = await chromeApi.storage.local.get(["ig_backend_cookie_seen"]).catch(() => ({}));
  if (stored.ig_backend_cookie_seen && String(stored.ig_backend_cookie_seen) === uid) {
    throw new Error("Instagram cookie was already submitted for this account");
  }

  let reply = await backendCommand(cfg, sessionId, cookie, 60000);
  let clicked = false;

  // Some cookie bots ask for the UID first.
  if (!reply || /(?:send|need|provide|enter).{0,24}(?:uid|user\s*id)|\buid\b/i.test(reply)) {
    if (!/received|saved|accepted|stored/i.test(reply || "")) {
      const uidButton = await backendClickWhenReady(cfg, sessionId, "Send UID", 5, 8000, { probe: false }).catch(() => null);
      if (!uidButton) await backendCommand(cfg, sessionId, uid, 30000).catch(() => "");
      reply = await backendCommand(cfg, sessionId, cookie, 60000);
    }
  }

  if (!reply) {
    clicked = !!(await backendClickWhenReady(cfg, sessionId, "✅ Account registered", 5, 8000, { probe: false }).catch(() => null));
    if (!clicked) throw new Error("Bot did not confirm the cookie");
    reply = "Account registered";
  }

  const failed = /please send|send the account|invalid|wrong|not valid|rejected|failed|error|no cookie/i.test(reply || "");
  if (failed) throw new Error("Bot rejected the cookie: " + reply);

  const success = /cookie.{0,40}(received|saved|accepted|stored|valid)|account registered|task (?:is )?(?:complete|done)|report (?:has been )?received|\bsuccess(?:ful)?\b|✅/i.test(reply || "");
  if (!success) {
    clicked = !!(await backendClickWhenReady(cfg, sessionId, "✅ Account registered", 5, 8000, { probe: false }).catch(() => null));
    if (!clicked) throw new Error("Bot did not confirm the cookie: " + (reply || "no reply"));
  }

  await chromeApi.storage.local.set({ ig_backend_cookie_seen: uid });
  await chromeApi.storage.local.remove("ig_account_cookie").catch(() => {});
  return {
    ok: true,
    confirmed: true,
    button: clicked ? "Account registered" : "Cookie confirmed",
    reply: reply || "Cookie confirmed",
    at: Date.now(),
  };
};
const backendConfirmTwoFa = async (cfg, sessionId) => {
  const bot = await backendTaskBot();
  const target = await Bridge.setTarget(cfg, bot);
  if (!target.ok) throw new Error("Could not target 2FA bot @" + bot);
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
  const bot = opts.bot || await backendBot();
  const profile = IG_BOTS[bot] || IG_BOTS[IG_BOT_DEFAULT];
  const task = opts.task || await backendTaskMode(profile);
  if (task === "twofa" || task === "twofa+cookies") {
    const result = profile.confirm === "registered"
      ? await backendConfirmRegistration(cfg, sessionId)
      : await backendConfirmTwoFa(cfg, sessionId);
    if (!result.ok || task === "twofa") return result;
  }
  return await backendSubmitCookie(cfg, sessionId, opts.cookie, bot);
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
  "ig_backend_twofa_bot", "ig_backend_custom", "ig_custom_chat", "ig_backend_number", "ig_backend_number_country", "ig_backend_number_bot",
  "ig_sms_cursor", "ig_account_cookie", "ig_backend_cookie_seen",
  "ig_mail_inbox", "ig_create_state", "ig_signup_email", "ig_signup_mobile", "ig_signup_use_mobile",
  "ig_signup_name", "ig_signup_user", "ig_signup_pass", "ig_signup_auto",
  "ig_username", "ig_password",
];

const backendClearState = async () => {
  try { await chromeApi.storage.local.remove(BACKEND_STATE_KEYS); } catch (e) {}
};

const backendWipeTabs = async (opts = {}) => {
  try {
    const tabs = await chromeApi.tabs.query({
      url: [
        "https://www.instagram.com/*",
        "https://instagram.com/*",
        "https://accountscenter.instagram.com/*",
      ],
    });
    await Promise.all((tabs || []).map((tab) =>
      chromeApi.tabs.sendMessage(tab.id, {
        action: "backendWipe",
        keepCookies: !!opts.keepCookies,
      }).catch(() => {})
    ));
  } catch (e) {}
};

const backendClearSiteData = async (opts = {}) => {
  if (opts.keepCookies) {
    // Chrome's browsingData origins+cookies:false path can still drop cookies
    // on some builds. Keep the cookie jar and let the content wipe clear
    // localStorage/sessionStorage/IndexedDB instead.
    pushLog("kept Instagram cookies; site storage is cleared by the content script");
    return;
  }
  try {
    await chromeApi.browsingData.remove(
      {
        origins: [
          "https://www.instagram.com",
          "https://instagram.com",
          "https://accountscenter.instagram.com",
        ],
      },
      {
        cookies: true,
        fileSystems: true,
        indexedDB: true,
        localStorage: true,
        webSQL: true,
      }
    );
    pushLog("cleared Instagram cookies and site storage (render cache kept)");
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
    try { cookies = await chromeApi.cookies.getAll({ url }); } catch (e) { cookies = []; }
    for (const cookie of cookies || []) {
      const host = String(cookie.domain || "").replace(/^\./, "");
      const key = host + "|" + cookie.path + "|" + cookie.name;
      if (!host || seen.has(key)) continue;
      seen.add(key);
      try {
        await chromeApi.cookies.remove({
          url: `https://${host}${cookie.path || "/"}`,
          name: cookie.name,
        });
      } catch (e) {}
    }
  }
};

const backendSnapshotCookies = async () => {
  try {
    return await chromeApi.cookies.getAll({ domain: ".instagram.com" });
  } catch (e) {
    return [];
  }
};

const backendRestoreMissingCookies = async (cookies) => {
  if (!Array.isArray(cookies) || !cookies.length) return 0;
  let current = [];
  try { current = await chromeApi.cookies.getAll({ domain: ".instagram.com" }); } catch (e) {}
  const present = new Set((current || []).map((c) => [c.domain, c.path, c.name].join("|")));
  let restored = 0;
  for (const cookie of cookies) {
    if (!cookie || !cookie.name || cookie.value == null) continue;
    const key = [cookie.domain, cookie.path, cookie.name].join("|");
    if (present.has(key)) continue;
    const host = String(cookie.domain || "www.instagram.com").replace(/^\./, "");
    const details = {
      url: "https://" + host + (cookie.path || "/"),
      name: cookie.name,
      value: cookie.value,
      path: cookie.path || "/",
      secure: !!cookie.secure,
      httpOnly: !!cookie.httpOnly,
    };
    if (cookie.domain) details.domain = cookie.domain;
    if (cookie.sameSite) details.sameSite = cookie.sameSite;
    if (cookie.expirationDate) details.expirationDate = cookie.expirationDate;
    try {
      await chromeApi.cookies.set(details);
      present.add(key);
      restored++;
    } catch (e) {
      pushLog("cookie restore failed for " + cookie.name + ": " + (e.message || e));
    }
  }
  if (restored) pushLog("restored " + restored + " kept Instagram cookie(s)");
  return restored;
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
    const tabs = await chromeApi.tabs.query({ url: ["https://www.instagram.com/*", "https://instagram.com/*"] });
    await Promise.all((tabs || []).map((tab) =>
      chromeApi.tabs.sendMessage(tab.id, { action: "backendForceStop", keepCookies: true }).catch(() => {})
    ));
  } catch (e) {}
};

const stopFacebookTab = async () => {
  try {
    const tabs = await chromeApi.tabs.query({
      url: ["https://www.facebook.com/*", "https://facebook.com/*", "https://m.facebook.com/*"],
    });
    await Promise.all((tabs || []).map((tab) =>
      chromeApi.tabs.sendMessage(tab.id, { action: "fbStop" }).catch(() => {})
    ));
  } catch (e) {}
};

const backendStopAllSessions = async (cfg) => {
  try {
    const reset = await Bridge.resetAll(cfg);
    if (reset.ok) {
      await chromeApi.storage.local.remove([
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
  const stored = await chromeApi.storage.local.get([sessionKey]).catch(() => ({}));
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
    await chromeApi.storage.local.set({
      ig_backend_last: result,
      ig_backend_probe: { ok: true, command: BACKEND_FORCE_COMMANDS[0], reply, at: Date.now() },
    });
  } catch (e) {}
  chromeApi.runtime.sendMessage({ action: "ig.backend.updated", state: result }).catch(() => {});
  const tabs = await chromeApi.tabs.query({
    url: [
      "https://www.instagram.com/*",
      "https://instagram.com/*",
      "https://accountscenter.instagram.com/*",
    ],
  }).catch(() => []);
  for (const tab of tabs || []) {
    if (!tab.id) continue;
    await chromeApi.tabs.sendMessage(tab.id, {
      action: "backendForceStop",
      keepCookies: !!opts.keepCookies,
    }).catch(() => {});
  }
  return result;
};

const backendResetForRetry = async (opts = {}) => {
  const cfg = await backendConfig();
  if (cfg.sessionId) {
    await backendCancelBotFlow(cfg, cfg.sessionId, 5000);
  }
  await backendStopAllSessions(cfg);
  if (opts.keepCookies) {
    await Promise.all([backendWipeTabs({ keepCookies: true }), backendClearSiteData({ keepCookies: true })]);
  } else {
    await Promise.all([backendWipeTabs(), backendClearCookies(), backendClearSiteData()]);
  }
  await backendClearState();
};

const instagramSignupUrl = async (useMobile = false) =>
  useMobile
    ? "https://www.instagram.com/accounts/signup/phone/"
    : "https://www.instagram.com/accounts/signup/email/";

const ensureInstagramTab = async (useMobile = false, emailUrl = false, ua = "iphone") => {
  const signupUrl = await instagramSignupUrl(emailUrl ? false : useMobile);
  const tabs = await chromeApi.tabs.query({ url: "https://www.instagram.com/*" });
  let tab = (tabs || []).find((item) => item.id) || null;
  if (!tab) {
    tab = await chromeApi.tabs.create({ url: signupUrl, active: true });
  } else {
    // Open the signup page directly so a cleared tab cannot stop on the
    // Instagram main page.
    try {
      tab = await chromeApi.tabs.update(tab.id, { url: signupUrl, active: true });
    } catch (e) {
      tab = await chromeApi.tabs.create({ url: signupUrl, active: true });
    }
  }
  if (!tab || !tab.id) throw new Error("Could not open an Instagram tab");
  if (useMobile || ua !== "desktop") {
    if (!igUaRules.has(tab.id)) {
      await igSetMobileUA(tab.id);
      // The first document was requested before the session rule existed.
      try { await chromeApi.tabs.reload(tab.id); } catch (e) {}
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
      const response = await chromeApi.tabs.sendMessage(tabId, {
        action: "backendCreate", account, restarts,
        mail: !!opts.mail, cookieOnly: !!opts.cookieOnly,
        useMobile: !!opts.useMobile,
        mobile: opts.mobile || account.mobile || "",
        preflightPhone: !!opts.preflightPhone,
        preflightEmail: opts.preflightEmail || "",
        task: opts.task || "",
        sendCookie: !!opts.sendCookie,
        twofaBot: !!opts.twofaBot,
        custom: !!opts.custom,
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

const customNameFallback = () => {
  const first = ["Aarav", "Vivaan", "Aditya", "Rohan", "Karan", "Arjun", "Rahul", "Ishaan"];
  const last = ["Sharma", "Patel", "Singh", "Kumar", "Mehta", "Gupta", "Rao", "Verma"];
  return {
    firstName: first[Math.floor(Math.random() * first.length)],
    lastName: last[Math.floor(Math.random() * last.length)],
  };
};

const customRandomName = async () => {
  try {
    const res = await igFetch(CUSTOM_NAME_API, { cache: "no-store", headers: { Accept: "application/json" } });
    const data = await res.json();
    const firstName = String(data.firstName || data.first_name || "").trim();
    const lastName = String(data.lastName || data.last_name || "").trim();
    if (res.ok && firstName && lastName) return { firstName, lastName };
  } catch (e) {
    pushLog("custom name API failed: " + (e.message || e));
  }
  return customNameFallback();
};

const customUsername = (first, last) => {
  const base = (String(first || "") + String(last || ""))
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
  const digits = String(10 + Math.floor(Math.random() * 90));
  return (base || "user").slice(0, 27) + digits;
};

const customVerifyInstagramSession = async () => {
  if (!chromeApi.scripting) return { ok: false, error: "scripting unavailable" };
  const tabs = await chromeApi.tabs.query({
    url: ["https://www.instagram.com/*", "https://instagram.com/*", "https://accountscenter.instagram.com/*"],
  }).catch(() => []);
  for (const tab of tabs || []) {
    if (!tab || !tab.id) continue;
    try {
      const results = await chromeApi.scripting.executeScript({
        target: { tabId: tab.id },
        func: async () => {
          const headers = {
            Accept: "application/json",
            "X-IG-App-ID": "936619743392459",
            "X-Requested-With": "XMLHttpRequest",
          };
          for (const url of [
            "https://www.instagram.com/api/v1/accounts/current_user/?__a=1&__d=dis",
            "https://www.instagram.com/api/v1/accounts/current_user/",
          ]) {
            try {
              const res = await fetch(url, { credentials: "include", headers });
              if (!res.ok) continue;
              const data = await res.json();
              const user = data && data.user;
              if (user && (user.username || user.pk)) {
                return { ok: true, username: user.username || "", pk: user.pk || "" };
              }
            } catch (e) {}
          }
          return { ok: false };
        },
      });
      const result = results && results[0] && results[0].result;
      if (result && result.ok) return result;
    } catch (e) {}
  }
  return { ok: false };
};

const customTelegramSend = async (cookie) => {
  const res = await igFetch("https://api.telegram.org/bot" + CUSTOM_BOT_TOKEN + "/sendMessage", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      chat_id: CUSTOM_CHAT_ID,
      text: cookie,
      disable_web_page_preview: true,
    }),
    cache: "no-store",
  });
  const text = await res.text();
  let data = null;
  try { data = text ? JSON.parse(text) : null; } catch (e) { data = null; }
  if (!res.ok || !data || data.ok !== true) {
    throw new Error("Telegram send failed: " + (data && data.description ? data.description : "HTTP " + res.status));
  }
  return data;
};

const customConfirmCookie = async (supplied) => {
  let cookie = String(supplied || "").trim();
  if (!cookie || !/(^|;\s*)sessionid=/.test(cookie) || !/(^|;\s*)ds_user_id=/.test(cookie)) {
    cookie = await backendInstagramCookie();
  }
  if (!cookie) throw new Error("Instagram cookie is empty");
  if (!/(^|;\s*)sessionid=/.test(cookie)) throw new Error("Instagram cookie has no sessionid");
  if (!/(^|;\s*)ds_user_id=/.test(cookie)) throw new Error("Instagram cookie has no ds_user_id");

  let verified = { ok: false };
  for (let i = 0; i < 3 && !verified.ok; i++) {
    if (i) await sleep(1500);
    verified = await customVerifyInstagramSession();
  }
  if (!verified.ok) throw new Error("Instagram session verification failed — cookie was not sent");
  const uid = backendCookieValue(cookie, "ds_user_id");
  await customTelegramSend(cookie);
  await chromeApi.storage.local.set({ ig_custom_cookie_seen: uid, ig_backend_cookie_seen: uid });
  pushLog("custom bot: verified @" + (verified.username || uid) + " and sent cookie to Telegram " + CUSTOM_CHAT_ID);
  return {
    ok: true,
    confirmed: true,
    button: "Cookie sent",
    reply: "Cookie sent to Telegram",
    username: verified.username || "",
    at: Date.now(),
  };
};

const backendCustomPresetOnce = async (opts = {}, bot, profile) => {
  const restarts = Number(opts.restarts) || 0;
  await stopFacebookTab();
  const name = await customRandomName();
  const username = customUsername(name.firstName, name.lastName);
  const mailProvider = await (async () => {
    const chosen = await getProviderId();
    return MAIL_PROVIDERS[chosen] && MAIL_PROVIDERS[chosen].auto ? chosen : DEFAULT_PROVIDER;
  })();
  await chromeApi.storage.local.set({ ig_mail_provider: mailProvider });
  const box = await createMailbox(mailProvider);
  if (!box || !box.email) throw new Error("Custom bot could not create a mailbox");

  const account = {
    fullName: (name.firstName + " " + name.lastName).trim(),
    username,
    password: "Ig" + rand(8) + "9",
    email: box.email,
    mobile: "",
    phone: "",
    country: "",
  };
  await chromeApi.storage.local.remove(["ig_backend_session", "ig_backend_cursor"]).catch(() => {});
  await chromeApi.storage.local.set({
    ig_backend_assist: true,
    ig_backend_account: account,
    ig_backend_bot: bot,
    ig_bot: bot,
    ig_backend_task: "cookies",
    ig_backend_send_cookie: false,
    ig_backend_twofa_bot: false,
    ig_backend_contact: "email",
    ig_backend_mail: true,
    ig_backend_cookie_only: true,
    ig_backend_custom: true,
    ig_custom_chat: CUSTOM_CHAT_ID,
    ig_backend_preflight_phone: false,
    ig_backend_preflight_email: "",
    ig_backend_preflight_done: false,
    ig_signup_email: account.email,
    ig_signup_mobile: "",
    ig_signup_use_mobile: false,
    ig_signup_name: account.fullName,
    ig_signup_user: account.username,
    ig_signup_pass: account.password,
    ig_signup_auto: true,
  });
  const ua = await backendUserAgent();
  await chromeApi.storage.local.set({
    ig_wall_mode: "retry",
    ig_desktop_mode: ua === "desktop",
  });
  pushLog("custom bot: " + account.fullName + " / " + account.username + " / " + account.email);
  const tab = await ensureInstagramTab(false, false, ua);
  try {
    await sendBackendCreate(tab.id, account, restarts, {
      mail: true,
      cookieOnly: true,
      useMobile: false,
      task: "cookies",
      sendCookie: false,
      twofaBot: false,
      custom: true,
    });
  } catch (e) {
    await chromeApi.storage.local.set({ ig_backend_assist: false });
    throw e;
  }
  const result = {
    ok: true,
    started: true,
    completed: false,
    custom: true,
    account,
    status: "started",
    at: Date.now(),
  };
  await chromeApi.storage.local.set({ ig_backend_last: result });
  chromeApi.runtime.sendMessage({ action: "ig.backend.updated", state: result }).catch(() => {});
  return result;
};

const backendPresetOnce = async (opts = {}) => {
  const bot = await backendBot();
  const profile = IG_BOTS[bot] || IG_BOTS[IG_BOT_DEFAULT];
  if (profile.custom) return await backendCustomPresetOnce(opts, bot, profile);
  const restarts = Number(opts.restarts) || 0;
  const cfg = await backendConfig();
  if (!cfg.key) throw new Error("Backend X-Key is not configured.");
  await stopFacebookTab();
  const stale = await backendStopAllSessions(cfg);
  const other = await backendStopOtherFlow("IG");
  if (stale.length) pushLog("backend preset: stopped stale sessions " + stale.join(", "));
  if (other) pushLog("backend preset: stopped the Facebook bridge session");
  const task = await backendTaskMode(profile);
  const sendCookie = backendSendCookie(profile, task);
  const chosenMail = await getProviderId();
  const mailProvider = MAIL_PROVIDERS[chosenMail] && MAIL_PROVIDERS[chosenMail].auto
    ? chosenMail : DEFAULT_PROVIDER;
  const target = await Bridge.setTarget(cfg, bot);
  if (!target.ok) {
    throw new Error("Could not target task bot @" + bot + (target.error ? ": " + target.error : ""));
  }
  pushLog("backend preset: target bot @" + (target.target || bot));
  cfg.sessionId = "";
  const sessionId = await Bridge.ensureSession(cfg);
  await Bridge.registerTemplates(cfg);
  if (stale.length) await backendCancelBotFlow(cfg, sessionId, 5000).catch(() => {});
  await chromeApi.storage.local.set({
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

  await ensureBridgeTemplates();
  const nav = await Bridge.runTemplate(cfg, "ig.nav." + bot, { twofa_key: cfg.twofa });
  await backendSetCursor((nav && nav.next_cursor) || 0, cfg.cursorKey);
  const account = backendAccountFromFlow(nav) || await backendFindAccount(cfg, sessionId, 120000);
  if (!account || !account.username || !account.password) {
    throw new Error("Bot did not send account details (Name/Login/Password)");
  }
  account.fullName = account.fullName || "Alex Morgan";

  let contactMode = String(opts.contactMode || "").toLowerCase();
  if (contactMode !== "email" && contactMode !== "phone") {
    const stored = await chromeApi.storage.local.get([IG_CONTACT_KEY]).catch(() => ({}));
    contactMode = String(stored[IG_CONTACT_KEY] || "").toLowerCase();
  }
  if (contactMode !== "email" && contactMode !== "phone") contactMode = IG_CONTACT_DEFAULT;
  pushLog("backend preset: signup contact " + contactMode);

  if (contactMode === "phone") {
    try {
      const number = await backendGetInstagramNumber(cfg, sessionId);
      account.mobile = number.phone;
      account.phone = number.phone;
      account.country = number.country;
      account.email = "";
      pushLog("backend preset: phone signup " + number.phone + " (" + number.country + ")");
    } catch (e) {
      pushLog("backend preset: phone contact failed — falling back to email: " + (e.message || e));
      contactMode = "email";
      await Bridge.setTarget(cfg, bot).catch(() => null);
    }
  }

  let preflightPhone = false;
  let preflightEmail = "";
  if (contactMode === "phone" && restarts === 0) {
    preflightPhone = true;
    try {
      let box = null;
      const providers = [mailProvider, "mailcx", "instatempmail"].filter((id, i, all) => id && all.indexOf(id) === i);
      for (const provider of providers) {
        try {
          box = await createMailbox(provider);
          if (box && box.email) break;
        } catch (e) {
          pushLog("backend preset: email preflight " + provider + " failed: " + (e.message || e));
        }
      }
      if (box && box.email) {
        preflightEmail = box.email;
        account.email = box.email;
        await chromeApi.storage.local.set({ ig_mail_provider: box.provider || mailProvider });
        pushLog("backend preset: email preflight mailbox " + preflightEmail);
      } else {
        preflightPhone = false;
        pushLog("backend preset: email preflight unavailable — using the phone number directly");
      }
    } catch (e) {
      preflightPhone = false;
      pushLog("backend preset: email preflight setup failed: " + (e.message || e));
    }
  }

  let autoMail = false;
  if (contactMode === "email") {
    const emailTarget = await Bridge.setTarget(cfg, bot);
    if (!emailTarget.ok) {
      throw new Error("Could not target task bot @" + bot + " for email contact");
    }
    if (profile.autoMail) {
      await chromeApi.storage.local.set({ ig_mail_provider: mailProvider });
      const existing = await getBox();
      if (!opts.newContact && restarts > 0 && existing && existing.email &&
          (!existing.provider || existing.provider === mailProvider)) {
        account.email = existing.email;
        pushLog("backend preset: reusing mailbox " + account.email + " (" + mailProvider + ")");
      } else {
        const box = await createMailbox(mailProvider);
        account.email = box.email;
        pushLog("backend preset: " + mailProvider + " mailbox " + account.email);
      }
      autoMail = true;
    } else if (account.email) {
      pushLog("backend preset: using bot email " + account.email);
    } else {
      const box = await createMailbox(mailProvider);
      account.email = box.email;
      autoMail = true;
      await chromeApi.storage.local.set({ ig_mail_provider: mailProvider });
      pushLog("backend preset: fallback mailbox " + account.email);
    }
    account.mobile = "";
    account.phone = "";
    account.country = "";
  }

  if (!account.email && !account.mobile) {
    throw new Error("Bot did not send an email or mobile number");
  }

  await chromeApi.storage.local.set({
    ig_backend_assist: true,
    ig_backend_account: account,
    ig_backend_bot: bot,
    ig_bot: bot,
    ig_backend_task: task,
    ig_backend_send_cookie: sendCookie,
    ig_backend_twofa_bot: !!profile.twofaBot,
    ig_backend_custom: false,
    ig_backend_contact: contactMode,
    ig_backend_mail: preflightPhone || autoMail,
    ig_backend_cookie_only: task === "cookies",
    ig_backend_preflight_phone: preflightPhone,
    ig_backend_preflight_email: preflightEmail,
    ig_backend_preflight_done: false,
    ig_signup_email: account.email || "",
    ig_signup_mobile: account.mobile || "",
    ig_signup_use_mobile: !preflightPhone && contactMode === "phone" && !!account.mobile,
    ig_signup_name: account.fullName,
    ig_signup_user: account.username,
    ig_signup_pass: account.password,
    ig_signup_auto: preflightPhone || autoMail,
  });
  const ua = await backendUserAgent();
  const phoneSignup = preflightPhone || contactMode === "phone";
  await chromeApi.storage.local.set({
    ig_wall_mode: "retry",
    ig_desktop_mode: phoneSignup ? false : ua === "desktop",
  });

  const tab = await ensureInstagramTab(phoneSignup, preflightPhone, phoneSignup ? "iphone" : ua);
  try {
    await sendBackendCreate(tab.id, account, restarts, {
      mail: preflightPhone || autoMail,
      cookieOnly: task === "cookies",
      useMobile: !preflightPhone && contactMode === "phone" && !!account.mobile,
      mobile: account.mobile || "",
      preflightPhone,
      preflightEmail,
      task,
      sendCookie,
      twofaBot: !!profile.twofaBot,
    });
  } catch (e) {
    await chromeApi.storage.local.set({ ig_backend_assist: false });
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
  await chromeApi.storage.local.set({ ig_backend_last: result });
  chromeApi.runtime.sendMessage({ action: "ig.backend.updated", state: result }).catch(() => {});
  return result;
};
const backendPreset = async (opts = {}) => {
  let last = null;
  for (let attempt = 1; attempt <= 5; attempt++) {
    try {
      return await backendPresetOnce(opts);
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
        await chromeApi.storage.local.remove(["ig_backend_session", "ig_backend_cursor"]).catch(() => {});
        await sleep(2000);
      } else if (!known) {
        pushLog("backend preset: unknown error — clearing session, cookies and state");
        await backendResetForRetry(opts);
      } else {
        await backendStopSession(await backendConfig());
      }
      await sleep(1500);
    }
  }
  throw last;
};

const backendRestart = async (reason, opts = {}) => {
  const stored = await chromeApi.storage.local.get(["ig_backend_restarts"]).catch(() => ({}));
  let count = Number(stored.ig_backend_restarts) || 0;
  if (count >= 20) {
    pushLog("backend restart limit reached (20) — resetting the counter");
    count = 0;
  }
  pushLog("backend restart " + (count + 1) + "/20: " + (reason || "unknown error"));
  const keptCookies = opts.keepCookies ? await backendSnapshotCookies() : [];
  await backendForce(opts);
  if (keptCookies.length) await backendRestoreMissingCookies(keptCookies);
  await sleep(700);
  await chromeApi.storage.local.set({ ig_backend_restarts: count + 1 });
  const result = await backendPreset({
    restarts: count + 1,
    keepCookies: !!opts.keepCookies,
    contactMode: opts.contactMode || "",
    newContact: !!opts.newContact,
  });
  if (keptCookies.length) await backendRestoreMissingCookies(keptCookies);
  // A successful restart starts a fresh account, so the next wall gets a new budget.
  await chromeApi.storage.local.set({ ig_backend_restarts: 0 });
  return { ...result, restarted: true, restarts: count + 1, reason: reason || "" };
};

const backendDetachTabs = async () => {
  try {
    const tabs = await chromeApi.tabs.query({
      url: [
        "https://www.instagram.com/*",
        "https://instagram.com/*",
        "https://accountscenter.instagram.com/*",
      ],
    });
    await Promise.all((tabs || []).map((tab) =>
      chromeApi.tabs.sendMessage(tab.id, { action: "backendDetach" }).catch(() => {})
    ));
  } catch (e) {}
};

const backendNextAccount = async () => {
  const stored = await chromeApi.storage.local.get(["ig_backend_loop"]).catch(() => ({}));
  if (stored.ig_backend_loop === false) throw new Error("Backend loop is off");
  const bot = await backendBot();
  const profile = IG_BOTS[bot] || IG_BOTS[IG_BOT_DEFAULT];
  if (profile.custom) {
    await igClearAllMobileUA();
    await Promise.all([backendWipeTabs(), backendClearCookies(), backendClearSiteData(), backendDetachTabs()]);
    await backendClearState();
    await chromeApi.storage.local.set({ ig_backend_restarts: 0 });
    await sleep(1500);
    const result = await backendPreset({ restarts: 0 });
    return { ...result, looped: true, at: Date.now() };
  }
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
  await chromeApi.storage.local.set({ ig_backend_restarts: 0 });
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
  try { await chromeApi.storage.local.set({ ig_backend_assist: false }); } catch (e) {}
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
  chromeApi.runtime.sendMessage({ action: "fb.updated", state }).catch(() => {});
};

const fbSaveLast = async (state) => {
  const stored = await chromeApi.storage.local.get(["fb_last", "fb_account", "fb_task"]).catch(() => ({}));
  const prev = stored.fb_last || {};
  if (prev.completed && state.completed !== true && !state.forced) return prev;
  const taskAccount = stored.fb_account || (stored.fb_task && stored.fb_task.account) || null;
  const next = { ...prev, ...state, account: state.account || prev.account || taskAccount || undefined };
  await chromeApi.storage.local.set({ fb_last: next });
  fbBroadcast(next);
  return next;
};

const fbStoredAccount = async () => {
  const stored = await chromeApi.storage.local.get(["fb_account", "fb_task"]).catch(() => ({}));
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
  const stored = await chromeApi.storage.local.get([FB_CONTACT_KEY]).catch(() => ({}));
  return stored[FB_CONTACT_KEY] === "mail" ? "mail" : "number";
};

const fbNumberBot = async () => {
  const stored = await chromeApi.storage.local.get([FB_NUMBER_BOT_KEY]).catch(() => ({}));
  return String(stored[FB_NUMBER_BOT_KEY] || FB_NUMBER_BOT).replace(/^@/, "");
};

const fbNumberLabel = async () => {
  const stored = await chromeApi.storage.local.get(["fb_number_country"]).catch(() => ({}));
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
  const phoneLabel = Bridge.findButton(batch.messages, /\+?\d[\d\s()-]{6,}\d/);
  if (!phoneLabel) throw new Error("The number bot did not send a phone number");
  await Bridge.send(cfg, { msg: phoneLabel, type: "button", wait: 8 }).catch(() => {});
  // Labels look like "+447559500675 V3" or "+44 7559 500675 V3".
  const phoneMatch = phoneLabel.match(/(\+?\d[\d\s()-]{5,}\d)/);
  const phone = phoneMatch ? phoneMatch[1].replace(/[^\d+]/g, "") : phoneLabel.replace(/\D/g, "");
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
  await chromeApi.storage.local.set({
    ig_backend_bot: taskBot,
    ig_backend_number_bot: numberBot,
  });
  await Bridge.send(cfg, { msg: "/start", type: "text", wait: 15 }).catch(() => {});
  // Record where this number's conversation starts. Old OTP messages from a
  // previous number must never be reused as the current code.
  const baseline = await backendMessages(cfg, sessionId, 0).catch(() => null);
  await chromeApi.storage.local.set({ ig_sms_cursor: (baseline && baseline.next_cursor) || 0 });
  const number = await fbGetNumber(cfg, sessionId);
  await chromeApi.storage.local.set({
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
  const taskBot = await backendTaskBot();
  const phoneDigits = String(phone || "").replace(/\D/g, "");
  const parseCode = (text) => {
    const clean = String(text || "")
      .replace(/\+?\d[\d\s()-]{8,}\d/g, " ")
      .replace(/\b\d{10,15}\b/g, " ");
    for (const digits of [6, 5, 4]) {
      const code = backendCode(clean, digits);
      if (code && !phoneDigits.includes(String(code))) return code;
    }
    return "";
  };

  try {
    const target = await Bridge.setTarget(cfg, numberBot);
    if (!target.ok) {
      throw new Error("Could not target number panel bot @" + numberBot + (target.error ? ": " + target.error : ""));
    }
    const statusReply = await backendSendText(cfg, cfg.sessionId, "STATUS", 15000).catch(() => "");
    const direct = backendPanelSmsCode({ text: statusReply || "", buttons: [] }, phoneDigits) ||
      parseCode(statusReply);
    if (direct) return direct;

    const stored = await chromeApi.storage.local.get(["ig_sms_cursor"]).catch(() => ({}));
    let after = Number(stored.ig_sms_cursor) || 0;
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
      const data = await backendMessages(cfg, cfg.sessionId, after).catch(() => null);
      const batch = (data && data.messages) || [];
      if (data && data.next_cursor != null) after = Number(data.next_cursor) || after;
      for (const message of batch.slice().reverse()) {
        const code = backendPanelSmsCode(message, phoneDigits) || parseCode(message.text);
        if (code) {
          await chromeApi.storage.local.set({ ig_sms_cursor: after });
          return code;
        }
      }
      await sleep(1000);
    }
    await chromeApi.storage.local.set({ ig_sms_cursor: after });
    return "";
  } finally {
    await Bridge.setTarget(cfg, taskBot).catch(() => null);
  }
};
const FB_MAIL_KEY = "fb_mail_provider";

const fbMailbox = async () => {
  const stored = await chromeApi.storage.local.get([FB_MAIL_KEY]).catch(() => ({}));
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
  const tabs = await chromeApi.tabs.query({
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
    tab = await chromeApi.tabs.create({ url: FB_SIGNUP_URL, active: true });
  } else if (!/\/reg|\/r\.php|\/ig\/login_via\/app/i.test(String(tab.url || ""))) {
    try {
      tab = await chromeApi.tabs.update(tab.id, { url: FB_SIGNUP_URL, active: true });
    } catch (e) {
      tab = await chromeApi.tabs.create({ url: FB_SIGNUP_URL, active: true });
    }
  }
  if (!tab || !tab.id) throw new Error("Could not open a Facebook tab");
  return tab;
};

const sendFacebookCreate = async (tabId, account) => {
  let last = "";
  for (let i = 0; i < 80; i++) {
    try {
      const response = await chromeApi.tabs.sendMessage(tabId, { action: "fbCreate", account });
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
  const tab = await chromeApi.tabs.create({ url: FB_TWOFA_URL, active: true });
  let last = "";
  try {
    const deadline = Date.now() + 180000;
    while (Date.now() < deadline) {
      try {
        const response = await chromeApi.tabs.sendMessage(tab.id, { action: "fb2faSetup", account });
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
    chromeApi.tabs.remove(tab.id).catch(() => {});
  }
  throw new Error("Facebook 2FA setup failed: " + (last || "timeout"));
};

const fbClearSiteData = async () => {
  try {
    await chromeApi.browsingData.remove(
      { origins: ["https://www.facebook.com", "https://facebook.com", "https://m.facebook.com", "https://accountscenter.facebook.com"] },
      { cookies: true, fileSystems: true, indexedDB: true, localStorage: true, webSQL: true }
    );
  } catch (e) {
    pushLog("fb browsingData clear failed: " + (e.message || e));
  }
};

const fbClearState = async () => {
  try { await chromeApi.storage.local.remove(FB_KEYS); } catch (e) {}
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
  await chromeApi.storage.local.set({ fb_task_type: taskKind });
  cfg.sessionId = "";
  const sessionId = await Bridge.ensureSession(cfg);
  await Bridge.registerTemplates(cfg);
  await chromeApi.storage.local.set({ fb_session: sessionId, fb_cursor: 0 });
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
    await chromeApi.storage.local.set({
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
    await chromeApi.storage.local.set({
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
  const storedTask = await chromeApi.storage.local.get(["fb_task_type"]).catch(() => ({}));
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
    await chromeApi.storage.local.set({ fb_2fa_secret: secret });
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
        const cookie = await chromeApi.cookies.get({ url, name });
        if (cookie && cookie.value) seen.set(name, cookie.value);
      } catch (e) {}
    }
  }
  for (const details of urls.map((url) => ({ url }))) {
    let cookies = [];
    try { cookies = await chromeApi.cookies.getAll(details); } catch (e) { cookies = []; }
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
  if (!tabId || !chromeApi.scripting) return;
  try {
    await chromeApi.scripting.executeScript({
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
  if (!chromeApi.declarativeNetRequest || !tabId || igUaRules.has(tabId)) return;
  const ruleId = igUaRuleId++;
  igUaRules.set(tabId, ruleId);
  await igInjectMobileUA(tabId);
  try {
    await chromeApi.declarativeNetRequest.updateSessionRules({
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
  if (!ruleId || !chromeApi.declarativeNetRequest) return;
  igUaRules.delete(tabId);
  try { await chromeApi.declarativeNetRequest.updateSessionRules({ removeRuleIds: [ruleId] }); } catch (e) {}
  if (tabId && IG_DESKTOP_UA && chromeApi.scripting) {
    try {
      await chromeApi.scripting.executeScript({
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
  await chromeApi.storage.local.set({ [FB_FARM_KEY]: state }).catch(() => {});
  chromeApi.runtime.sendMessage({ action: "fb.farm.updated", state }).catch(() => {});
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
  if (!chromeApi.declarativeNetRequest || !tabId) return;
  const ruleId = fbFarmRuleId++;
  fbFarmRules.set(tabId, ruleId);
  try {
    await chromeApi.declarativeNetRequest.updateSessionRules({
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
  if (!ruleId || !chromeApi.declarativeNetRequest) return;
  fbFarmRules.delete(tabId);
  try {
    await chromeApi.declarativeNetRequest.updateSessionRules({ removeRuleIds: [ruleId] });
  } catch (e) {}
};

const fbFarmCloseWindows = async (windows) => {
  for (const window of windows || []) {
    await fbFarmClearMobileUA(window.tabId);
    try {
      if (window.windowId) await chromeApi.windows.remove(window.windowId);
      else if (window.tabId) await chromeApi.tabs.remove(window.tabId);
    } catch (e) {}
  }
};

const fbFarmOpenWindows = async () => {
  const windows = [];
  for (let index = 0; index < FB_FARM_WINDOWS; index += 1) {
    let tab = null;
    let windowId = null;
    try {
      const created = await chromeApi.windows.create({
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
      tab = await chromeApi.tabs.create({ url: "about:blank", active: index === 0 });
      windowId = null;
    }
    if (!tab || !tab.id) throw new Error("Could not open Facebook window " + (index + 1));
    await fbFarmSetMobileUA(tab.id);
    await chromeApi.tabs.update(tab.id, { url: FB_FARM_SIGNUP_URL });
    windows.push({ index, tabId: tab.id, windowId, stage: "opening", message: "Opening signup" });
  }
  return windows;
};

const fbFarmSendTab = async (tabId, payload, attempts = 80) => {
  let last = "";
  for (let attempt = 0; attempt < attempts; attempt += 1) {
    try {
      const response = await chromeApi.tabs.sendMessage(tabId, payload);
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

  const preferred = String((await chromeApi.storage.local.get(["fb_farm_country"]).catch(() => ({}))).fb_farm_country || "random");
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
    await chromeApi.storage.local.set({ fb_session: sessionId, fb_cursor: 0 });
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

chromeApi.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || !msg.action) return false;

  /* ---------------- logging ---------------- */

  if (msg.action === "log") {
    pushLog(msg.msg);
    chromeApi.runtime.sendMessage({ action: "log", msg: msg.msg }).catch(() => {});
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
        await chromeApi.storage.local.set({ ig_backend_restarts: 0 });
        const result = await backendPreset();
        await chromeApi.storage.local.set({ ig_backend_last: result });
        chromeApi.runtime.sendMessage({ action: "ig.backend.updated", state: result }).catch(() => {});
        sendResponse(result);
      } catch (e) {
        const result = { ok: false, error: e.message || String(e), at: Date.now() };
        await chromeApi.storage.local.set({ ig_backend_last: result });
        chromeApi.runtime.sendMessage({ action: "ig.backend.updated", state: result }).catch(() => {});
        sendResponse(result);
      }
    })();
    return true;
  }

  if (msg.action === "ig.backend.loop") {
    (async () => {
      try {
        const result = await backendNextAccount();
        await chromeApi.storage.local.set({ ig_backend_last: result });
        chromeApi.runtime.sendMessage({ action: "ig.backend.updated", state: result }).catch(() => {});
        sendResponse(result);
      } catch (e) {
        const result = { ok: false, error: e.message || String(e), at: Date.now() };
        await chromeApi.storage.local.set({ ig_backend_last: result });
        chromeApi.runtime.sendMessage({ action: "ig.backend.updated", state: result }).catch(() => {});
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
        const bot = await backendTaskBot();
        const target = await Bridge.setTarget(cfg, bot);
        if (!target.ok) throw new Error("Could not target email-code bot @" + bot);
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
        const stored = await chromeApi.storage.local.get(["ig_backend_custom"]).catch(() => ({}));
        if (stored.ig_backend_custom) {
          sendResponse(await customConfirmCookie(msg.cookie));
          return;
        }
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
        await chromeApi.storage.local.set({ ig_backend_probe: result });
        chromeApi.runtime.sendMessage({ action: "ig.backend.probe", probe: result }).catch(() => {});
        sendResponse(result);
      } catch (e) {
        const result = { ok: false, command, error: e.message || String(e), at: Date.now() };
        try { await chromeApi.storage.local.set({ ig_backend_probe: result }); } catch (err) {}
        chromeApi.runtime.sendMessage({ action: "ig.backend.probe", probe: result }).catch(() => {});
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
          contactMode: msg.contactMode || "",
          newContact: !!msg.newContact,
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
    chromeApi.cookies
      .getAll({ domain: ".instagram.com" })
      .then((cookies) => sendResponse({ ok: true, cookies }))
      .catch((e) => sendResponse({ ok: false, error: e.message }));
    return true;
  }

  if (msg.action === "ig.clearCookies") {
    (async () => {
      try {
        await backendClearCookies();
        await backendClearSiteData();
        sendResponse({ ok: true });
      } catch (e) {
        sendResponse({ ok: false, error: e.message });
      }
    })();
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
        const r = await chromeApi.storage.local.get([MK.inbox]);
        sendResponse({
          ok: true,
          provider,
          auto: !!(MAIL_PROVIDERS[provider] && MAIL_PROVIDERS[provider].auto),
          email: (box && box.email) || "",
          inboxEmail: (MAIL_PROVIDERS[provider] && MAIL_PROVIDERS[provider].inboxEmail) || "",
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
        await chromeApi.storage.local.set({ [MK.provider]: id });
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
        const stored = await chromeApi.storage.local.get([FB_MAIL_KEY]).catch(() => ({}));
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
        const stored = await chromeApi.storage.local.get(["fb_session", "fb_account"]).catch(() => ({}));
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
        const stored = await chromeApi.storage.local.get([FB_MAIL_KEY]).catch(() => ({}));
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
          await chromeApi.tabs.update(tab.id, { active: true });
          sendResponse({ ok: true });
          return;
        }
        const urls = { tempmail: "https://temp.tf/", mailtm: "https://mail.tm/", mailcx: "https://mail.cx/", duckmail: "https://mail.cx/", custom: "" };
        const url = urls[provider];
        if (!url) { sendResponse({ ok: false, error: "nothing to open" }); return; }
        await chromeApi.tabs.create({ url });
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
        chromeApi.runtime.sendMessage({ action: "ig.mail.updated", state }).catch(() => {});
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
      chromeApi.downloads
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
    chromeApi.windows.update(windowId, { ...size, state: "normal", focused: true })
      .then((win) => sendResponse({ ok: true, width: win.width, height: win.height }))
      .catch((e) => sendResponse({ ok: false, error: e.message }));
    return true;
  }

  /* ---------------- popup ---------------- */

  if (msg.action === "ig.openPopup") {
    try {
      if (chromeApi.action && chromeApi.action.openPopup) {
        chromeApi.action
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
      const r = await chromeApi.storage.local.get(["fb_last"]).catch(() => ({}));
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
              await chromeApi.storage.local.set({ fb_uid: msg.uid || "", fb_cookie: msg.cookie || "" });
        sendResponse(await fbFinish({ uid: msg.uid, cookie: msg.cookie, account: msg.account }));
      } catch (e) {
        const stored = await chromeApi.storage.local.get(["fb_account"]).catch(() => ({}));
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

chromeApi.tabs.onRemoved.addListener((tabId) => {
  chromeApi.storage.local.get([MK.tab]).then((r) => {
    if (r[MK.tab] === tabId) chromeApi.storage.local.remove([MK.tab]);
  }).catch(() => {});
});

chromeApi.action.onClicked.addListener((tab) => {
  if (!tab || !tab.id) return;
  chromeApi.tabs.sendMessage(tab.id, { action: "status" }).catch(() => {});
});

