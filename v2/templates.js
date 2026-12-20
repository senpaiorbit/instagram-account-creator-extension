/**
 * Extension-owned bridge templates.
 *
 * Edit this file to add/change flow steps. The Render backend never needs a
 * deploy for these changes: it only stores the single-message templates and
 * forwards each step.
 */
(() => {
  const steps = (...items) => items;
  const click = (label, wait = 10, optional = true) => ({
    action: "click", label, wait_seconds: wait, optional,
  });
  const send = (text, wait = 30, extra = {}) => ({
    action: "send", text, wait_seconds: wait, ...extra,
  });

  globalThis.BRIDGE_TEMPLATES = {
    "ig.nav": steps(
      click("Tasks", 10, true),
      click("Create Inst", 10, true),
      click("Start", 30, true),
    ),
    "ig.nav.EasyIncomeX0Bot": steps(
      click("Tasks ▸", 10, true),
      click("Instagram Tasks >", 10, true),
      click("Instagram 2fa (0.027 USDT)", 25, true),
    ),
    "ig.nav.PayGoeasy_bot": steps(
      click("Tasks", 10, true),
      click("Create Inst", 10, true),
      click("Start", 30, true),
    ),
    "ig.nav.Taskl1_bot": steps(
      click("📋 Tasks", 10, true),
      click("🍪 ($0.0350)", 12, true),
      click("🍪 Create Inst ($0.0200)", 12, true),
      click("▶️ Start", 30, true),
    ),
    "ig.nav.taskazk_bot": steps(
      click("📜 Terms of Use", 10, true),
      click("🎯 Tasks", 10, true),
      click("Create Inst (No 2FA) ($0.025)", 12, true),
      click("▶️ Start task", 30, true),
    ),
    "ig.emailCode": steps(click("Get code", 45, true)),
    "ig.extraEmailCode": steps(click("Get extra email code", 45, true)),
    "ig.confirm": steps(click("✅ Account registered", 30, true)),

    "fb.nav.cookies": steps(
      click("Tasks ▸", 8, true),
      click("Facebook Tasks", 8, true),
      click("Anymail/Number", 8, true),
      click("0 fnd cookies | 4.50 ৳", 25, true),
    ),
    "fb.nav.twofa": steps(
      click("Tasks ▸", 8, true),
      click("Facebook Tasks", 8, true),
      click("Anymail/Number", 8, true),
      click("0 fnd 2fa+cookies | 5.50 ৳", 25, true),
    ),
    "fb.sendUid": steps(click("Send UID", 25, false)),
    "fb.okDone": steps(click("Ok, done", 25, true)),

    "command.balance": { type: "text", msg: "💰 Balance", wait_seconds: 12 },
    "command.cancel": { type: "text", msg: "❌ Cancel", wait_seconds: 12 },
  };
})();
