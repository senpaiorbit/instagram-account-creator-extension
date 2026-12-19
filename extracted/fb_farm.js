/**
 * Facebook OTP farm worker.
 *
 * Runs one Facebook signup page per window. The background worker supplies a
 * generated identity, then one number from the current three-number batch.
 * This script stops at the confirmation-code step: it never submits an account
 * for review. When the background gets any OTP it resets the windows and asks
 * for a new batch.
 */
(() => {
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
    inputByLabel(/mobile number|phone number|email address|email/i) ||
    visibleNamed("input[type='tel']");

  const dateInput = () => $$("input[type='date']").find(visible) || null;

  const birthdaySelect = (label) => $$("select").find((select) => visible(select) &&
    new RegExp(label, "i").test(
      [select.name, select.id, select.getAttribute("aria-label")].filter(Boolean).join(" ")
    )) || null;

  const nextButton = () => buttonByText(/^(next|continue|submit|sign up|create account)$/i);

  const confirmationPage = () =>
    /confirmemail|confirm_email|confirmation/i.test(location.pathname + location.search) ||
    /enter the confirmation code|confirmation code/i.test(pageText());

  const mobileConfirmPage = () =>
    /confirm your (?:mobile|phone) number|choose how you want to confirm|confirm your number/i.test(pageText());

  const findCodeInput = () => {
    const named = [
      $("input[name='email_confirmation_code']"),
      $("input[name='confirmation_code']"),
      $("input[autocomplete='one-time-code']"),
    ].find(visible);
    if (named) return named;
    const described = $$("input").find((input) => visible(input) && (
      /code|confirmation/i.test(inputHint(input)) ||
      (confirmationPage() && (
        String(input.inputMode || "").toLowerCase() === "numeric" ||
        Number(input.maxLength) === 5 ||
        Number(input.maxLength) === 6
      ))
    ));
    if (described) return described;
    if (confirmationPage()) {
      return $$("input").find((input) => visible(input) &&
        !/hidden|password|checkbox|radio|submit|search/i.test(input.type || "")) || null;
    }
    return null;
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
      ? $$("input").filter((input) => visible(input) && Number(input.maxLength) === 1)
      : [];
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
    if (!mobileConfirmPage()) return false;
    const option = smsOption();
    if (option) {
      const radio = option.matches("input[type='radio']") ? option : option.querySelector("input[type='radio']");
      await clickElement(radio || option);
      await sleep(500);
    }
    const button = buttonByText(/^(continue|next|send code)$/i);
    if (button) {
      await clickElement(button);
      await sleep(900);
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
    const date = dateInput();
    if (date) {
      await setInput(date, `${year}-${month}-${day}`);
      return Boolean(date.value);
    }
    const textInput = $$("input").find((input) => visible(input) &&
      /birthday|date of birth|birth date|\bdob\b|mm\/dd\/yyyy|dd\/mm\/yyyy/i.test(inputHint(input)));
    if (textInput) {
      await setInput(textInput, `${month}/${day}/${year}`);
      return Boolean(textInput.value);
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
    const radio = $$("[role='radio']").find((element) => visible(element) &&
      new RegExp(`^${label}$`, "i").test(element.getAttribute("aria-label") || textOf(element)));
    if (radio) {
      await clickElement(radio);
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

  const countryAliases = (phone) => {
    const value = String(phone || "");
    if (/^\+44/.test(value)) return ["United Kingdom", "UK", "GB", "+44", "44"];
    if (/^\+39/.test(value)) return ["Italy", "IT", "+39", "39"];
    if (/^\+49/.test(value)) return ["Germany", "DE", "+49", "49"];
    if (/^\+880/.test(value)) return ["Bangladesh", "BD", "+880", "880"];
    if (/^\+224/.test(value)) return ["Guinea", "GN", "+224", "224"];
    return [];
  };

  const selectCountry = async (phone) => {
    const aliases = countryAliases(phone).map((item) => item.toLowerCase());
    if (!aliases.length) return false;
    const selects = $$("select").filter(visible).filter((select) => {
      const hint = [select.name, select.id, select.getAttribute("aria-label")].filter(Boolean).join(" ");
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
        return true;
      }
    }
    return false;
  };

  const dismissConsent = async () => {
    const button = buttonByText(/^(allow all cookies|only allow essential cookies|accept all|accept)$/i);
    if (button) {
      await clickElement(button);
      await sleep(600);
    }
  };

  const ensureSignup = async () => {
    if (!/facebook\.com$/i.test(location.hostname)) return false;
    if (firstInput()) return true;
    const start = buttonByText(/^(get started|create new account)$/i);
    if (start) {
      await clickElement(start);
      await sleep(700);
    }
    if (firstInput()) return true;
    if (!/\/reg|\/r\.php|\/ig\/login_via\/app/i.test(location.pathname + location.search)) {
      location.href = FB_SIGNUP;
      await sleep(1500);
    }
    return Boolean(await waitFor(firstInput, 12000));
  };

  const fillDetails = async () => {
    await dismissConsent();
    if (!(await ensureSignup())) {
      sendStatus("error", "Signup form did not appear");
      return false;
    }
    const mobileSwitch = buttonByText(/^sign up with mobile number$/i);
    if (mobileSwitch) {
      await clickElement(mobileSwitch);
      await sleep(700);
    }
    const account = task.account || {};
    await setInput(firstInput(), account.firstName || "Alex");
    await setInput(lastInput(), account.lastName || "Morgan");
    await setInput(passwordInput(), account.password || "PanelPass19!");
    await fillBirthday(account.birthday);
    await fillGender(account.gender);
    sendStatus("details", "Details filled; waiting for a number");
    return true;
  };

  const fillPhone = async (phone) => {
    task.phone = String(phone || "");
    if (!(await ensureSignup())) {
      sendStatus("error", "Signup form did not appear");
      return false;
    }
    const input = contactInput();
    if (!input) {
      sendStatus("error", "Mobile number field was not found");
      return false;
    }
    await setInput(input, task.phone);
    await selectCountry(task.phone);
    const next = nextButton();
    if (!next) {
      sendStatus("error", "Next button was not found");
      return false;
    }
    await clickElement(next);
    await sleep(900);

    const deadline = Date.now() + 10000;
    while (Date.now() < deadline) {
      if (findCodeInput()) {
        sendStatus("waiting_otp", "Number submitted; waiting for OTP");
        return true;
      }
      if (await chooseSms()) {
        await sleep(900);
        continue;
      }
      if (findCodeInput()) {
        sendStatus("waiting_otp", "Number submitted; waiting for OTP");
        return true;
      }
      const error = pageText().match(/something went wrong[^.]*|please enter a valid[^.]*|try again[^.]*/i);
      if (error) {
        sendStatus("error", error[0]);
        return false;
      }
      await sleep(500);
    }
    sendStatus("waiting_otp", "Number submitted; waiting for OTP");
    return true;
  };

  const resendCode = async () => {
    const button = buttonByText(/didn.t receive|resend|send again|send new code|try another way/i);
    if (!button) {
      sendStatus("waiting_otp", "Waiting for OTP; resend button not found");
      return false;
    }
    await clickElement(button);
    await sleep(700);
    const sms = buttonByText(/send code via sms|send code by sms|send.*\bsms\b/i);
    if (sms) {
      await clickElement(sms);
      await sleep(500);
    }
    const confirm = buttonByText(/^(send|resend|send code|send new code)$/i);
    if (confirm) {
      await clickElement(confirm);
      await sleep(500);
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
    await sleep(900);
    if (!findCodeInput()) {
      sendStatus("verified", "OTP accepted");
      return true;
    }
    sendStatus("waiting_otp", "Code submitted; waiting for page");
    return false;
  };

  const reset = async () => {
    task.phone = "";
    task.code = "";
    sendStatus("resetting", "Returning to signup");
    location.href = FB_SIGNUP;
    return true;
  };

  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    if (!message || !String(message.action || "").startsWith("fbFarm")) return false;
    if (message.action === "fbFarmFill") {
      task.index = Number(message.index) || 0;
      task.account = message.account || null;
      fillDetails()
        .then((ok) => sendResponse({ ok, stage: task.stage }))
        .catch((error) => sendResponse({ ok: false, error: error.message || String(error) }));
      return true;
    }
    if (message.action === "fbFarmPhone") {
      task.index = Number(message.index) || task.index;
      fillPhone(message.phone)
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
