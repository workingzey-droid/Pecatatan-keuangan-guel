const { test } = require("node:test");
const assert = require("node:assert/strict");
const F = require("../finance");
const t = [
  {
    id: "1",
    kind: "expense",
    amount: 15000,
    category: " Kopi ",
    wallet: "Tunai",
    transaction_date: "2026-12-02",
  },
  {
    id: "2",
    kind: "expense",
    amount: 10000,
    category: "kopi",
    wallet: "BCA",
    transaction_date: "2026-12-01",
  },
  {
    id: "3",
    kind: "saving",
    amount: 30000,
    category: "Liburan",
    wallet: "BCA",
    transaction_date: "2026-11-01",
  },
];
const transfers = [
  {
    id: "4",
    amount: 50000,
    source_wallet: "Tunai",
    destination_wallet: "BCA",
    transfer_date: "2026-12-03",
  },
];
const rows = F.ledger(t, transfers);
test("ledger includes transfers in date order without mutating input", () => {
  assert.deepEqual(
    rows.map((t) => t.id),
    ["4", "1", "2", "3"],
  );
  assert.equal(transfers[0].kind, undefined);
});
test("monthly categories combine case and spacing, exclude transfers and savings", () =>
  assert.deepEqual(F.categories(rows), [{ name: "Kopi", amount: 25000 }]));
test("search combines date, kind and text across both transfer wallets", () => {
  assert.deepEqual(
    F.find(rows, " BcA ", "transfer", "2026-12").map((t) => t.id),
    ["4"],
  );
  assert.equal(F.find(rows, "", "saving", "2026-12").length, 0);
  assert.equal(F.find(rows, "kopi", "", "").length, 2);
});
test("CSV preserves commas and quotes and neutralizes formulas", () => {
  const csv = F.csv([{ ...t[0], category: '=a,"b"' }]);
  assert.ok(csv.startsWith("\uFEFF"));
  assert.ok(csv.includes('"\'=a,""b"""'));
  assert.ok(csv.includes('"15000"'));
});
