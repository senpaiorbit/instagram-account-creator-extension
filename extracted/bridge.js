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
