// The OS lock must succeed before any financial data is requested.
(async () => {
  const scripts = document.currentScript.dataset.scripts.split(" ");
  await window.Capacitor.Plugins.GuelAndroid.whenUnlocked();
  for (const src of scripts) {
    await new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.onload = resolve;
      script.onerror = reject;
      script.src = src;
      document.body.appendChild(script);
    });
  }
})().catch(() => {
  document.querySelector("#message").textContent = "Guel belum bisa dibuka. Tutup lalu coba lagi.";
});
