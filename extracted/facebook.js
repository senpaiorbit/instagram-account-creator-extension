/**
 * Facebook signup worker for the EasyIncomeX0Bot task flow.
 *
 * The background worker supplies the name, password and a fresh inbox. This
 * script fills the signup form, fetches the email code, waits for the session
 * cookie, then hands the UID and cookie back to the background worker.
 */

(() => {
  const FB_SIGNUP = "https://www.facebook.com/reg/";
  const CODE_WAIT_MS = 40000;
  const CODE_ROUNDS = 3;
  const FLOW_TIMEOUT_MS = 180000;

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  const log = (message) => {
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

  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

  const visible = (element) => {
    if (!element) return false;
    const rect = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    return rect.width > 0 && rect.height > 0 && style.visibility !== "hidden" && style.display !== "none";
  };

  const textOf = (element) => String((element && element.innerText) || (element && element.textContent) || "").replace(/\s+/g, " ").trim();

  const waitFor = async (probe, timeout = 20000, interval = 300) => {
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
      const value = probe();
      if (value) return value;
      await sleep(interval);
    }
    return null;
  };

  const setInput = async (element, value) => {
    if (!element) return false;
    element.focus();
    const proto = element instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, "value");
    if (setter && setter.set) setter.set.call(element, value);
    else element.value = value;
    element.dispatchEvent(new Event("input", { bubbles: true }));
    element.dispatchEvent(new Event("change", { bubbles: true }));
    element.blur();
    await sleep(120);
    return true;
  };

  const setSelect = async (element, value) => {
    if (!element) return false;
    element.value = value;
    element.dispatchEvent(new Event("input", { bubbles: true }));
    element.dispatchEvent(new Event("change", { bubbles: true }));
    await sleep(120);
    return true;
  };

  const clickElement = async (element) => {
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
    await sleep(250);
    return true;
  };

  const inputByLabel = (pattern) =>
    $$("input").find((input) => visible(input) && pattern.test(
      [input.name, input.id, input.getAttribute("aria-label"), input.placeholder, input.autocomplete]
        .filter(Boolean)
        .join(" ")
    )) || null;

  const buttonByText = (pattern) =>
    $$("button, [role='button'], input[type='submit'], input[type='button'], a")
      .filter(visible)
      .find((element) => pattern.test(textOf(element) || element.value || "")) || null;

  const submitButton = () => {
    const candidates = [
      $("button[name='websubmit']"),
      $("button[type='submit']"),
      $("input[type='submit']"),
    ];
    return candidates.find(visible) || buttonByText(/^(sign up|create account|submit|continue|next)$/i);
  };

  const findCodeInput = () => {
    const named = [
      $("input[name='email_confirmation_code']"),
      $("input[name='confirmation_code']"),
      $("input[autocomplete='one-time-code']"),
    ].find(visible);
    if (named) return named;
    return $$("input").find((input) => visible(input) && (
      /code|confirmation/i.test([input.name, input.id, input.getAttribute("aria-label"), input.placeholder].filter(Boolean).join(" ")) ||
      String(input.inputMode || "").toLowerCase() === "numeric" ||
      input.maxLength === 6
    )) || null;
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

  const fillBirthday = async (birthday) => {
    const [year, month, day] = String(birthday || "1994-05-12").split("-");
    const monthSelect = $("select[name='birthday_month']");
    const daySelect = $("select[name='birthday_day']");
    const yearSelect = $("select[name='birthday_year']");
    if (monthSelect && daySelect && yearSelect) {
      await setSelect(monthSelect, String(Number(month)));
      await setSelect(daySelect, String(Number(day)));
      await setSelect(yearSelect, String(Number(year)));
      return true;
    }
    const dateInput = $("input[type='date']");
    if (dateInput) {
      await setInput(dateInput, birthday);
      return true;
    }
    return false;
  };

  const fillGender = async (gender) => {
    const radio = $(`input[name='sex'][value='${gender}']`);
    if (radio) {
      await clickElement(radio);
      return true;
    }
    const label = buttonByText(/^(male|female|custom)$/i);
    if (label) {
      await clickElement(label);
      return true;
    }
    return false;
  };

  const fillSignupForm = async (account) => {
    const first = await waitFor(
      () => $("input[name='firstname']") || inputByLabel(/first name/i),
      20000
    );
    if (!first) {
      const create = buttonByText(/create new account/i);
      if (create) {
        await clickElement(create);
        await sleep(1500);
      }
    }
    const firstName = await waitFor(
      () => $("input[name='firstname']") || inputByLabel(/first name/i),
      20000
    );
    if (!firstName) throw new Error("Facebook signup form did not appear");

    await setInput(firstName, account.firstName);
    await setInput($("input[name='lastname']") || inputByLabel(/last name/i), account.lastName);
    const email = $("input[name='reg_email__']") || inputByLabel(/email/i);
    await setInput(email, account.email);
    const emailConfirm = $("input[name='reg_email_confirmation__']");
    if (emailConfirm) await setInput(emailConfirm, account.email);
    await setInput($("input[name='reg_passwd__']") || inputByLabel(/new password|password/i), account.password);
    await fillBirthday(account.birthday);
    await fillGender(account.gender);

    const submit = submitButton();
    if (!submit) throw new Error("Facebook signup submit button was not found");
    await clickElement(submit);
    log("signup form submitted for " + account.email);
  };

  const usedCodes = new Set();

  const readCode = async (since) => {
    const state = await bg("ig.mail.inbox.read");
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

  const waitForEmailCode = async (since) => {
    await bg("ig.mail.warm");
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

  const submitCode = async (code) => {
    const input = findCodeInput();
    if (!input) throw new Error("Facebook code input was not found");
    await setInput(input, code);
    const button = submitButton();
    if (button) await clickElement(button);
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
    await setInput(email, account.email);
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
      const cookies = await readCookies();
      if (cookies.uid) return cookies;

      const codeInput = findCodeInput();
      if (codeInput && codeTries < CODE_ROUNDS) {
        codeTries += 1;
        const code = await waitForEmailCode(since);
        if (!code) throw new Error("Facebook email code did not arrive");
        await submitCode(code);
        await sleep(2500);
        continue;
      }

      if (loginTries < 1 && await ensureLoggedIn(account)) {
        loginTries += 1;
        await sleep(3000);
        continue;
      }

      const error = errorText();
      if (error) throw new Error("Facebook rejected the signup: " + error);

      const next = submitButton();
      if (next && !codeInput && /continue|next|confirm|ok/i.test(textOf(next))) {
        await clickElement(next);
      }
      await sleep(1500);
    }
    throw new Error("Facebook account was not created before the timeout");
  };

  const finish = async (account, cookies) => {
    if (!cookies.uid || !cookies.cookie) throw new Error("Facebook session cookie was not found");
    await chrome.storage.local.set({
      fb_task: { active: false, account, uid: cookies.uid, at: Date.now() },
    });
    progress("submitting", "Sending the UID and cookie to the bot");
    await bg("fb.created", { uid: cookies.uid, cookie: cookies.cookie, account });
  };

  const run = async (account) => {
    if (!account || !account.email || !account.password) throw new Error("Facebook account details are incomplete");
    await dismissConsent();
    if (!/\/reg|\/r\.php/i.test(location.pathname + location.search)) {
      progress("opening signup", "Opening the Facebook signup page");
      location.href = FB_SIGNUP;
      return;
    }

    progress("filling form", "Creating the Facebook account");
    const since = Date.now() - 5000;
    await fillSignupForm(account);
    const cookies = await waitForAccount(account, since);
    await finish(account, cookies);
  };

  let running = false;

  const start = async (account) => {
    if (running) return;
    running = true;
    try {
      await chrome.storage.local.set({ fb_task: { active: true, account, at: Date.now() } });
      await run(account);
    } catch (error) {
      const message = error && error.message ? error.message : String(error);
      log("flow stopped: " + message);
      progress("error", message);
      await chrome.storage.local.set({ fb_task: { active: false, account, error: message, at: Date.now() } });
    } finally {
      running = false;
    }
  };

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (!message || message.action !== "fbCreate") return false;
    start(message.account);
    sendResponse({ ok: true, started: true });
    return true;
  });

  (async () => {
    const stored = await chrome.storage.local.get(["fb_task"]).catch(() => ({}));
    const task = stored.fb_task;
    if (!task || !task.active || !task.account) return;
    if (!/facebook\.com$/i.test(location.hostname)) return;
    const cookies = await readCookies();
    if (cookies.uid && cookies.cookie) {
      await finish(task.account, cookies).catch(() => {});
      return;
    }
    // A code submit can redirect away from /reg; wait for the session instead of
    // starting a second signup on the landing page.
    if (!/\/reg|\/r\.php/i.test(location.pathname + location.search)) {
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
