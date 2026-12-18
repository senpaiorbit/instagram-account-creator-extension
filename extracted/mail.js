/**
 * instatempmail.com content script.
 *
 * The site renders a throwaway Instagram inbox and refreshes it by itself every
 * few seconds. This script only reads that inbox: it reports the assigned
 * address and every 6-/8-digit code it can see, so the Instagram content script
 * can auto-fill signup and 2FA codes.
 */

(() => {
  "use strict";

  if (window.__igMailLoaded) return;
  window.__igMailLoaded = true;

  const PROVIDER = "instatempmail";
  const POLL_MS = 4000;
  const ANIMALS = [
    "tiger", "lion", "panda", "koala", "otter", "wolf", "fox", "bear",
    "eagle", "hawk", "raven", "lynx", "leopard", "jaguar", "cheetah",
    "dolphin", "whale", "shark", "turtle", "rabbit", "deer", "moose",
    "bison", "camel", "zebra", "giraffe", "hippo", "rhino", "monkey",
    "parrot", "penguin", "owl", "swan", "crane", "heron", "falcon",
  ];
  const animalUser = () => {
    const animal = ANIMALS[Math.floor(Math.random() * ANIMALS.length)];
    return animal + String(100 + Math.floor(Math.random() * 900));
  };
  const setValue = (el, value) => {
    try {
      const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value").set;
      setter.call(el, value);
    } catch (e) { el.value = value; }
    el.dispatchEvent(new Event("input", { bubbles: true }));
    el.dispatchEvent(new Event("change", { bubbles: true }));
  };

  const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

  const isVisible = (el) => {
    if (!el || !el.isConnected) return false;
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    const cs = getComputedStyle(el);
    return cs.visibility !== "hidden" && cs.display !== "none" && cs.opacity !== "0";
  };

  /* ---------------- address ---------------- */

  const getEmail = () => {
    for (const s of document.querySelectorAll("script")) {
      const m = (s.textContent || "").match(/const\s+email\s*=\s*['"]([^'"]+)['"]/);
      if (m && m[1]) return m[1];
    }
    for (const el of document.querySelectorAll("input[readonly], input[disabled]")) {
      const v = (el.value || "").trim();
      if (/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(v)) return v;
    }
    const m = (document.body.innerText || "").match(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/i);
    return m ? m[0] : "";
  };

  /* ---------------- inbox ---------------- */

  const inboxRoot = () =>
    document.querySelector(".nova-inbox") ||
    document.querySelector("[class*='nova-inbox']") ||
    document.body;

  const rows = () => {
    const root = inboxRoot();
    let list = Array.from(root.querySelectorAll(".nova-row, [class*='nova-row']")).filter(isVisible);
    if (!list.length) {
      list = Array.from(root.querySelectorAll("[wire\\:key]")).filter(
        (el) => isVisible(el) && (el.innerText || "").trim().length > 0
      );
    }
    return list;
  };

  const codesFrom = (text) => {
    const s = String(text || "");
    const out = [];
    const near = s.matchAll(/(?:code|confirmation|verification|verify|otp|2fa)[^0-9]{0,40}(\d{6}|\d{8})/gi);
    for (const m of near) if (!out.includes(m[1])) out.push(m[1]);
    const all = s.match(/\b(?:\d{6}|\d{8})\b/g) || [];
    for (const c of all) if (!out.includes(c)) out.push(c);
    return out.slice(0, 6);
  };

  const clickOnce = (el) => {
    try {
      el.scrollIntoView({ block: "center" });
      el.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true, pointerId: 1, isPrimary: true }));
      el.dispatchEvent(new MouseEvent("mousedown", { bubbles: true }));
      el.dispatchEvent(new PointerEvent("pointerup", { bubbles: true, pointerId: 1, isPrimary: true }));
      el.dispatchEvent(new MouseEvent("mouseup", { bubbles: true }));
      el.click();
    } catch (e) { /* ignore */ }
  };

  let openedKey = "";
  let lastPush = 0;

  const scan = async ({ open = true } = {}) => {
    const email = getEmail();
    const list = rows();
    const messages = list.slice(0, 8).map((el) => ({
      subject: (el.innerText || "").split("\n")[0] || "",
      from: "",
      text: (el.innerText || "").slice(0, 600),
    }));

    let text = (inboxRoot().innerText || "") + "\n" + messages.map((m) => m.text).join("\n");
    let codes = codesFrom(text);

    if (open && !codes.length && list.length) {
      const key = list[0].getAttribute("wire:key") || (list[0].innerText || "").slice(0, 80);
      if (key && key !== openedKey) {
        openedKey = key;
        clickOnce(list[0]);
        await sleep(1800);
        text = document.body.innerText || "";
        codes = codesFrom(text);
      }
    }

    return {
      ok: true,
      provider: PROVIDER,
      email,
      codes,
      messages,
      count: list.length,
      url: location.href,
    };
  };

  const push = async (data) => {
    if (!data || !data.email) return;
    lastPush = Date.now();
    try {
      chrome.runtime.sendMessage({ action: "ig.mail.push", ...data }).catch(() => {});
    } catch (e) { /* extension reloaded */ }
  };

  /* ---------------- new address ---------------- */

  const newAddress = async () => {
    const before = getEmail();
    const userInput = document.querySelector('input[name="user"]');
    const createBtn = document.getElementById("create");

    // Prefer the site's custom-name form so the address is animal+NNN, not
    // the site's own "ig..." random address.
    if (userInput && createBtn) {
      setValue(userInput, animalUser());
      clickOnce(createBtn);
      for (let i = 0; i < 20; i++) {
        await sleep(700);
        const now = getEmail();
        if (now && now !== before) {
          await sleep(1000);
          return await scan({ open: false });
        }
      }
    }

    const btn =
      document.getElementById("random") ||
      Array.from(document.querySelectorAll("input[type='submit'], button, a")).find((el) =>
        /random/i.test((el.value || "") + " " + (el.innerText || ""))
      );
    if (!btn) return { ok: false, error: "random button not found" };

    clickOnce(btn);
    for (let i = 0; i < 30; i++) {
      await sleep(1000);
      const now = getEmail();
      if (now && now !== before) {
        await sleep(1200);
        return await scan({ open: false });
      }
    }
    return { ok: true, email: getEmail(), codes: [], messages: [], count: 0, note: "address unchanged" };
  };

  /* ---------------- messaging ---------------- */

  chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (!msg || !msg.action) return false;

    if (msg.action === "mailRead") {
      scan({ open: true }).then(sendResponse).catch((e) => sendResponse({ ok: false, error: e.message }));
      return true;
    }

    if (msg.action === "mailNew") {
      newAddress().then(sendResponse).catch((e) => sendResponse({ ok: false, error: e.message }));
      return true;
    }

    if (msg.action === "mailPing") {
      sendResponse({ ok: true, email: getEmail() });
      return true;
    }

    return false;
  });

  /* ---------------- loop ---------------- */

  const tick = async () => {
    try {
      const data = await scan({ open: false });
      // Only spend a click on opening a message when we still have no code.
      const opened = data.codes.length ? data : await scan({ open: true });
      await push(opened);
    } catch (e) { /* page mid-navigation */ }
    setTimeout(tick, POLL_MS);
  };

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => setTimeout(tick, 1500), { once: true });
  } else {
    setTimeout(tick, 1500);
  }
})();
