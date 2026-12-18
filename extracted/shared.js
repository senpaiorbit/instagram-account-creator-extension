/**
 * Shared content-script utilities.
 *
 * Loaded before content.js and facebook.js so both flows use the same DOM,
 * timing, input and log primitives instead of keeping near-identical copies.
 */
(() => {
  const U = {};

  U.sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  U.$ = (selector, root = document) => root.querySelector(selector);
  U.$$ = (selector, root = document) => Array.from(root.querySelectorAll(selector));

  U.visible = (element) => {
    if (!element) return false;
    const rect = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    return rect.width > 0 && rect.height > 0 && style.visibility !== "hidden" && style.display !== "none";
  };

  U.textOf = (element) =>
    String((element && element.innerText) || (element && element.textContent) || "")
      .replace(/\s+/g, " ")
      .trim();

  U.norm = (value) => U.textOf(value).toLowerCase();

  U.waitFor = async (probe, timeout = 20000, interval = 300) => {
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) {
      const value = probe();
      if (value) return value;
      await U.sleep(interval);
    }
    return null;
  };

  U.setInput = async (element, value) => {
    if (!element) return false;
    element.focus();
    const proto = element instanceof HTMLTextAreaElement
      ? HTMLTextAreaElement.prototype
      : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, "value");
    if (setter && setter.set) setter.set.call(element, value);
    else element.value = value;
    element.dispatchEvent(new Event("input", { bubbles: true }));
    element.dispatchEvent(new Event("change", { bubbles: true }));
    element.blur();
    await U.sleep(120);
    return true;
  };

  U.setSelect = async (element, value) => {
    if (!element) return false;
    element.value = value;
    element.dispatchEvent(new Event("input", { bubbles: true }));
    element.dispatchEvent(new Event("change", { bubbles: true }));
    await U.sleep(120);
    return true;
  };

  U.clickElement = async (element) => {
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
    await U.sleep(250);
    return true;
  };

  U.buttonByText = (pattern, root = document) =>
    U.$$("button, [role='button'], input[type='submit'], input[type='button'], a", root)
      .filter(U.visible)
      .find((element) => pattern.test(U.textOf(element) || element.value || "")) || null;

  U.createLogStore = (limit = 300) => {
    const lines = [];
    return {
      lines,
      push(line) {
        lines.push(line);
        if (lines.length > limit) lines.shift();
      },
      clear() {
        lines.length = 0;
      },
      text() {
        return lines.join("\n");
      },
    };
  };

  U.copyText = async (text) => {
    try {
      await navigator.clipboard.writeText(String(text || ""));
      return true;
    } catch (e) {
      try {
        const area = document.createElement("textarea");
        area.value = String(text || "");
        area.style.cssText = "position:fixed;left:-9999px;top:0";
        document.body.appendChild(area);
        area.select();
        const ok = document.execCommand("copy");
        area.remove();
        return ok;
      } catch (err) {
        return false;
      }
    }
  };

  window.IGShared = U;
})();
