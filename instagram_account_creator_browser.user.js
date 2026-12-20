// ==UserScript==
// @name         Instagram Account Creator (Browser Script)
// @namespace    https://github.com/senpaiorbit/instagram-account-creator-extension
// @version      1.53.2
// @description  Full Instagram Account Creator GUI for Instagram and Facebook. Loads the extension source from pinned GitHub raw URLs with @require.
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
// @require      https://raw.githubusercontent.com/senpaiorbit/instagram-account-creator-extension/v1.53.2/browser-shim.js
// @require      https://raw.githubusercontent.com/senpaiorbit/instagram-account-creator-extension/v1.53.2/extracted/shared.js
// @require      https://raw.githubusercontent.com/senpaiorbit/instagram-account-creator-extension/v1.53.2/extracted/pagemode.js
// @require      https://raw.githubusercontent.com/senpaiorbit/instagram-account-creator-extension/v1.53.2/extracted/bridge.js
// @require      https://raw.githubusercontent.com/senpaiorbit/instagram-account-creator-extension/v1.53.2/extracted/templates.js
// @require      https://raw.githubusercontent.com/senpaiorbit/instagram-account-creator-extension/v1.53.2/extracted/background.js
// @require      https://raw.githubusercontent.com/senpaiorbit/instagram-account-creator-extension/v1.53.2/extracted/content.js
// @require      https://raw.githubusercontent.com/senpaiorbit/instagram-account-creator-extension/v1.53.2/extracted/facebook.js
// @require      https://raw.githubusercontent.com/senpaiorbit/instagram-account-creator-extension/v1.53.2/extracted/fb_farm.js
// @require      https://raw.githubusercontent.com/senpaiorbit/instagram-account-creator-extension/v1.53.2/browser-popup.js
// ==/UserScript==
/*
 * Browser-script edition.
 *
 * The extension code is not eval'd and is not packed into this file. Tampermonkey
 * loads the pinned GitHub raw files with @require, which avoids Instagram's CSP
 * restrictions. This file only mounts the full in-page GUI and the floating menu.
 */
(() => {
  "use strict";

  if (window.__igBrowserScriptLoaded) return;
  window.__igBrowserScriptLoaded = true;

  const VERSION = "1.53.2";
  const REPO = "senpaiorbit/instagram-account-creator-extension";
  const BASE = "https://raw.githubusercontent.com/" + REPO + "/v" + VERSION + "/";

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  const rawRequest = (url) =>
    new Promise((resolve, reject) => {
      if (typeof GM_xmlhttpRequest === "function") {
        GM_xmlhttpRequest({
          method: "GET",
          url,
          headers: { Accept: "text/html, text/plain, */*" },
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

  /* ------------------------------------------------------------------ *
   *  full in-page GUI (popup.html + browser-popup.js)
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
    const html = await rawRequest(BASE + "extracted/popup.html");
    const styleMatch = html.match(/<style[^>]*>([\s\S]*?)<\/style>/i);
    const clean = html
      .replace(/<script\b[^>]*src=["']popup\.js["'][^>]*>\s*<\/script>/gi, "")
      .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, "");
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => resolve(), 5000);
      fullMenuFrame.onload = () => { clearTimeout(timer); resolve(); };
      fullMenuFrame.onerror = () => { clearTimeout(timer); reject(new Error("popup iframe failed to load")); };
      fullMenuFrame.srcdoc = clean;
    });

    const win = fullMenuFrame.contentWindow;
    if (styleMatch) {
      try {
        const sheet = new win.CSSStyleSheet();
        sheet.replaceSync(styleMatch[1]);
        win.document.adoptedStyleSheets = [sheet];
      } catch (e) {
        try {
          const style = win.document.createElement("style");
          style.textContent = styleMatch[1];
          win.document.head.appendChild(style);
        } catch (err) {}
      }
    }

    if (typeof globalThis.__igbPopupInit !== "function") {
      throw new Error("browser-popup.js was not loaded");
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
      await sleep(250);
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
