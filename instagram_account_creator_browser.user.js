// ==UserScript==
// @name         Instagram Account Creator (Browser Script)
// @namespace    https://github.com/senpaiorbit/instagram-account-creator-extension
// @version      1.53.1
// @description  Runs the full Instagram Account Creator GUI from a userscript. Loads the extension source and popup from GitHub raw URLs.
// @match        https://www.instagram.com/*
// @match        https://instagram.com/*
// @match        https://accountscenter.instagram.com/*
// @match        https://www.facebook.com/*
// @match        https://facebook.com/*
// @match        https://m.facebook.com/*
// @match        https://*.facebook.com/*
// @match        https://accountscenter.facebook.com/*
// @run-at       document-idle
// @noframes
// @grant        GM_xmlhttpRequest
// @grant        GM_cookie
// @grant        GM_getValue
// @grant        GM_setValue
// @grant        GM_deleteValue
// @grant        GM_listValues
// @grant        unsafeWindow
// @connect      raw.githubusercontent.com
// @connect      telegram-userbot-bridge-dhcr.onrender.com
// @connect      instatempmail.com
// @connect      temp.tf
// @connect      api.mail.tm
// @connect      mail.cx
// @connect      uqu.me
// ==/UserScript==
/*
 * Browser-script edition.
 *
 * The extension source stays on GitHub. This file only provides the browser
 * shim for the Chrome APIs used by the extension, then loads the pinned source
 * files from raw.githubusercontent.com:
 *
 *   shared.js -> pagemode.js -> bridge.js -> templates.js -> background.js -> content.js
 *
 * Install with Tampermonkey/Violentmonkey, or paste it into the browser console
 * on an Instagram tab. The userscript manager is preferred because GM_cookie
 * can read HttpOnly cookies and GM_xmlhttpRequest can reach the Telegram bridge.
 */
(() => {
  "use strict";

  if (window.__igBrowserScriptLoaded) return;
  window.__igBrowserScriptLoaded = true;

  const VERSION = "1.53.1";
  const REPO = "senpaiorbit/instagram-account-creator-extension";
  const BASE = "https://raw.githubusercontent.com/" + REPO + "/v" + VERSION + "/extracted/";
  const FILES = ["shared.js", "pagemode.js", "bridge.js", "templates.js", "background.js", "content.js", "facebook.js", "fb_farm.js", "popup.html", "popup.js"];

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  /* ------------------------------------------------------------------ *
   *  raw source loader
   * ------------------------------------------------------------------ */

  const rawRequest = (url) =>
    new Promise((resolve, reject) => {
      if (typeof GM_xmlhttpRequest === "function") {
        GM_xmlhttpRequest({
          method: "GET",
          url,
          headers: { Accept: "text/plain, */*" },
          timeout: 30000,
          onload: (res) => {
            if (res.status >= 200 && res.status < 300) resolve(res.responseText);
            else reject(new Error("HTTP " + res.status + " for " + url));
          },
          onerror: () => reject(new Error("Network error for " + url)),
          ontimeout: () => reject(new Error("Timeout for " + url)),
        });
        return;
      }
      fetch(url, { cache: "no-store" })
        .then((res) => {
          if (!res.ok) throw new Error("HTTP " + res.status + " for " + url);
          return res.text();
        })
        .then(resolve, reject);
    });

  const cacheKey = (name) => "igb_raw_" + VERSION + "_" + name;
  const loadSource = async (name) => {
    const key = cacheKey(name);
    try {
      const cached = sessionStorage.getItem(key);
      if (cached) return cached;
    } catch (e) {}
    const code = await rawRequest(BASE + name);
    try { sessionStorage.setItem(key, code); } catch (e) {}
    return code;
  };

  const runSource = (code, params, values) =>
    new Function(...params, code)(...values);

  /* ------------------------------------------------------------------ *
   *  cross-origin fetch
   * ------------------------------------------------------------------ */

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
      return dispatch(contentListeners, message, { tab: currentTab(), id: "browser-script" }, callback);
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

  const dispatch = (listeners, message, sender, callback) => {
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
        let responded = false;
        const sendResponse = (value) => { responded = true; done(value); };
        let returned = undefined;
        try { returned = listener(message, sender, sendResponse); } catch (e) { continue; }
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
    const own = role === "background" ? backgroundListeners : contentListeners;
    const other = role === "background" ? contentListeners : backgroundListeners;
    return {
      lastError: null,
      onMessage: { addListener: (fn) => own.push(fn), removeListener: () => {} },
      onInstalled: { addListener: () => {} },
      onStartup: { addListener: () => {} },
      onConnect: { addListener: () => {} },
      connect: () => ({ onMessage: { addListener: () => {} }, postMessage: () => {}, disconnect: () => {} }),
      sendMessage: (message, callback) =>
        dispatch(other, message, { id: "browser-script", tab: currentTab() }, callback),
      getURL: (path) => path,
      getManifest: () => ({ version: VERSION }),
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

  /* ------------------------------------------------------------------ *
   *  full in-page GUI (popup.html + popup.js)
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
    const html = await loadSource("popup.html");
    const clean = html.replace(/<script\b[^>]*src=["']popup\.js["'][^>]*>\s*<\/script>/gi, "");
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => resolve(), 5000);
      fullMenuFrame.onload = () => { clearTimeout(timer); resolve(); };
      fullMenuFrame.onerror = () => { clearTimeout(timer); reject(new Error("popup iframe failed to load")); };
      fullMenuFrame.srcdoc = clean;
    });
    const popupCode = await loadSource("popup.js");
    fullMenuFrame.contentWindow.Function("chrome", popupCode)(makeChrome("popup"));
    if (/(^|\.)facebook\.com$/i.test(location.hostname)) {
      const facebookTab = fullMenuFrame.contentDocument.querySelector("nav.tabs button[data-tab='facebook']");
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
      await sleep(250);
    }
    return false;
  };

  /* ------------------------------------------------------------------ *
   *  boot the extension source
   * ------------------------------------------------------------------ */

  const boot = async () => {
    try {
      const shared = await loadSource("shared.js");
      const pagemode = await loadSource("pagemode.js");
      const bridge = await loadSource("bridge.js");
      const templates = await loadSource("templates.js");
      const background = await loadSource("background.js");

      runSource(shared, [], []);
      runSource(pagemode, [], []);
      runSource(bridge, ["chrome", "fetch"], [makeChrome("background"), gmFetch]);
      runSource(templates, [], []);
      runSource(background, ["chrome", "importScripts", "fetch"], [makeChrome("background"), () => {}, gmFetch]);

      const host = location.hostname;
      const isInstagram = /(^|\.)instagram\.com$/i.test(host);
      const isFacebook = /(^|\.)facebook\.com$/i.test(host);

      if (isInstagram) {
        const content = await loadSource("content.js");
        runSource(content, ["chrome", "fetch"], [makeChrome("content"), gmFetch]);
      }
      if (isFacebook) {
        const facebook = await loadSource("facebook.js");
        const farm = await loadSource("fb_farm.js");
        runSource(facebook, ["chrome", "fetch"], [makeChrome("content"), gmFetch]);
        runSource(farm, ["chrome", "fetch"], [makeChrome("content"), gmFetch]);
      }

      console.log("[IG browser script] loaded extension source " + VERSION);
      try {
        await openFullMenu();
      } catch (menuError) {
        console.warn("[IG browser script] full menu failed:", menuError);
        await openFloatingMenu();
      }
    } catch (error) {
      console.error("[IG browser script] failed to load extension source:", error);
      try {
        alert("Instagram Account Creator browser script failed to load:\n" + (error && error.message || error));
      } catch (e) {}
    }
  };

  boot();
})();
