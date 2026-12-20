/**
 * Facebook OTP farm worker.
 *
 * Drives the mobile Facebook signup wizard up to the SMS confirmation screen.
 * The background worker supplies a generated identity and one number from the
 * current three-number batch. The worker stops at the code screen; the
 * background resets all windows after the first OTP or the batch timeout.
 */
(() => {
  if (!/(^|\.)facebook\.com$/i.test(location.hostname)) return;
  const chrome = globalThis.__igbChromeContent || globalThis.chrome;
  const Shared = window.IGShared;
  if (!Shared) return;
  const {
    sleep, $, $$, visible, textOf, waitFor, setInput, setSelect, clickElement, buttonByText,
  } = Shared;

  const FB_SIGNUP = "https://www.facebook.com/reg/";
  const MONTHS = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December",
  ];

  const task = { index: 0, account: null, phone: "", code: "", stage: "idle" };

  const pageText = () => textOf(document.body);
  const sendStatus = (stage, message, extra = {}) => {
    task.stage = stage;
    chrome.runtime.sendMessage({
      action: "fbFarm.window",
      index: task.index,
      stage,
      message: String(message || ""),
      phone: task.phone,
      code: task.code,
      ...extra,
    }).catch(() => {});
  };

  const inputHint = (input) => [
    input.name, input.id, input.getAttribute("aria-label"),
    input.placeholder, input.autocomplete,
  ].filter(Boolean).join(" ");

  const visibleNamed = (selector) => {
    const element = $(selector);
    return element && visible(element) ? element : null;
  };

  const inputByLabel = (pattern) =>
    $$("input").find((input) => visible(input) && pattern.test(inputHint(input))) || null;

  const firstInput = () =>
    visibleNamed("input[name='firstname']") ||
    $$("input").find((input) => visible(input) && String(input.autocomplete || "").toLowerCase() === "given-name") ||
    inputByLabel(/first name|given name/i);

  const lastInput = () =>
    visibleNamed("input[name='lastname']") ||
    $$("input").find((input) => visible(input) && String(input.autocomplete || "").toLowerCase() === "family-name") ||
    inputByLabel(/last name|surname|family name/i);

  const passwordInput = () =>
    visibleNamed("input[name='reg_passwd__']") ||
    visibleNamed("input[type='password']") ||
    inputByLabel(/new password|password/i);

  const contactInput = () =>
    visibleNamed("input[name='reg_email__']") ||
    visibleNamed("input[type='tel']") ||
    inputByLabel(/mobile number|phone number|email address|email/i);

  const dateInput = () => $$("input[type='date']").find(visible) || null;

  const birthdayInput = () => $$("input").find((input) => visible(input) &&
    /birthday|date of birth|birth date|\bdob\b|mm\/dd\/yyyy|dd\/mm\/yyyy/i.test(inputHint(input))) || null;

  const birthdaySelect = (label) => $$("select").find((select) => visible(select) &&
    new RegExp(label, "i").test(
      [select.name, select.id, select.getAttribute("aria-label")].filter(Boolean).join(" ")
    )) || null;

  const nextButton = () => buttonByText(/^(next|continue|submit|sign up|create account)$/i);

  const pageKind = () => {
    const text = pageText();
    if (/enter the confirmation code|confirmation code/i.test(text)) return "code";
    if (/confirm your (?:mobile|phone) number|choose how you want to confirm/i.test(text)) return "confirm";
    if (/save your login info/i.test(text)) return "save";
    if (/agree to facebook.s terms|terms and policies/i.test(text)) return "terms";
    if (/create a password/i.test(text)) return "password";
    if (/what.s your mobile number|enter a mobile number/i.test(text)) return "phone";
    if (/what.s your gender/i.test(text)) return "gender";
    if (/what.s your (?:date of birth|birthday)|choose your date of birth/i.test(text)) return "birthday";
    if (/what.s your name/i.test(text)) return "name";
    if (/get started on facebook|get started with a meta account/i.test(text)) return "home";
    if (firstInput() || lastInput()) return "form";
    return "unknown";
  };

  const rejectionText = () => {
    const text = pageText();
    const match = text.match(
      /(?:phone number|mobile number).{0,80}recently used[^.]*|recently used to verify[^.]*|try a different number|something went wrong[^.]*|please enter a valid[^.]*/i
    );
    return match ? match[0].trim() : "";
  };

  const findCodeInput = () => {
    const named = [
      $("input[name='email_confirmation_code']"),
      $("input[name='confirmation_code']"),
      $("input[autocomplete='one-time-code']"),
    ].find(visible);
    if (named) return named;
    const described = $$("input").find((input) => visible(input) && (
      /code|confirmation/i.test(inputHint(input)) ||
      String(input.inputMode || "").toLowerCase() === "numeric" ||
      Number(input.maxLength) === 5 ||
      Number(input.maxLength) === 6
    ));
    if (described) return described;
    return $$("input").find((input) => visible(input) &&
      !/hidden|password|checkbox|radio|submit|search/i.test(input.type || "")) || null;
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
    const split = $$("input").filter((input) => visible(input) && Number(input.maxLength) === 1);
    if (split.length >= value.length && value.length > 1) {
      for (let index = 0; index < value.length; index += 1) {
        await setCodeValue(split[index], value[index]);
      }
    } else {
      await setCodeValue(findCodeInput(), value);
    }
    const button = nextButton() || buttonByText(/^(verify|confirm|submit)$/i);
    if (button) await clickElement(button);
  };

  const smsOption = () => {
    const candidates = $$("[role='radio'], label, button, [role='button']").filter(visible);
    for (const element of candidates) {
      const hint = [textOf(element), element.getAttribute("aria-label"), element.value]
        .filter(Boolean).join(" ");
      if (/send code via sms|send code by sms|send.*\bsms\b|\bsms\b.*code/i.test(hint)) return element;
    }
    for (const input of $$("input[type='radio']").filter(visible)) {
      const parent = input.closest("label, [role='radio']");
      const hint = [input.getAttribute("aria-label"), input.value, parent ? textOf(parent) : ""]
        .filter(Boolean).join(" ");
      if (/send code via sms|send code by sms|send.*\bsms\b|\bsms\b.*code/i.test(hint)) return input;
    }
    return $$("div, span, p").filter(visible)
      .filter((element) => /send code via sms|send code by sms|send.*\bsms\b/i.test(textOf(element)))
      .sort((a, b) => textOf(a).length - textOf(b).length)[0] || null;
  };

  const chooseSms = async () => {
    if (pageKind() !== "confirm") return false;
    const option = smsOption();
    if (option) {
      const radio = option.matches("input[type='radio']") ? option : option.querySelector("input[type='radio']");
      await clickElement(radio || option);
      await sleep(500);
    }
    const button = buttonByText(/^(continue|next|send code)$/i);
    if (button) {
      await clickElement(button);
      await sleep(1100);
    }
    return true;
  };

  const birthdayParts = (birthday) => {
    const raw = String(birthday || "1994-06-12").trim();
    const match = raw.match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
    if (!match) return { year: "1994", month: "06", day: "12" };
    return { year: match[1], month: match[2].padStart(2, "0"), day: match[3].padStart(2, "0") };
  };

  const selectOption = async (select, wanted) => {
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
    const date = dateInput() || birthdayInput();
    if (date) {
      const type = String(date.type || "").toLowerCase();
      await setInput(date, type === "date" ? iso : `${day}/${month}/${year}`);
      if (String(date.value || "")) return true;
    }
    const selects = $$("select").filter(visible);
    const monthSelect = $("select[name='birthday_month']") || birthdaySelect("month") ||
      selects.find((select) => [...select.options].some((option) =>
        /^(january|february|march|april|may|june|july|august|september|october|november|december)$/i.test(String(option.textContent || "").trim())
      ));
    const daySelect = $("select[name='birthday_day']") || birthdaySelect("day");
    const yearSelect = $("select[name='birthday_year']") || birthdaySelect("year");
    if (!monthSelect || !daySelect || !yearSelect) return false;
    await selectOption(monthSelect, [MONTHS[Number(month) - 1], month, String(Number(month))]);
    await selectOption(daySelect, [String(Number(day)), day]);
    await selectOption(yearSelect, [year]);
    return Boolean(monthSelect.value && daySelect.value && yearSelect.value);
  };

  const fillGender = async (gender) => {
    const value = String(gender || "2");
    const label = value === "1" ? "Female" : "Male";
    const radio = $$("[role='radio'], label").find((element) => visible(element) &&
      new RegExp(`^${label}$`, "i").test(element.getAttribute("aria-label") || textOf(element)));
    if (radio) {
      const input = radio.querySelector("input[type='radio']");
      await clickElement(input || radio);
      return true;
    }
    const input = $(`input[name='sex'][value='${value}']`);
    if (input && visible(input)) {
      await clickElement(input);
      return true;
    }
    const button = buttonByText(new RegExp(`^${label}$`, "i"));
    if (button) {
      await clickElement(button);
      return true;
    }
    return false;
  };

  const clickNext = async (wait = 1000) => {
    const button = nextButton();
    if (!button) return false;
    await clickElement(button);
    await sleep(wait);
    return true;
  };

  const clickGetStarted = async () => {
    const button = buttonByText(/^(get started|create new account|sign up)$/i);
    if (!button) return false;
    await clickElement(button);
    await sleep(1200);
    return true;
  };

  const fillAll = async (account, phone) => {
    const first = firstInput();
    const last = lastInput();
    const password = passwordInput();
    const contact = contactInput();
    if (first) await setInput(first, account.firstName || "Alex");
    if (last) await setInput(last, account.lastName || "Morgan");
    if (password) await setInput(password, account.password || "PanelPass19!");
    await fillBirthday(account.birthday);
    await fillGender(account.gender);
    if (phone && contact) await setInput(contact, phone);
    return Boolean(first || last || contact || password);
  };

  const fillPhone = async (phone) => {
    const input = contactInput();
    if (!input) return false;
    await setInput(input, phone);
    return true;
  };

  const clickNotNow = async () => {
    const button = buttonByText(/^not now$/i);
    if (!button) return false;
    await clickElement(button);
    await sleep(900);
    return true;
  };

  const agreeTerms = async () => {
    const button = buttonByText(/^(i agree|agree|accept)$/i);
    if (!button) return false;
    await clickElement(button);
    await sleep(1200);
    return true;
  };

  const drive = async (account, phone) => {
    task.account = account || task.account || {};
    if (phone) task.phone = String(phone);
    for (let step = 0; step < 20; step += 1) {
      await sleep(350);
      const error = rejectionText();
      if (error) {
        sendStatus("error", error);
        return false;
      }
      const kind = pageKind();
      if (kind === "home") {
        if (!(await clickGetStarted())) await sleep(500);
        continue;
      }
      if (kind === "name") {
        if (firstInput()) await setInput(firstInput(), task.account.firstName || "Alex");
        if (lastInput()) await setInput(lastInput(), task.account.lastName || "Morgan");
        if (!(await clickNext())) {
          sendStatus("error", "Name page did not have a Next button");
          return false;
        }
        continue;
      }
      if (kind === "birthday") {
        await fillBirthday(task.account.birthday);
        if (!(await clickNext())) {
          sendStatus("error", "Birthday page did not have a Next button");
          return false;
        }
        continue;
      }
      if (kind === "gender") {
        await fillGender(task.account.gender);
        if (!(await clickNext())) {
          sendStatus("error", "Gender page did not have a Next button");
          return false;
        }
        continue;
      }
      if (kind === "form") {
        await fillAll(task.account, phone || "");
        if (!task.phone) {
          sendStatus("details", "Details filled; waiting for a number");
          return true;
        }
        if (!(await clickNext())) {
          sendStatus("error", "Signup page did not have a Next button");
          return false;
        }
        continue;
      }
      if (kind === "phone") {
        if (!task.phone) {
          sendStatus("details", "Details filled; waiting for a number");
          return true;
        }
        if (!(await fillPhone(task.phone))) {
          sendStatus("error", "Mobile number field was not found");
          return false;
        }
        if (!(await clickNext())) {
          sendStatus("error", "Mobile number page did not have a Next button");
          return false;
        }
        continue;
      }
      if (kind === "password") {
        const password = passwordInput();
        if (password) await setInput(password, task.account.password || "PanelPass19!");
        if (!(await clickNext())) {
          sendStatus("error", "Password page did not have a Next button");
          return false;
        }
        continue;
      }
      if (kind === "save") {
        if (!(await clickNotNow())) await clickNext();
        continue;
      }
      if (kind === "terms") {
        if (!(await agreeTerms())) await clickNext();
        continue;
      }
      if (kind === "confirm") {
        await chooseSms();
        continue;
      }
      if (kind === "code") {
        sendStatus("waiting_otp", "Number submitted; waiting for OTP");
        return true;
      }
      if (kind === "unknown") {
        if (await clickNext(900)) continue;
        await sleep(700);
        continue;
      }
    }
    sendStatus("error", "Could not reach the confirmation-code page");
    return false;
  };

  const resendCode = async () => {
    const trigger = buttonByText(/didn.t receive|resend|send again|send new code|try another way/i);
    if (!trigger) {
      sendStatus("waiting_otp", "Waiting for OTP; resend button not found");
      return false;
    }
    await clickElement(trigger);
    await sleep(700);
    const sms = buttonByText(/resend code to sms|resend.*\bsms\b|send code via sms|send code by sms|send.*\bsms\b/i);
    if (sms) {
      await clickElement(sms);
      await sleep(700);
    } else {
      const confirm = buttonByText(/^(send|resend|send code|send new code)$/i);
      if (confirm) {
        await clickElement(confirm);
        await sleep(500);
      }
    }
    sendStatus("waiting_otp", "Resend requested");
    return true;
  };

  const fillCode = async (code) => {
    task.code = String(code || "").trim();
    if (!findCodeInput()) {
      sendStatus("waiting_otp", "Code field is not visible yet");
      return false;
    }
    await submitCode(task.code);
    await sleep(1200);
    if (!findCodeInput()) {
      sendStatus("verified", "OTP accepted");
      return true;
    }
    const error = rejectionText();
    if (error) {
      sendStatus("error", error);
      return false;
    }
    sendStatus("waiting_otp", "Code submitted; waiting for page");
    return false;
  };

  const reset = async () => {
    task.phone = "";
    task.code = "";
    task.stage = "resetting";
    sendStatus("resetting", "Returning to signup");
    location.href = FB_SIGNUP;
    return true;
  };

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (!message || !String(message.action || "").startsWith("fbFarm")) return false;
    if (message.action === "fbFarmPrepare") {
      task.index = Number(message.index) || 0;
      task.account = message.account || null;
      task.phone = "";
      drive(task.account, "")
        .then((ok) => sendResponse({ ok, stage: task.stage }))
        .catch((error) => sendResponse({ ok: false, error: error.message || String(error) }));
      return true;
    }
    if (message.action === "fbFarmPhone") {
      task.index = Number(message.index) || task.index;
      drive(task.account, message.phone)
        .then((ok) => sendResponse({ ok, stage: task.stage }))
        .catch((error) => sendResponse({ ok: false, error: error.message || String(error) }));
      return true;
    }
    if (message.action === "fbFarmResend") {
      resendCode()
        .then((ok) => sendResponse({ ok, stage: task.stage }))
        .catch((error) => sendResponse({ ok: false, error: error.message || String(error) }));
      return true;
    }
    if (message.action === "fbFarmCode") {
      fillCode(message.code)
        .then((ok) => sendResponse({ ok, stage: task.stage }))
        .catch((error) => sendResponse({ ok: false, error: error.message || String(error) }));
      return true;
    }
    if (message.action === "fbFarmReset") {
      reset().then(() => sendResponse({ ok: true })).catch((error) =>
        sendResponse({ ok: false, error: error.message || String(error) }));
      return true;
    }
    if (message.action === "fbFarmState") {
      sendResponse({
        ok: true,
        stage: task.stage,
        phone: task.phone,
        code: task.code,
        url: location.href,
      });
      return true;
    }
    return false;
  });
})();
