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
  backendUA: "ig_user_agent",
  backendContact: "ig_backend_contact",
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
let mailState = { provider: "mailcx", auto: true, email: "", inboxEmail: "", inbox: null };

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
  if (sel) sel.value = mailState.provider;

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
  const forwarded = mailState.provider === "duckmail"
    ? " Forwarded inbox: " + (mailState.inboxEmail || "tanbirst1st1@uqu.me") + "."
    : "";
  $("mailStatus").textContent = info.auto
    ? (latest
        ? "Latest code " + latest.code + " · " + new Date(latest.at).toLocaleTimeString() + forwarded
        : "Waiting for the first verification mail…" + forwarded)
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
      mailState = { provider: r.provider, auto: r.auto, email: r.email || "", inboxEmail: r.inboxEmail || "", inbox: r.inbox || null };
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
    K.backendUrl, K.backendKey, K.backendTwofa, K.backendBot, K.backendTask,
    K.backendUA, K.backendContact, K.backendLast, "ig_backend_probe", "ig_backend_loop",
  ]);
  const storedTwofa = String(r[K.backendTwofa] || "").trim();
  $("backendUrl").value = r[K.backendUrl] || BACKEND_DEFAULT_URL;
  $("backendKey").value = r[K.backendKey] || "";
  $("backendTwofa").value = !storedTwofa || storedTwofa === BACKEND_LEGACY_TWOFA
    ? BACKEND_DEFAULT_TWOFA
    : storedTwofa;
  const bot = r[K.backendBot];
  $("backendBot").value = ["Taskl1_bot", "taskazk_bot", "PayGoeasy_bot", "EasyIncomeX0Bot", "custom_bot"].includes(bot) ? bot : "Taskl1_bot";
  $("backendContact").value = r[K.backendContact] === "phone" ? "phone" : "email";
  $("backendUA").value = r[K.backendUA] === "desktop" ? "desktop" : "iphone";
  $("backendTask").value = ["cookies", "twofa+cookies", "twofa"].includes(r[K.backendTask])
    ? r[K.backendTask] : "cookies";
  renderBotTask();
  $("backendLoop").checked = r.ig_backend_loop !== false;
  renderBackend(r[K.backendLast] || null);
  renderProbe(r.ig_backend_probe || null);
};

const BOT_LOCKED_TASKS = {
  PayGoeasy_bot: "twofa",
  EasyIncomeX0Bot: "twofa",
  custom_bot: "cookies",
};

const renderBotTask = () => {
  const locked = BOT_LOCKED_TASKS[$("backendBot").value];
  if (locked) $("backendTask").value = locked;
  $("backendTask").disabled = !!locked;
};

const saveBackend = async () => {
  await chrome.storage.local.set({
    [K.backendUrl]: $("backendUrl").value.trim().replace(/\/+$/, ""),
    [K.backendKey]: $("backendKey").value.trim(),
    [K.backendTwofa]: $("backendTwofa").value.trim(),
    [K.backendBot]: $("backendBot").value,
    [K.backendTask]: $("backendTask").value,
    [K.backendUA]: $("backendUA").value === "desktop" ? "desktop" : "iphone",
    [K.backendContact]: $("backendContact").value === "phone" ? "phone" : "email",
  });
};

$("backendRun").addEventListener("click", async () => {
  await saveBackend();
  const btn = $("backendRun");
  btn.disabled = true;
  btn.textContent = "Running task…";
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
  btn.textContent = "Run task";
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

for (const id of ["backendUrl", "backendKey", "backendTwofa", "backendBot", "backendContact", "backendTask", "backendUA"]) {
  $(id).addEventListener("change", async () => {
    if (id === "backendBot") renderBotTask();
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
  $("suDesktop").checked = r[SU.desktop] === true;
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
