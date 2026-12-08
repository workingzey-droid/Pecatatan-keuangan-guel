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
  for (const id of ["accent", "density", "motion"]) {
    const control = $("#" + id);
    if ([...control.options].some((o) => o.value === prefs?.[id]))
      control.value = prefs[id];
    document.documentElement.dataset[id] = control.value;
    control.onchange = () => {
      document.documentElement.dataset[id] = control.value;
      write("preferences", { ...read("preferences", {}), [id]: control.value });
    };
  }
  const house = $("#houseName");
  function displayHouse() {
    const name = house.value.trim() || "Kayla & Ajay";
    if (!$("#home").hidden)
      $("#pageDesc").textContent = "Keuangan " + name + " dalam satu tampilan.";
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
          "</small><strong>" +
          money(n) +
          "</strong></div>",
      )
      .join("");
    $("#breakdown").innerHTML =
      categories
        .map(
          (c) =>
            '<div class="report-row"><div class="rowhead"><strong>' +
            esc(c.name) +
            "</strong><span>" +
            money(c.amount) +
            "</span></div>" +
            meter((100 * c.amount) / sum.expense) +
            "</div>",
        )
        .join("") || empty("Belum ada pengeluaran pada periode ini.");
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
            "</strong><small>Ubah ↗</small></span><span>" +
            money(spend) +
            " dari " +
            money(b.limit) +
            "</span>" +
            meter((100 * spend) / b.limit) +
            "<small>" +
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
      period() +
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
        .map((t) => {
          const label = t.category || Finance.kinds[t.kind],
            detail =
              t.kind === "transfer"
                ? t.source_wallet + " → " + t.destination_wallet
                : t.wallet;
          const info =
            '<div class="row-main"><span class="row-badge" aria-hidden="true">' +
            kindIcon(t.kind) +
            '</span><div class="row-body"><div class="rowhead"><strong>' +
            esc(label) +
            "</strong><strong>" +
            money(Number(t.amount)) +
            "</strong></div><p>" +
            esc(
              [t.transaction_date, Finance.kinds[t.kind], detail].join(" · "),
            ) +
            "</p></div></div>";
          return (
            '<div class="row row--' +
            esc(t.kind) +
            '">' +
            (t.kind === "transfer"
              ? info
              : '<button type="button" data-id="' +
                esc(t.id) +
                '">' +
                info +
                "</button>") +
            "</div>"
          );
        })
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
  function refreshStudio() {
    rows = Finance.ledger(transactions, transfers);
    report();
    search();
  }
  document.addEventListener("ledger-render", refreshStudio);
  refreshStudio();
})();
