// This bootstrap and the native bridge ship only in the APK. Remote HTML is
// inert text until the device has been unlocked, even on a cold start.
(async () => {
  const native = window.Capacitor.Plugins.GuelAndroid;
  await native.whenUnlocked();
  let failed = false;
  const onError = () => { failed = true; };
  window.addEventListener("error", onError);
  try {
    const response = await fetch("page.txt", { cache: "no-store" });
    if (!response.ok) throw Error();
    const page = new DOMParser().parseFromString(await response.text(), "text/html");
    const sources = [...page.scripts].map(node => {
      const src = node.getAttribute("src");
      node.remove();
      return src;
    });
    if (!sources[0]?.includes("@supabase/supabase-js") || !page.querySelector("#content")) throw Error();
    sources[0] = "vendor/supabase.js";
    sources.push("android.js");
    const styles = [...page.querySelectorAll('link[rel="stylesheet"]')].map(el => el.getAttribute("href"));
    if (!styles.length) throw Error();
    styles.push("android.css");

    function load(src, css = false) {
      if (!/^(?:vendor\/)?[\w.-]+\.(?:css|js)(?:\?[\w=-]+)?$/.test(src)) throw Error();
      return new Promise((resolve, reject) => {
        const node = document.createElement(css ? "link" : "script");
        node.onload = resolve;
        node.onerror = reject;
        if (css) {
          node.rel = "stylesheet";
          node.href = src;
        } else node.src = src;
        document.head.append(node);
      });
    }
    await Promise.all(styles.map(src => load(src, true)));
    document.body.replaceChildren(...page.body.childNodes);
    for (const src of sources) {
      await load(src);
      if (failed) throw Error();
    }
    if (!window.guelBack || !document.querySelector("#balanceButton")) throw Error();
    await native.webReady();
    window.dispatchEvent(new Event("guel:ready"));
  } catch {
    document.body.textContent = "Guel belum bisa dibuka. Tutup lalu coba lagi.";
    await native.webFailed();
  } finally {
    window.removeEventListener("error", onError);
  }
})();
