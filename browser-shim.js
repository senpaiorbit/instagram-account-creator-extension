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
