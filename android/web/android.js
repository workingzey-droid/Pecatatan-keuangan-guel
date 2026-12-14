/* global $, transactions, transfers, Finance, page, currentPage, closeFab, glyph, notice, refresh */
(() => {
  const native = window.Capacitor.Plugins.GuelAndroid;
  const options = document.createElement("section");
  options.className = "device-options";
  options.innerHTML = `
    <h3>Perangkat ini</h3>
    <button id="phoneAlerts" class="device-option" type="button" role="switch"
        aria-checked="false" aria-labelledby="alertsLabel" aria-describedby="alertsInfo" disabled>
      ${glyph("bell")}
      <span><strong id="alertsLabel">Notifikasi HP</strong>
        <small id="alertsInfo">Android memeriksa transaksi baru secara berkala. Notifikasi bisa terlambat.</small></span>
    </button>
    <button id="showBalance" class="device-option" type="button" role="switch"
        aria-checked="false" aria-labelledby="widgetLabel" aria-describedby="widgetInfo" disabled>
      ${glyph("wallet-cards")}
      <span><strong id="widgetLabel">Tampilkan saldo di widget</strong>
        <small id="widgetInfo">Saldo terakhir akan terlihat di layar utama tanpa membuka Guel.</small></span>
    </button>
    <p id="deviceMessage" role="status" class="form-hint"></p>
    <div class="web-update">
      <div><strong>Live Update</strong>
        <small id="webInfo" role="status">Tampilan dan fitur web diperbarui otomatis.</small></div>
      <button type="button" class="secondary" id="webCheck">Cek sekarang</button>
    </div>`;
  $("#prefsDialog [type=submit]").before(options);
  const alerts = $("#phoneAlerts"), widget = $("#showBalance");
  const status = $("#deviceMessage");
  const checked = control => control.getAttribute("aria-checked") === "true";

  async function readSettings() {
    const settings = await native.settings();
    alerts.setAttribute("aria-checked", String(settings.alerts));
    widget.setAttribute("aria-checked", String(settings.visible));
    alerts.disabled = widget.disabled = false;
  }

  // Only share the formatted total with the widget after the owner opts in.
  function snapshot(visible) {
    const hasLedger = document.querySelector("#content[aria-busy=false]") &&
      !$("#message").textContent.startsWith("Gagal memuat");
    const newest = [...transactions, ...transfers].reduce((value, item) =>
      Math.max(value, Date.parse(item.created_at) || 0), 0);
    return native.snapshot({
      visible,
      newest,
      balance: hasLedger && (visible ?? checked(widget)) ? $("#balance").textContent : undefined,
    });
  }

  async function toggle(control) {
    control.disabled = true;
    status.textContent = "";
    const enabled = !checked(control);
    try {
      if (control === alerts) await native.setAlerts({ enabled });
      else await snapshot(enabled);
      control.setAttribute("aria-checked", String(enabled));
    } catch {
      status.textContent = control === alerts
        ? "Periksa izin notifikasi Guel di pengaturan HP."
        : "Widget belum bisa diperbarui. Coba lagi.";
    } finally {
      control.disabled = false;
    }
  }
  alerts.onclick = () => toggle(alerts);
  widget.onclick = () => toggle(widget);
  $("#preferences").addEventListener("click", () => {
    status.textContent = "";
    readSettings().catch(() => { status.textContent = "Pengaturan HP belum bisa dimuat."; });
  });

  // Stage quietly. Only swap at a new app launch, a safe return to Home,
  // or an explicit tap. Never reload while a transaction is being entered.
  const update = $("#webCheck");
  const info = $("#webInfo");
  const labels = {
    ready: "Siap dipakai saat Guel dibuka lagi.",
    current: "Guel sudah memakai tampilan terbaru.",
    apk: "Fitur baru membutuhkan APK terbaru dari GitHub Releases.",
    rollback: "Pembaruan bermasalah. Versi sebelumnya tetap digunakan.",
    offline: "Belum bisa terhubung. Versi ini tetap bisa dibuka.",
    busy: "Pemeriksaan lain sedang berlangsung.",
  };
  let staged = false, lastCheck = 0;
  async function checkWeb(manual = false) {
    if (staged || update.disabled || (!manual && Date.now() - lastCheck < 900000)) return;
    lastCheck = Date.now();
    update.disabled = true;
    info.textContent = "Memeriksa pembaruan…";
    try {
      const {status: result} = await native.checkWeb();
      staged = result === "ready";
      info.textContent = labels[result] || labels.offline;
      $("#preferences").classList.toggle("update-dot", staged || result === "apk");
      if (staged) update.textContent = "Terapkan sekarang";
    } catch {
      info.textContent = labels.offline;
    } finally {
      update.disabled = false;
    }
  }

  async function applyWeb(manual = false) {
    if (!staged || update.disabled || document.hidden) return;
    if (!manual && (currentPage !== "home" || document.querySelector("dialog[open], #fab[aria-busy=true], form [type=submit]:disabled")
        || !$("#fabMenu").inert)) return;
    update.disabled = true;
    document.body.inert = true;
    try {
      await native.applyWeb();
    } catch {
      document.body.inert = false;
      update.disabled = false;
      info.textContent = "Belum bisa diterapkan. Buka ulang Guel.";
    }
  }
  update.onclick = () => staged ? applyWeb(true) : checkWeb(true);
  window.addEventListener("guel:ready", () => {
    checkWeb();
    setInterval(() => { if (!document.hidden) checkWeb(); }, 900000);
  }, { once: true });
  window.addEventListener("online", () => checkWeb(true));

  // A notification can launch a cold process or bring an existing activity back.
  async function resume(returning = false) {
    await readSettings();
    const launch = await native.openInbox();
    if (launch.open) {
      closeFab();
      document.querySelector("dialog[open]")?.close();
      $("#notificationBell").click();
    } else if (returning) {
      if (staged) await applyWeb();
      else checkWeb();
    }
    if (document.querySelector("#content[aria-busy=false]")) await snapshot();
  }

  document.addEventListener("ledger-render", () => {
    // Let refresh finish setting aria-busy before taking the snapshot.
    setTimeout(() => {
      if (!document.hidden && !alerts.disabled) snapshot().catch(() => {});
    }, 0);
  });
  window.addEventListener("guel:resume", () => resume(true).catch(() => {}));
  window.addEventListener("online", () => refresh());
  resume().catch(() => { status.textContent = "Pengaturan HP belum bisa dimuat."; });

  $("#exportCsv").onclick = async () => {
    const button = $("#exportCsv");
    const month = $("#reportMonth").value;
    const rows = Finance.find(Finance.ledger(transactions, transfers), "", "", month);
    button.disabled = true;
    try {
      const result = await native.saveCsv({ month, csv: Finance.csv(rows) });
      if (result.saved) notice("Laporan tersimpan.");
    } catch {
      notice("Gagal menyimpan laporan. Pilih lokasi lain dan coba lagi.");
    } finally {
      button.disabled = false;
    }
  };

  window.guelBack = () => {
    const dialog = document.querySelector("dialog[open]");
    if (dialog) dialog.close();
    else if (!$("#fabMenu").inert) closeFab();
    else if (currentPage !== "home") page("home");
    else return false;
    return true;
  };
})();
