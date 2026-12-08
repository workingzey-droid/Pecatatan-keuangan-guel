// Pure calculations shared by the browser and the test suite.
const Finance = (() => {
  const norm = (s) =>
    String(s || "")
      .trim()
      .toLocaleLowerCase("id-ID");
  const kinds = {
    income: "Pemasukan",
    expense: "Pengeluaran",
    saving: "Setoran tabungan",
    saving_withdrawal: "Penarikan tabungan",
    transfer: "Transfer",
  };
  function ledger(transactions, transfers) {
    return [
      ...transactions,
      ...transfers.map((t) => ({
        ...t,
        kind: "transfer",
        transaction_date: t.transfer_date,
      })),
    ].sort(
      (a, b) =>
        b.transaction_date.localeCompare(a.transaction_date) ||
        (b.created_at || "").localeCompare(a.created_at || "") ||
        b.id.localeCompare(a.id),
    );
  }
  function find(rows, query, kind, month) {
    const q = norm(query);
    return rows.filter(
      (t) =>
        (!month || t.transaction_date.startsWith(month)) &&
        (!kind || kind === t.kind) &&
        [
          t.category,
          t.wallet,
          t.source_wallet,
          t.destination_wallet,
          t.transaction_date,
          kinds[t.kind],
          t.amount,
        ].some((v) => norm(v).includes(q)),
    );
  }
  function categories(rows) {
    const groups = new Map();
    for (const r of rows.filter((t) => t.kind === "expense")) {
      const k = norm(r.category),
        g = groups.get(k) || { name: r.category.trim(), amount: 0 };
      g.amount += Number(r.amount);
      groups.set(k, g);
    }
    return [...groups.values()].sort((a, b) => b.amount - a.amount);
  }
  function csv(rows) {
    const cell = (v) => {
      let s = String(v ?? "");
      if (/^\s*[=+@-]|^[\t\r\n]/.test(s)) s = "'" + s;
      return '"' + s.replace(/"/g, '""') + '"';
    };
    const records = rows.map((t) => [
      t.transaction_date,
      kinds[t.kind],
      t.category,
      t.wallet || t.source_wallet,
      t.destination_wallet,
      Number(t.amount),
    ]);
    return (
      "\uFEFF" +
      [
        [
          "Tanggal",
          "Jenis",
          "Kategori",
          "Dompet",
          "Dompet tujuan",
          "Nominal (Rp)",
        ],
        ...records,
      ]
        .map((row) => row.map(cell).join(","))
        .join("\r\n")
    );
  }
  return { norm, kinds, ledger, find, categories, csv };
})();
if (typeof module !== "undefined") module.exports = Finance;
