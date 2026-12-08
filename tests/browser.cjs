const { chromium } = require("playwright");
const assert = require("node:assert/strict");
(async () => {
  const b = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    args: ["--no-sandbox"],
  });
  const context = await b.newContext({
    viewport: { width: 1280, height: 900 },
    locale: "id-ID",
  });
  const p = await context.newPage(),
    errs = [];
  p.on("pageerror", (e) => errs.push(e.message));
  const stub = () => {
    const d = new Date(),
      day = new Date(d - d.getTimezoneOffset() * 60000)
        .toISOString()
        .slice(0, 10);
    const db = {
      transactions: [
        {
          id: "a",
          kind: "income",
          amount: 7500000,
          category: "Gaji",
          transaction_date: day,
          wallet: "BCA",
        },
        {
          id: "b",
          kind: "expense",
          amount: 280000,
          category: "Belanja",
          transaction_date: day,
          wallet: "Tunai",
        },
        {
          id: "c",
          kind: "saving",
          amount: 500000,
          category: "Setoran",
          transaction_date: day,
          wallet: "BCA",
          goal_id: "g",
        },
      ],
      goals: [{ id: "g", name: "Liburan bersama", target: 4000000 }],
      wallets: [
        { name: "BCA", kind: "bank" },
        { name: "Tunai", kind: "cash" },
      ],
      wallet_transfers: [],
    };
    window.supabase = {
      createClient: () => ({
        from(table) {
          const chain = {
            select: () => chain,
            eq: () => chain,
            order: () => chain,
            range: async () => ({ data: db[table] }),
            upsert: async (item) => {
              db[table].push(item);
              return { error: null };
            },
          };
          return chain;
        },
      }),
    };
  };
  await p.route("https://cdn.jsdelivr.net/**", (r) =>
    r.fulfill({
      contentType: "text/javascript",
      body: "(" + stub.toString() + ")()",
    }),
  );
  await p.goto(process.env.TEST_URL || "http://127.0.0.1:8000");
  await p.waitForSelector("#incomeTrend i");
  await p.waitForTimeout(650);
  if (process.env.PREVIEW_DIR)
    await p.screenshot({ path: process.env.PREVIEW_DIR + "/desktop.png" });
  const nav = async (name) =>
    p.locator('nav [data-page="' + name + '"]').click();
  for (const width of [320, 390, 768, 821, 1024, 1280]) {
    await p.setViewportSize({ width, height: 850 });
    for (const page of ["home", "history", "savings", "wallets", "reports"]) {
      await nav(page);
      const overflow = await p.evaluate(
        () => document.documentElement.scrollWidth > innerWidth,
      );
      assert.equal(
        overflow,
        false,
        "horizontal overflow " + width + " " + page,
      );
    }
  }
  await p.locator("#addBudget").click();
  await p.locator("#budgetForm [name=category]").fill("Belanja");
  await p.locator("#budgetForm [name=limit]").fill("300000");
  await p.locator("#budgetForm [type=submit]").click();
  assert.match(await p.locator("#budgetList").innerText(), /20.000/);
  let downloading = p.waitForEvent("download");
  await p.locator("#exportCsv").click();
  assert.match((await downloading).suggestedFilename(), /^Guel-/);
  await p.locator("#preferences").click();
  await p.locator("#houseName").fill("Nama contoh");
  await p.locator("#accent").selectOption("plum");
  await p.locator("#density").selectOption("compact");
  await p.locator("#motion").selectOption("off");
  await p.locator("#prefsDialog [type=submit]").click();
  await p.reload();
  assert.equal(await p.locator("html").getAttribute("data-accent"), "plum");
  assert.match(await p.locator("#pageDesc").innerText(), /Nama contoh/);
  await nav("reports");
  await p.locator("[data-budget]").click();
  await p.locator("#budgetForm [name=limit]").fill("400000");
  await p.locator("#budgetForm [type=submit]").click();
  assert.match(await p.locator("#budgetList").innerText(), /120.000/);
  await nav("history");
  await p.locator("#searchTab").click();
  await p.locator("#query").fill("gaji");
  assert.match(await p.locator("#searchCount").innerText(), /^1 transaksi/);
  await p.locator("#matches button").click();
  assert.equal(
    await p.locator("#transactionForm [name=amount]").inputValue(),
    "7500000",
  );
  await p.keyboard.press("Escape");
  await p.locator("#dailyTab").click();
  await p.locator("#historyDateButton").click();
  await p.locator("#historyToday").click();
  await nav("wallets");
  await p.locator("#newTransfer").click();
  await p.keyboard.press("Escape");
  await p.locator("#newWallet").click();
  await p.keyboard.press("Escape");
  await nav("savings");
  await p.locator("#newGoal").click();
  await p.keyboard.press("Escape");
  await p.locator("#withdrawSavings").click();
  await p.keyboard.press("Escape");
  await nav("home");
  await p.locator("#monthButton").click();
  await p.locator("#monthGrid button").first().click();
  await p.locator("#balanceButton").click();
  await p.locator("#balanceClose").click();
  await p.setViewportSize({ width: 390, height: 844 });
  await p.locator("#fab").click();
  await p.locator("[data-new-kind=expense]").click();
  await p.locator("#transactionForm [name=amount]").fill("20000");
  await p.locator("#transactionForm [name=category]").fill("Uji");
  await p.locator("#transactionForm [name=wallet]").selectOption("Tunai");
  await p.locator("#transactionForm [type=submit]").click();
  await p.waitForSelector("#transactionDialog", { state: "hidden" });
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.waitForTimeout(600);
  if (process.env.PREVIEW_DIR)
    await p.screenshot({ path: process.env.PREVIEW_DIR + "/mobile.png" });
  assert.deepEqual(errs, []);
  console.log(
    "Browser checks passed: 5 pages × 6 widths, dialogs, edit/search, CSV, budgets, preferences, mocked save.",
  );
  await b.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
