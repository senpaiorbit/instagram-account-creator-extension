/* Instagram Account Creator — tiny loader v1.54.0
 * Paste this into the browser DevTools Console, then choose the downloaded
 * instagram_account_creator_browser.standalone.js file when prompted.
 */
(() => {
  if (window.__igbFileLoaderInstalled) return;
  window.__igbFileLoaderInstalled = true;

  const button = document.createElement("button");
  button.type = "button";
  button.textContent = "Load IG Creator";
  button.style.cssText =
    "all:initial;position:fixed;left:14px;bottom:14px;z-index:2147483647;" +
    "padding:10px 14px;border-radius:10px;background:#111827;color:#fff;" +
    "font:600 13px/1 sans-serif;cursor:pointer;box-shadow:0 8px 30px rgba(0,0,0,.45);";

  button.addEventListener("click", () => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".js,text/javascript,application/javascript";
    input.addEventListener("change", async () => {
      const file = input.files && input.files[0];
      if (!file) return;
      button.textContent = "Loading…";
      button.disabled = true;
      try {
        const text = await file.text();
        const url = URL.createObjectURL(new Blob([text], { type: "text/javascript" }));
        const script = document.createElement("script");
        script.src = url;
        script.onload = () => {
          URL.revokeObjectURL(url);
          button.remove();
        };
        script.onerror = () => {
          URL.revokeObjectURL(url);
          button.textContent = "Load IG Creator";
          button.disabled = false;
          alert("Could not execute the file.");
        };
        document.documentElement.appendChild(script);
      } catch (error) {
        button.textContent = "Load IG Creator";
        button.disabled = false;
        console.error("[IG browser script] file load failed", error);
        alert("Could not load the file: " + error.message);
      }
    });
    input.click();
  });

  document.documentElement.appendChild(button);
})();
