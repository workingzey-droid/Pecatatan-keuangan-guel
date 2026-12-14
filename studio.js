// Device preferences and optional personal budgets do not change the shared ledger.
(() => {
  const key = (name) => "guel:" + household + ":" + name;
  const read = (name, fallback) => {
    try {
      return JSON.parse(localStorage.getItem(key(name))) ?? fallback;
    } catch {
      return fallback;
    }
  };
  const write = (name, value) => {
    try {
      localStorage.setItem(key(name), JSON.stringify(value));
      return true;
    } catch {
      notice(
        "Browser tidak dapat menyimpan pengaturan ini. Periksa ruang atau izin penyimpanan.",
      );
      return false;
    }
  };
  const prefs = read("preferences", {});
  for (const id of ["accent", "density", "motion", "depth"]) {
    const control = $("#" + id);
    if ([...control.options].some((o) => o.value === prefs?.[id]))
      control.value = prefs[id];
    document.documentElement.dataset[id] = control.value;
    control.onchange = () => {
      document.documentElement.dataset[id] = control.value;
      write("preferences", { ...read("preferences", {}), [id]: control.value });
    };
  }
  // Depth runs only on input. No sensors, render loop or layout reads while idle.
  const card = $("#balanceButton");
  const motion = matchMedia("(prefers-reduced-motion: reduce)");
  let frame = 0, x = 0, y = 0;
  function paint() {
    frame = 0;
    const scroll = Math.min(1, Math.max(0, window.scrollY / 350));
    card.style.setProperty("--x", x.toFixed(3));
    card.style.setProperty("--y", y.toFixed(3));
    card.style.setProperty("--scroll", scroll.toFixed(3));
  }
  function schedule() {
    if (!frame && !$("#home").hidden && scrollY < 800) frame = requestAnimationFrame(paint);
  }
  function reset() {
    x = y = 0;
    schedule();
  }
  function tilt(event) {
    if (!event.isPrimary) return;
    const box = card.getBoundingClientRect();
    const ratio = (v, len) => Math.min(1, Math.max(-1, 2 * v / len - 1));
    x = ratio(event.clientX - box.left, box.width);
    y = ratio(event.clientY - box.top, box.height);
    schedule();
  }
  function enableDepth() {
    const enabled = !motion.matches && $("#motion").value !== "off" && $("#depth").value === "3d";
    const listen = enabled ? "addEventListener" : "removeEventListener";
    for (const type of ["pointerdown", "pointermove"]) card[listen](type, tilt);
    for (const type of ["pointerleave", "pointercancel", "pointerup", "blur"]) card[listen](type, reset);
    window[listen]("scroll", schedule, { passive: true });
    document[listen]("page-change", reset);
    if (enabled) reset();
    else {
      cancelAnimationFrame(frame);
      frame = x = y = 0;
      for (const key of ["--scroll", "--x", "--y"]) card.style.removeProperty(key);
    }
  }
  motion.addEventListener("change", enableDepth);
  $("#motion").addEventListener("change", enableDepth);
  $("#depth").addEventListener("change", enableDepth);
  enableDepth();

  const house = $("#houseName");
  function displayHouse() {
    const name = house.value.trim() || "Kayla & Ajay";
    if (!$("#home").hidden)
      $("#pageDesc").textContent = name;
  }
  house.value = typeof prefs?.houseName === "string" ? prefs.houseName : "";
  displayHouse();
  house.oninput = displayHouse;
  house.onchange = () =>
    write("preferences", {
      ...read("preferences", {}),
      houseName: house.value.trim(),
    });
  document.addEventListener("page-change", displayHouse);
  $("#preferences").onclick = () => $("#prefsDialog").showModal();

  $("#reportMonth").value = today().slice(0, 7);
  let rows = [],
    cap = 40,
    editingBudget = null,
    budgets = [];
  const syncBudgets = () => {
    const data = read("budgets", []);
    budgets = Array.isArray(data)
      ? data.filter(
          (b) =>
            typeof b?.name === "string" &&
            Number.isFinite(b.limit) &&
            b.limit > 0 &&
            /^\d{4}-\d{2}$/.test(b.month),
        )
      : [];
  };
  syncBudgets();
  const period = () => $("#reportMonth").value;
  const empty = (text) => '<p class="empty">' + esc(text) + "</p>";
  const meter = (percent) =>
    '<div class="progress" aria-hidden="true"><i style="width:' +
    Math.max(0, Math.min(100, percent)) +
    '%"></i></div>';
  function report() {
    const month = period(),
      set = Finance.find(rows, "", "", month);
    const sum = totals(set),
      categories = Finance.categories(set),
      plan = budgets.filter((b) => b.month === month);
    const stats = [
      ["Pemasukan", sum.income],
      ["Pengeluaran", sum.expense],
      ["Selisih masuk–keluar", sum.income - sum.expense],
      ["Tabungan bersih", sum.saving - sum.withdrawal],
    ];
    $("#metrics").innerHTML = stats
      .map(
        ([label, n]) =>
          "<div><small>" +
          label +
          `</small><strong class="${moneyWidth(n)}">` +
          money(n) +
          "</strong></div>",
      )
      .join("");
    const tone = (i) => i < 5 ? `var(--segment-${i})` : `hsl(${i * 137.5} 35% 58%)`;
    $("#spendBar").innerHTML = categories.map((c, i) =>
      `<i style="flex:${c.amount};background:${tone(i)}"></i>`
    ).join("");
    $("#breakdown").innerHTML = categories.map((c, i) =>
      `<div class="report-row category-row">
        <i style="background:${tone(i)}"></i><strong>${esc(c.name)}</strong>
        <small>${(c.amount / sum.expense * 100).toLocaleString('id-ID',{maximumFractionDigits:1})}%</small>
        <span class="${moneyWidth(c.amount)}">${money(c.amount)}</span>
      </div>`
    ).join("") || empty("Belum ada pengeluaran pada periode ini.");
    $("#budgetList").innerHTML =
      plan
        .map((b) => {
          const spend =
            categories.find(
              (c) => Finance.norm(c.name) === Finance.norm(b.name),
            )?.amount || 0;
          return (
            '<button class="budget-item report-row" type="button" data-budget="' +
            esc(b.name) +
            '"><span class="rowhead"><strong>' +
            esc(b.name) +
            '</strong><small>Ubah</small></span><span>' +
            money(spend) +
            " dari " +
            money(b.limit) +
            "</span>" +
            meter((100 * spend) / b.limit) +
            (spend > b.limit ? '<small class="over">' : '<small>') +
            (spend > b.limit
              ? "Melebihi batas " + money(spend - b.limit)
              : "Sisa " + money(b.limit - spend)) +
            "</small></button>"
          );
        })
        .join("") || empty("Belum ada batas anggaran bulan ini.");
    $("#exportCsv").disabled = !set.length;
  }
  $("#reportMonth").onchange = () => {
    if (!period()) $("#reportMonth").value = today().slice(0, 7);
    report();
  };
  $("#exportCsv").onclick = () => {
    const url = URL.createObjectURL(
      new Blob([Finance.csv(Finance.find(rows, "", "", period()))], {
        type: "text/csv;charset=utf-8",
      }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = "Guel-" + period() + ".csv";
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  };

  function openBudget(name = null) {
    syncBudgets();
    editingBudget = name;
    const f = $("#budgetForm"),
      b = budgets.find((v) => v.month === period() && v.name === name);
    f.reset();
    f.querySelector(".dialogMessage").textContent = "";
    f.elements.category.value = b?.name || "";
    f.elements.limit.value = b?.limit || "";
    $("#removeBudget").hidden = !b;
    $("#categoryList").innerHTML = Finance.categories(rows)
      .map((c) => '<option value="' + esc(c.name) + '"></option>')
      .join("");
    $("#budgetPeriod").textContent =
      "Batas untuk " +
      monthNames[Number(period().slice(-2)) - 1] + " " + period().slice(0,4) +
      ". Gunakan kategori yang sama dengan transaksi.";
    $("#budgetDialog").showModal();
  }
  $("#addBudget").onclick = () => openBudget();
  $("#budgetList").onclick = (e) => {
    const item = e.target.closest("[data-budget]");
    if (item) openBudget(item.dataset.budget);
  };
  function saveBudget(remove) {
    syncBudgets();
    const next = budgets.filter(
      (b) => !(b.month === period() && b.name === editingBudget),
    );
    if (!remove) {
      const f = $("#budgetForm"),
        name = f.elements.category.value.trim();
      if (
        !name ||
        next.some(
          (b) =>
            b.month === period() && Finance.norm(b.name) === Finance.norm(name),
        )
      ) {
        notice("Isi nama kategori yang belum memiliki anggaran bulan ini.");
        return;
      }
      next.push({
        name,
        month: period(),
        limit: Number(f.elements.limit.value),
      });
    }
    if (write("budgets", next)) {
      budgets = next;
      report();
      $("#budgetDialog").close();
      notice(
        remove ? "Anggaran dihapus." : "Anggaran tersimpan di browser ini.",
      );
    }
  }
  $("#budgetForm").onsubmit = (e) => {
    e.preventDefault();
    saveBudget(false);
  };
  $("#removeBudget").onclick = () => {
    if (confirm("Hapus batas anggaran kategori ini?")) saveBudget(true);
  };
  window.addEventListener("storage", (e) => {
    if (e.key === key("budgets") || !e.key) {
      syncBudgets();
      report();
    }
  });

  for (const [k, label] of Object.entries(Finance.kinds))
    $("#filterKind").add(new Option(label, k));
  function search() {
    if ($("#searchLog").hidden) return;
    const set = Finance.find(
      rows,
      $("#query").value,
      $("#filterKind").value,
      $("#filterMonth").value,
    );
    $("#searchCount").textContent = set.length + " transaksi ditemukan";
    $("#matches").innerHTML =
      set
        .slice(0, cap)
        .map(t => transactionRow(t, true))
        .join("") || empty("Tidak ada transaksi yang cocok.");
    $("#moreMatches").hidden = cap >= set.length;
  }
  $("#matches").onclick = $("#transactions").onclick;
  for (const id of ["query", "filterKind", "filterMonth"])
    $("#" + id).oninput = () => {
      cap = 40;
      search();
    };
  $("#moreMatches").onclick = () => {
    cap += 40;
    search();
  };
  function mode(all) {
    $("#dailyLog").hidden = all;
    $("#searchLog").hidden = !all;
    $("#dailyTab").setAttribute("aria-pressed", String(!all));
    $("#searchTab").setAttribute("aria-pressed", String(all));
    search();
  }
  $("#dailyTab").onclick = () => mode(false);
  $("#searchTab").onclick = () => mode(true);
  function refreshStudio(event) {
    rows = event?.detail ?? Finance.ledger(transactions, transfers);
    report();
    search();
  }
  document.addEventListener("ledger-render", refreshStudio);
  refreshStudio();
})();
