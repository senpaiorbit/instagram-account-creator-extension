/**
 * Facebook signup worker for the EARNOTPPANELBOT number task flow.
 *
 * The background worker supplies the name, password and a fresh inbox. This
 * script fills the signup form, fetches the email code, waits for the session
 * cookie, then hands the UID and cookie back to the background worker.
 */

(() => {
  if (!/(^|\.)facebook\.com$/i.test(location.hostname)) return;
  const chrome = globalThis.__igbChromeContent || globalThis.chrome;
  const FB_SIGNUP = "https://www.facebook.com/reg/";
  const FB_TWOFA_URL = "https://www.facebook.com/security/2fac/setup/intro/";
  const CODE_WAIT_MS = 40000;
  const OTP_WAIT_MS = 120000;
  const CODE_ROUNDS = 3;
  const FLOW_TIMEOUT_MS = 180000;
  const FB_START_WAIT_MS = 1500;
  const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

  const Shared = window.IGShared;
  const { sleep, $, $$, visible, textOf, waitFor, setInput, setSelect, clickElement, buttonByText } = Shared;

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

  const fbLogStore = Shared.createLogStore(300);
  let fbLogNode = null;

  const renderFbLog = () => {
    if (fbLogNode) fbLogNode.textContent = fbLogStore.text();
  };

  const log = (message) => {
    fbLogStore.push(new Date().toLocaleTimeString() + "  " + message);
    renderFbLog();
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

  const inputByLabel = (pattern) =>
    $$("input").find((input) => visible(input) && pattern.test(
      [input.name, input.id, input.getAttribute("aria-label"), input.placeholder, input.autocomplete]
        .filter(Boolean)
        .join(" ")
    )) || null;


  const submitButton = () => {
    const candidates = [
      $("button[name='websubmit']"),
      $("button[type='submit']"),
      $("input[type='submit']"),
    ];
    return candidates.find(visible) || buttonByText(/^(sign up|create account|submit|continue|next)$/i);
  };

  const confirmationPage = () =>
    /confirmemail|confirm_email|confirmation/i.test(location.pathname + location.search) ||
    /enter the confirmation code|confirmation code/i.test(pageText());

  const inputHint = (input) => [
    input.name, input.id, input.getAttribute("aria-label"),
    input.placeholder, input.autocomplete,
  ].filter(Boolean).join(" ");

  const birthdayLikeInput = (input) => Boolean(input) && (
    String(input.type || "").toLowerCase() === "date" ||
    /birthday|date of birth|birth date|\bdob\b|(?:^|\s)date(?:\s|$)|mm\/dd\/yyyy|dd\/mm\/yyyy/i.test(inputHint(input))
  );

  const findCodeInput = () => {
    const named = [
      $("input[name='email_confirmation_code']"),
      $("input[name='confirmation_code']"),
      $("input[autocomplete='one-time-code']"),
    ].find(visible);
    if (named) return named;
    const described = $$("input").find((input) => visible(input) && !birthdayLikeInput(input) && (
      /code|confirmation/i.test(inputHint(input)) ||
      (confirmationPage() && (
        String(input.inputMode || "").toLowerCase() === "numeric" ||
        input.maxLength === 6
      ))
    ));
    if (described) return described;
    if (confirmationPage()) {
      return $$("input").find((input) => visible(input) && !birthdayLikeInput(input) &&
        !/hidden|password|checkbox|radio|submit/i.test(input.type || "")) || null;
    }
    return null;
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

  const birthdayInput = () => {
    const direct = $$("input").find((input) => visible(input) &&
      /birthday|date of birth|birth date|\bdob\b|(?:^|\s)date(?:\s|$)|mm\/dd\/yyyy|dd\/mm\/yyyy/i.test(
        [input.getAttribute("aria-label"), input.name, input.placeholder, input.autocomplete]
          .filter(Boolean).join(" ")
      ));
    if (direct) return direct;
    if (!/what.s your (?:date of birth|birthday)|choose your date of birth/i.test(pageText())) return null;
    return $$("input").find((input) => visible(input) &&
      !/hidden|password|email|checkbox|radio|submit|search/i.test(input.type || "") &&
      !/email/i.test(input.name || "")
    ) || null;
  };

  const dateInput = () => $$("input[type='date']").find(visible) || null;

  const birthdaySelect = (label) => $$("select").find((select) => visible(select) &&
    new RegExp(label, "i").test(
      [select.name, select.id, select.getAttribute("aria-label")].filter(Boolean).join(" ")
    )) || null;

  const birthdayParts = (birthday) => {
    const raw = String(birthday || "1993-05-15").trim();
    const iso = raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    if (iso) return { year: iso[1], month: iso[2].padStart(2, "0"), day: iso[3].padStart(2, "0") };
    const dmy = raw.match(/^(\d{1,2})[\/. -](\d{1,2})[\/. -](\d{4})$/);
    if (dmy) return { year: dmy[3], month: dmy[2].padStart(2, "0"), day: dmy[1].padStart(2, "0") };
    return { year: "1993", month: "05", day: "15" };
  };

  const selectByOption = async (select, wanted) => {
    if (!select || !select.options) return false;
    const match = [...select.options].find((option) => {
      const text = String(option.textContent || "").trim().toLowerCase();
      const value = String(option.value || "").trim().toLowerCase();
      return wanted.some((item) => text === item.toLowerCase() || value === item.toLowerCase());
    });
    if (!match) return false;
    await setSelect(select, match.value);
    return Boolean(select.value);
  };

  const fillBirthday = async (birthday) => {
    const { year, month, day } = birthdayParts(birthday);
    const iso = `${year}-${month}-${day}`;
    const date = dateInput();
    if (date) {
      await setInput(date, iso);
      return Boolean(date.value);
    }
    const textInput = birthdayInput();
    if (textInput) {
      if (String(textInput.type || "").toLowerCase() === "date") {
        await setInput(textInput, iso);
        return Boolean(textInput.value);
      }
      const hint = [
        textInput.getAttribute("aria-label"), textInput.name,
        textInput.placeholder, textInput.autocomplete,
      ].filter(Boolean).join(" ");
      const dayFirst = Number(day) > 12 ||
        /dd\s*[\/.-]\s*mm/i.test(hint) || /day\s*[\/.-]\s*month/i.test(hint);
      await setInput(textInput, dayFirst ? `${day}/${month}/${year}` : `${month}/${day}/${year}`);
      return Boolean(textInput.value);
    }

    const allSelects = $$("select").filter(visible);
    const monthSelect = $("select[name='birthday_month']") || birthdaySelect("month") ||
      allSelects.find((select) => [...select.options].some((option) =>
        /^(january|february|march|april|may|june|july|august|september|october|november|december)$/i.test(String(option.textContent || "").trim())
      ));
    const daySelect = $("select[name='birthday_day']") || birthdaySelect("day") ||
      allSelects.find((select) => [...select.options].some((option) => /^(1|15|31)$/.test(String(option.value || option.textContent || "").trim())));
    const yearSelect = $("select[name='birthday_year']") || birthdaySelect("year") ||
      allSelects.find((select) => [...select.options].some((option) => /^19\d\d$/.test(String(option.value || option.textContent || "").trim())));
    if (monthSelect && daySelect && yearSelect) {
      const monthName = MONTH_NAMES[Number(month) - 1] || "May";
      await selectByOption(monthSelect, [monthName, month, String(Number(month))]);
      await selectByOption(daySelect, [String(Number(day)), day]);
      await selectByOption(yearSelect, [year]);
      return Boolean(monthSelect.value && daySelect.value && yearSelect.value);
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

  const visibleInputs = () => $$("input").filter(visible);

  const switchToEmailSignup = async (account) => {
    if (account && account.phone) return false;
    if (!/what.s your mobile number|sign up with email address/i.test(pageText())) return false;
    const button = buttonByText(/^sign up with email address$/i);
    if (!button) return false;
    log("switching from mobile number to email signup");
    await clickElement(button);
    await sleep(700);
    return true;
  };

  const fillBirthdayIfVisible = async (account) => {
    if (birthdayInput()) return await fillBirthday(account.birthday);
    if (dateInput() || birthdaySelect("month") || birthdaySelect("day") || birthdaySelect("year")) {
      return await fillBirthday(account.birthday);
    }
    if (comboboxByLabel(/select month|month/i)) return await fillBirthday(account.birthday);
    return false;
  };

  const fillGenderIfVisible = async (account) => {
    const radio = $$("[role='radio']").find((element) => visible(element) &&
      /^(male|female)$/i.test(element.getAttribute("aria-label") || textOf(element)));
    if (radio) return await fillGender(account.gender);
    if (comboboxByLabel(/gender/i)) return await fillGender(account.gender);
    if ($("input[name='sex']") || buttonByText(/^(male|female|custom)$/i)) return await fillGender(account.gender);
    return false;
  };

  const digitsOnly = (value) => String(value || "").replace(/\D/g, "");

  const samePhone = (element, value) =>
    Boolean(element) && digitsOnly(element.value) === digitsOnly(value);

  const countryAliases = (account) => {
    const raw = String(account.country || "").replace(/\s+V\d+$/i, "").trim();
    const phone = String(account.phone || "");
    const byPhone = [
      [/^\+44/, "United Kingdom"], [/^\+39/, "Italy"], [/^\+49/, "Germany"],
      [/^\+880/, "Bangladesh"], [/^\+224/, "Guinea"],
    ].find(([re]) => re.test(phone));
    const name = byPhone ? byPhone[1] : raw;
    const map = {
      "united": ["United Kingdom", "UK", "GB", "+44", "44"],
      "united kingdom": ["United Kingdom", "UK", "GB", "+44", "44"],
      "italy": ["Italy", "IT", "+39", "39"],
      "germany": ["Germany", "DE", "+49", "49"],
      "bangladesh": ["Bangladesh", "BD", "+880", "880"],
      "guinea": ["Guinea", "GN", "+224", "224"],
    };
    return map[name.toLowerCase()] || [name, raw].filter(Boolean);
  };

  const selectCountry = async (account) => {
    if (!account.phone) return false;
    const aliases = countryAliases(account).map((item) => String(item).toLowerCase());
    const selects = $$("select").filter(visible).filter((select) => {
      const hint = [select.name, select.id, select.getAttribute("aria-label"), select.autocomplete]
        .filter(Boolean).join(" ");
      return /country|phone|dial/i.test(hint);
    });
    for (const select of selects) {
      const match = [...select.options].find((option) => {
        const text = String(option.textContent || "").toLowerCase();
        const value = String(option.value || "").toLowerCase();
        return aliases.some((alias) => text === alias || value === alias ||
          text.includes(alias) || value.includes(alias));
      });
      if (match) {
        await setSelect(select, match.value);
        log("Facebook phone country: " + String(match.textContent || "").trim());
        return true;
      }
    }
    const combo = comboboxByLabel(/country|phone country|country code/i);
    if (combo) {
      await clickElement(combo);
      await sleep(350);
      const option = $$("[role='option']").filter(visible).find((item) => {
        const text = textOf(item).toLowerCase();
        return aliases.some((alias) => text === alias || text.includes(alias));
      });
      if (option) {
        await clickElement(option);
        log("Facebook phone country: " + textOf(option));
        return true;
      }
    }
    return false;
  };

  const fillCurrentStep = async (account) => {
    let filled = false;
    const first = firstInput();
    if (first && first.value !== account.firstName) {
      await setInput(first, account.firstName);
      filled = true;
    }
    const last = lastInput();
    if (last && last.value !== account.lastName) {
      await setInput(last, account.lastName);
      filled = true;
    }
    const contact = String(account.phone || account.email || "");
    const email = emailInput();
    const emailSame = account.phone ? samePhone(email, contact) : Boolean(email) && email.value === contact;
    if (email && !emailSame) {
      await setInput(email, contact);
      filled = true;
    }
    const mobile = account.phone ? mobileNumberInput() : null;
    if (mobile && !samePhone(mobile, contact)) {
      await setInput(mobile, contact);
      filled = true;
    }
    if (account.phone && await selectCountry(account)) filled = true;
    if (!account.phone) {
      const emailConfirm = visibleNamed("input[name='reg_email_confirmation__']");
      if (emailConfirm && emailConfirm.value !== contact) {
        await setInput(emailConfirm, contact);
        filled = true;
      }
    }
    const password = passwordInput();
    if (password && password.value !== account.password) {
      await setInput(password, account.password);
      filled = true;
    }
    const passwordConfirm = visibleNamed("input[name='reg_passwd__2']");
    if (passwordConfirm && passwordConfirm.value !== account.password) {
      await setInput(passwordConfirm, account.password);
      filled = true;
    }
    if (await fillBirthdayIfVisible(account)) filled = true;
    if (await fillGenderIfVisible(account)) filled = true;
    return filled;
  };

  const hasEmptyKnownField = (account) => {
    const checks = [
      [firstInput(), account.firstName],
      [lastInput(), account.lastName],
      [emailInput(), String(account.phone || account.email || "")],
      [account.phone ? mobileNumberInput() : null, String(account.phone || "")],
      [passwordInput(), account.password],
    ];
    return checks.some(([element, value]) => {
      if (!element || !visible(element)) return false;
      if (account.phone && (element === mobileNumberInput() || element === emailInput())) {
        return !samePhone(element, value);
      }
      return String(element.value || "") !== String(value);
    });
  };

  const PAGE_CHECK_MS = 5000;

  const mobileNumberInput = () =>
    inputByLabel(/mobile number|phone number/i) || visibleNamed("input[type='tel']");

  const hasBirthday = () =>
    Boolean(birthdayInput() || dateInput() || birthdaySelect("month") ||
      birthdaySelect("day") || birthdaySelect("year") || comboboxByLabel(/select month|month/i));

  const hasGender = () =>
    Boolean($$("[role='radio']").find((element) => visible(element) &&
      /^(male|female)$/i.test(element.getAttribute("aria-label") || textOf(element))) ||
      comboboxByLabel(/gender/i) || $("input[name='sex']") ||
      buttonByText(/^(male|female|custom)$/i));

  const startButton = () =>
    buttonByText(/^get started\b/i) || buttonByText(/create new account/i);

  const agreeButton = () =>
    buttonByText(/^(i agree|agree|accept|allow all|ok|got it)$/i) ||
    buttonByText(/i agree/i);

  const dismissButton = () =>
    buttonByText(/^(not now|not right now|later|skip|no thanks|close|dismiss)$/i) ||
    buttonByText(/not now/i);

  const safeButton = () =>
    buttonByText(/^(continue|next|ok|got it|done|allow|accept|agree|i agree|not now|not right now|skip|later|close|dismiss)$/i);

  const handlePagePrompts = async () => {
    const agree = agreeButton();
    if (agree) {
      log("Facebook terms page — clicking " + textOf(agree));
      await clickElement(agree);
      await sleep(600);
      return true;
    }
    const dismiss = dismissButton();
    if (dismiss) {
      log("Facebook save-login page — clicking " + textOf(dismiss));
      await clickElement(dismiss);
      await sleep(500);
      return true;
    }
    return false;
  };

  const pageFacts = () => ({
    code: Boolean(findCodeInput()),
    error: errorText(),
    mobile: Boolean(mobileNumberInput()) && !emailInput(),
    first: Boolean(firstInput()),
    last: Boolean(lastInput()),
    birthday: hasBirthday(),
    gender: hasGender(),
    email: Boolean(emailInput()),
    password: Boolean(passwordInput()),
    next: Boolean(nextButton()),
    start: Boolean(startButton()),
    agree: Boolean(agreeButton()),
    dismiss: Boolean(dismissButton()),
  });

  const pageHasFields = (state) =>
    Boolean(state.first || state.last || state.birthday || state.gender ||
      state.email || state.password);

  const pageLabel = (state) => {
    const parts = [];
    if (state.code) parts.push("code");
    if (state.error) parts.push("error");
    if (state.mobile) parts.push("mobile number");
    if (state.first || state.last) parts.push("name");
    if (state.birthday) parts.push("birthday");
    if (state.gender) parts.push("gender");
    if (state.email) parts.push("email");
    if (state.password) parts.push("password");
    if (state.next) parts.push("next");
    if (state.start) parts.push("start");
    if (state.agree) parts.push("terms");
    if (state.dismiss) parts.push("save login");
    return parts.join(" + ") || "unknown";
  };

  const resetVisibleInputs = async () => {
    for (const input of visibleInputs()) {
      if (String(input.value || "") !== "") await setInput(input, "");
    }
  };

  const handlePageError = async (account, text) => {
    log("Facebook error page: " + text);
    if (/email is already|suspended|disabled|confirm your identity/i.test(text)) {
      throw new Error("Facebook rejected the signup: " + text);
    }
    if (/please enter a valid|invalid/i.test(text)) {
      log("Facebook validation error — clearing and filling again");
      await resetVisibleInputs();
      await fillCurrentStep(account);
      await sleep(500);
      const next = nextButton();
      if (next) {
        log("Facebook validation error — clicking Next again");
        await clickElement(next);
        await sleep(1200);
      }
      return "retry";
    }
    const retry = buttonByText(/^(try again|retry|back|ok|continue)$/i);
    if (retry) {
      log("Facebook error page — clicking " + textOf(retry));
      await clickElement(retry);
      await sleep(1500);
      return "retry";
    }
    return "wait";
  };

  const mobileConfirmPage = () =>
    /confirm your (?:mobile|phone) number|choose how you want to confirm|confirm your number/i.test(pageText());

  const smsOptionText = (value) => /send code via sms|send code by sms|send.*\bsms\b|\bsms\b.*code/i.test(value);

  const smsConfirmOption = () => {
    const direct = $$("[role='radio'], label, button, [role='button']").filter(visible);
    for (const element of direct) {
      const hint = [textOf(element), element.getAttribute("aria-label"), element.value]
        .filter(Boolean).join(" ");
      if (smsOptionText(hint)) return element;
    }
    for (const input of $$("input[type='radio']").filter(visible)) {
      const parent = input.closest("label, [role='radio']");
      const hint = [
        input.getAttribute("aria-label"), input.value, parent ? textOf(parent) : "",
      ].filter(Boolean).join(" ");
      if (smsOptionText(hint)) return input;
    }
    // Some mobile builds render the choices as plain divs/spans.
    return $$("div, span, p").filter(visible)
      .filter((element) => smsOptionText(textOf(element)))
      .sort((a, b) => textOf(a).length - textOf(b).length)[0] || null;
  };

  const chooseSmsConfirmation = async () => {
    if (!mobileConfirmPage()) return false;
    const sms = smsConfirmOption();
    if (!sms) return false;
    log("Facebook confirmation: selecting Send code via SMS");
    const radio = sms.matches("input[type='radio']") ? sms : sms.querySelector("input[type='radio']");
    await clickElement(radio || sms);
    await sleep(500);
    const button = buttonByText(/^(continue|next|send code)$/i);
    if (button) {
      await clickElement(button);
      await sleep(1000);
    }
    return true;
  };

  const actOnPage = async (account) => {
    const state = pageFacts();
    log("Facebook page: " + pageLabel(state));

    if (await chooseSmsConfirmation()) return "retry";
    if (state.code && !state.birthday) return "code";
    if (state.error) return await handlePageError(account, state.error);
    if (state.mobile) {
      if (await switchToEmailSignup(account)) return "retry";
    }
    if (state.agree || state.dismiss) {
      await handlePagePrompts();
      return "retry";
    }
    if (state.start) {
      const button = startButton();
      log("Facebook page: clicking " + textOf(button));
      await clickElement(button);
      await waitFor(() => pageLabel(pageFacts()) !== pageLabel(state), 2500, 150);
      return "retry";
    }

    await fillCurrentStep(account);
    const before = pageLabel(pageFacts());

    const next = nextButton();
    if (next) {
      if (hasEmptyKnownField(account)) {
        log("Facebook page: visible fields still empty — filling again");
        await fillCurrentStep(account);
      }
      log("Facebook page: clicking Next on " + before);
      await clickElement(next);
      await waitFor(() => pageLabel(pageFacts()) !== before, 2500, 150);
      return "retry";
    }

    if (!pageHasFields(state)) {
      const safe = safeButton();
      if (safe) {
        log("Facebook page: clicking " + textOf(safe));
        await clickElement(safe);
        await waitFor(() => pageLabel(pageFacts()) !== pageLabel(state), 2000, 150);
        return "retry";
      }
      await sleep(1200);
      const cookies = await bg("fb.cookies");
      if (cookies && cookies.ok !== false && cookies.uid) return "done";
      log("Facebook page: no fields or button — waiting for the page to settle");
    }
    return "wait";
  };

  const fillSignupForm = async (account) => {
    if (!signupFirstName() && !visibleInputs().length) {
      const firstName = await openSignupForm();
      if (!firstName) throw new Error("Facebook signup form did not appear");
    }

    const deadline = Date.now() + 90000;
    let lastPage = "";
    let unchanged = 0;
    for (let step = 0; step < 60 && Date.now() < deadline; step++) {
      await dismissConsent();
      const action = await actOnPage(account);
      if (action === "code" || action === "done") return;
      const current = pageLabel(pageFacts());
      if (lastPage && current === lastPage) {
        unchanged += 1;
        log("Facebook page unchanged — retrying " + current);
        for (let tick = 0; tick < PAGE_CHECK_MS / 500; tick++) await sleep(500);
        if (unchanged >= 4) throw new Error("Facebook signup page is stuck");
      } else {
        unchanged = 0;
        await sleep(150);
      }
      lastPage = current;
    }

    if (!findCodeInput() && !emailInput() && !passwordInput()) {
      throw new Error("Facebook signup form stopped advancing");
    }
  };

  const usedCodes = new Set();

  const readCode = async (since) => {
    const state = await bg("fb.mail.read");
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

  const waitForCode = async (since, account) => {
    if (account && account.phone) {
      const stored = await chrome.storage.local.get(["fb_otp_wait_ms"]).catch(() => ({}));
      const waitMs = Math.max(5000, Number(stored.fb_otp_wait_ms) || OTP_WAIT_MS);
      const deadline = Date.now() + waitMs;
      progress("waiting for code", "Waiting up to " + Math.round(waitMs / 1000) + "s for the Facebook SMS code");
      while (Date.now() < deadline) {
        const remaining = Math.max(5000, deadline - Date.now());
        const reply = await bg("fb.sms.code", { timeout: remaining });
        if (reply && reply.ok && reply.code) {
          log("SMS code received from the bot");
          return reply.code;
        }
        await sleep(2000);
      }
      return "";
    }
    await bg("fb.mail.warm");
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

  const setCodeValue = async (input, value) => {
    if (!input) return false;
    await setInput(input, value);
    if (String(input.value || "") === String(value)) return true;
    input.focus();
    try {
      input.select();
      document.execCommand("insertText", false, String(value));
    } catch (e) {}
    input.dispatchEvent(new InputEvent("input", {
      bubbles: true, data: String(value), inputType: "insertText",
    }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
    return String(input.value || "") === String(value);
  };

  const submitCode = async (code) => {
    const value = String(code || "").trim();
    const split = confirmationPage()
      ? $$("input").filter((input) => visible(input) && !birthdayLikeInput(input) &&
        Number(input.maxLength) === 1)
      : [];
    if (split.length >= value.length && value.length > 1) {
      for (let index = 0; index < value.length; index++) {
        await setCodeValue(split[index], value[index]);
      }
    } else {
      const input = findCodeInput();
      if (!input) throw new Error("Facebook code input was not found");
      const ok = await setCodeValue(input, value);
      if (!ok) log("Facebook code input did not accept the code; trying Next anyway");
    }
    const button = submitButton() || buttonByText(/^(next|continue|confirm|submit)$/i);
    if (button) {
      await clickElement(button);
    } else {
      const input = findCodeInput();
      if (input) {
        input.dispatchEvent(new KeyboardEvent("keydown", { bubbles: true, key: "Enter", keyCode: 13 }));
        input.dispatchEvent(new KeyboardEvent("keyup", { bubbles: true, key: "Enter", keyCode: 13 }));
      }
    }
    await sleep(800);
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
    await setInput(email, String(account.phone || account.email || ""));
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
      if (await handlePagePrompts()) {
        await sleep(800);
        continue;
      }

      if (await chooseSmsConfirmation()) {
        await sleep(800);
        continue;
      }

      const codeInput = findCodeInput();
      if (codeInput) {
        if (codeTries >= CODE_ROUNDS) throw new Error("OTP_TIMEOUT: Facebook code did not arrive");
        codeTries += 1;
        const code = await waitForCode(since, account);
        if (!code) throw new Error("OTP_TIMEOUT: Facebook code did not arrive");
        await submitCode(code);
        await sleep(1200);
        continue;
      }

      const error = errorText();
      if (error) throw new Error("Facebook rejected the signup: " + error);

      // Never read an old c_user cookie while the signup or confirmation page
      // is still showing. That cookie belongs to the previous session.
      if (confirmationPage() || mobileConfirmPage() || (!codeTries && signupSurface())) {
        await sleep(800);
        continue;
      }

      const cookies = await readCookies();
      if (cookies.uid) return cookies;

      if (loginTries < 1 && await ensureLoggedIn(account)) {
        loginTries += 1;
        await sleep(3000);
        continue;
      }

      const next = submitButton();
      if (next && /continue|next|confirm|ok/i.test(textOf(next))) {
        await clickElement(next);
      }
      await sleep(800);
    }
    throw new Error("Facebook account was not created before the timeout");
  };

  const finish = async (account, cookies) => {
    if (!cookies.uid || !cookies.cookie) throw new Error("Facebook session cookie was not found");
    await chrome.storage.local.set({
      fb_task: { active: false, account, uid: cookies.uid, verified: true, repair: 0, at: Date.now() },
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
    if (!account || !(account.phone || account.email) || !account.password) throw new Error("Facebook account details are incomplete");
    await dismissConsent();
    if (findCodeInput() || confirmationPage() || mobileConfirmPage()) {
      progress("waiting for code", "Resuming the Facebook code step");
      const cookies = await waitForAccount(account, Date.now() - 60000);
      await finish(account, cookies);
      return;
    }
    if (!signupSurface()) {
      progress("opening signup", "Opening the Facebook signup page");
      location.href = FB_SIGNUP;
      return;
    }

    progress("filling form", "Creating the Facebook account");
    // Resume from the current step when the page already has fields or a
    // button. Only wait for a fresh form when the page is still blank.
    await sleep(FB_START_WAIT_MS);
    if (!signupFirstName() && !visibleInputs().length) {
      const ready = await waitForSignupForm(15000);
      if (!ready) throw new Error("Facebook signup form did not appear after the 5s wait");
    }
    const since = Date.now() - FB_START_WAIT_MS;
    await fillSignupForm(account);
    const cookies = await waitForAccount(account, since);
    await finish(account, cookies);
  };

  let running = false;

  const FIXABLE_ERROR = /stuck|unchanged|validation|invalid|code|confirmation|stopped advancing|did not arrive|code input|visible fields still empty/i;
  const MAX_REPAIRS = 3;

  const start = async (account) => {
    if (running) return;
    running = true;
    try {
      const stored = await chrome.storage.local.get(["fb_task"]).catch(() => ({}));
      const previous = stored.fb_task || {};
      let repair = previous.active ? Number(previous.repair || 0) : 0;
      while (true) {
        await chrome.storage.local.set({ fb_task: { active: true, account, repair, at: Date.now() } });
        try {
          await run(account);
          return;
        } catch (error) {
          const message = error && error.message ? error.message : String(error);
          if (/OTP_TIMEOUT|code did not arrive/i.test(message)) {
            log("OTP timeout — restarting Facebook signup");
            progress("restarting", "No OTP after 2 minutes; restarting Facebook signup…");
            running = false;
            const storedTask = await chrome.storage.local.get(["fb_task_type"]).catch(() => ({}));
            const result = await bg("fb.preset", {
              task: storedTask.fb_task_type === "twofa" ? "twofa" : "cookies",
            }).catch((e) => ({ ok: false, error: e.message || String(e) }));
            if (!result || result.ok === false) {
              await bg("fb.clearSite").catch(() => null);
              location.href = FB_SIGNUP;
            }
            return;
          }
          if (/email is already|suspended|disabled|confirm your identity|invalid password/i.test(message)) {
            log("flow stopped: " + message);
            progress("error", message);
            await chrome.storage.local.set({ fb_task: { active: false, account, error: message, repair: 0, at: Date.now() } });
            return;
          }
          if (FIXABLE_ERROR.test(message) && repair < MAX_REPAIRS) {
            repair += 1;
            log("repairing current step " + repair + "/" + MAX_REPAIRS + " after: " + message);
            progress("repairing", "Fixing the current Facebook step (" + repair + "/" + MAX_REPAIRS + ")");
            await chrome.storage.local.set({ fb_task: { active: true, account, repair, at: Date.now() } });
            await sleep(1500);
            continue;
          }
          const reason = FIXABLE_ERROR.test(message)
            ? "3 repairs failed"
            : "unknown error";
          log("restarting signup from the start (" + reason + "): " + message);
          progress("restarting", "Restarting Facebook signup from the start…");
          await chrome.storage.local.set({ fb_task: { active: true, account, repair: 0, at: Date.now() } });
          await sleep(1000);
          location.href = FB_SIGNUP;
          return;
        }
      }
    } finally {
      running = false;
    }
  };

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (!message) return false;
    if (message.action === "fbStop") {
      running = false;
      chrome.storage.local.set({ fb_task: { active: false, account: null, at: Date.now() } }).catch(() => {});
      sendResponse({ ok: true });
      return true;
    }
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
        #fb-log{margin:8px 0 0;padding:8px;max-height:190px;overflow:auto;white-space:pre-wrap;word-break:break-word;background:#0b1220;border:1px solid rgba(255,255,255,.12);border-radius:8px;color:#cbd5e1;font:10px/1.45 ui-monospace,SFMono-Regular,Menlo,monospace}
        #fb-log[hidden]{display:none}
      </style>
      <div id="panel" hidden>
        <h3>Facebook task</h3>
        <div class="fb-row"><button class="primary" id="fb-run">Run cookies</button><button class="primary" id="fb-run-2fa">Run 2FA</button></div>
        <div class="fb-row"><button id="fb-cookies">Copy cookies</button><button id="fb-cancel" class="danger">❌ Cancel</button></div>
        <div class="fb-row"><button id="fb-force" class="danger">Force stop</button></div>
        <div class="fb-row"><button id="fb-log-toggle">Show logs</button><button id="fb-log-refresh">Full log</button><button id="fb-log-copy">Copy logs</button><button id="fb-log-clear">Clear</button></div>
        <pre id="fb-log" hidden></pre>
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
    const logNode = root.querySelector("#fb-log");
    fbLogNode = logNode;
    renderFbLog();
    const logToggle = root.querySelector("#fb-log-toggle");
    logToggle.addEventListener("click", () => {
      logNode.hidden = !logNode.hidden;
      logToggle.textContent = logNode.hidden ? "Show logs" : "Hide logs";
      if (!logNode.hidden) renderFbLog();
    });
    root.querySelector("#fb-log-refresh").addEventListener("click", async () => {
      const result = await bg("getLogs");
      if (result && Array.isArray(result.logs)) {
        fbLogStore.clear();
        for (const item of result.logs) {
          if (item && item.msg) fbLogStore.push(item.msg);
        }
        renderFbLog();
        status.textContent = "full log loaded";
      }
    });
    root.querySelector("#fb-log-copy").addEventListener("click", async () => {
      const ok = await Shared.copyText(logNode.textContent || "");
      status.textContent = ok ? "logs copied" : "could not copy logs";
    });
    root.querySelector("#fb-log-clear").addEventListener("click", async () => {
      fbLogStore.clear();
      renderFbLog();
      await bg("clearLogs");
      status.textContent = "logs cleared";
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
    if (findCodeInput() || confirmationPage() || mobileConfirmPage()) {
      await waitForAccount(task.account, 0).catch(() => {});
      return;
    }
    if (signupSurface()) {
      await start(task.account);
      return;
    }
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
