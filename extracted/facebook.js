/**
 * Facebook signup worker for the EasyIncomeX0Bot task flow.
 *
 * The background worker supplies the name, password and a fresh inbox. This
 * script fills the signup form, fetches the email code, waits for the session
 * cookie, then hands the UID and cookie back to the background worker.
 */

(() => {
  const FB_SIGNUP = "https://www.facebook.com/reg/";
  const FB_TWOFA_URL = "https://www.facebook.com/security/2fac/setup/intro/";
  const CODE_WAIT_MS = 40000;
  const CODE_ROUNDS = 3;
  const FLOW_TIMEOUT_MS = 180000;
  const FB_START_WAIT_MS = 5000;
  const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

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

  const fillBirthday = async (birthday) => {
    const [year, month, day] = String(birthday || "1994-05-12").split("-");
    const textInput = $$("input").find((input) => visible(input) &&
      /birthday|date of birth|mm\/dd\/yyyy/i.test(
        [input.getAttribute("aria-label"), input.name, input.placeholder, input.autocomplete]
          .filter(Boolean).join(" ")
      ));
    if (textInput) {
      const hint = [
        textInput.getAttribute("aria-label"), textInput.name,
        textInput.placeholder, textInput.autocomplete,
      ].filter(Boolean).join(" ");
      const dayFirst = /dd\s*[\/.-]\s*mm/i.test(hint) || /day\s*[\/.-]\s*month/i.test(hint);
      await setInput(textInput, dayFirst ? `${day}/${month}/${year}` : `${month}/${day}/${year}`);
      return true;
    }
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
    if (dateInput && visible(dateInput)) {
      await setInput(dateInput, birthday);
      return true;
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

  const fillSignupForm = async (account) => {
    const firstName = await openSignupForm();
    if (!firstName) throw new Error("Facebook signup form did not appear");

    await setInput(firstName, account.firstName);
    await setInput(lastInput(), account.lastName);

    if (!emailInput()) await clickNext(2000);

    const birthdayInput = await waitFor(
      () => $$("input").find((input) => visible(input) &&
        /birthday|date of birth|mm\/dd\/yyyy/i.test(
          [input.getAttribute("aria-label"), input.name, input.placeholder, input.autocomplete]
            .filter(Boolean).join(" ")
        )),
      5000
    );
    if (birthdayInput) {
      await fillBirthday(account.birthday);
      if (!emailInput()) await clickNext(2000);
    } else if (comboboxByLabel(/select month|month/i)) {
      await fillBirthday(account.birthday);
    } else if ($("select[name='birthday_month']") || $("input[type='date']")) {
      await fillBirthday(account.birthday);
    }

    const genderRadio = await waitFor(
      () => $$("[role='radio']").find((element) => visible(element) &&
        /^(male|female)$/i.test(element.getAttribute("aria-label") || textOf(element))),
      5000
    );
    if (genderRadio) {
      await fillGender(account.gender);
      if (!emailInput()) await clickNext(2000);
    } else if (comboboxByLabel(/gender/i)) {
      await fillGender(account.gender);
    } else if ($("input[name='sex']") || buttonByText(/^(male|female|custom)$/i)) {
      await fillGender(account.gender);
    }

    const email = await waitFor(emailInput, 20000);
    if (!email) throw new Error("Facebook email field did not appear");
    await setInput(email, account.email);
    const emailConfirm = $("input[name='reg_email_confirmation__']");
    if (emailConfirm) await setInput(emailConfirm, account.email);
    const password = await waitFor(passwordInput, 10000);
    if (!password) throw new Error("Facebook password field did not appear");
    await setInput(password, account.password);

    const submit = await waitFor(() => submitButton(), 5000);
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

  const signupSurface = () =>
    /\/reg|\/r\.php|\/ig\/login_via\/app/i.test(location.pathname + location.search) ||
    !!signupFirstName() ||
    !!buttonByText(/^get started\b/i) ||
    !!buttonByText(/create new account/i);

  const run = async (account) => {
    if (!account || !account.email || !account.password) throw new Error("Facebook account details are incomplete");
    await dismissConsent();
    if (!signupSurface()) {
      progress("opening signup", "Opening the Facebook signup page");
      location.href = FB_SIGNUP;
      return;
    }

    progress("filling form", "Creating the Facebook account");
    // The 5s module: let the SPA finish its first render, then wait for either
    // the form or a Get Started/Create account button instead of assuming the
    // first DOM snapshot is stable.
    await sleep(FB_START_WAIT_MS);
    if (!signupFirstName()) {
      const ready = await waitForSignupForm(15000);
      if (!ready) throw new Error("Facebook signup form did not appear after the 5s wait");
    }
    const since = Date.now() - FB_START_WAIT_MS;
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
    if (!message) return false;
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
      </style>
      <div id="panel" hidden>
        <h3>Facebook task</h3>
        <div class="fb-row"><button class="primary" id="fb-run">Run cookies</button><button class="primary" id="fb-run-2fa">Run 2FA</button></div>
        <div class="fb-row"><button id="fb-cookies">Copy cookies</button><button id="fb-cancel" class="danger">❌ Cancel</button></div>
        <div class="fb-row"><button id="fb-force" class="danger">Force stop</button></div>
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
