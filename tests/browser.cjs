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
    window.exampleLedger = db;
    window.supabase = {
      createClient: () => ({
        from(table) {
          const chain = {
            select: () => chain,
            eq: () => chain,
            order: () => chain,
            range: async () => ({ data: structuredClone(db[table]) }),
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
  const fonts = await p.evaluate(async () => {
    await document.fonts.ready;
    return Array.from(document.fonts, face =>
      [face.family.replaceAll('"', ""), face.weight, face.style, face.status].join(" "),
    ).sort();
  });
  assert.deepEqual(fonts, [
    "DM Sans 700 normal loaded",
    "Instrument Serif 400 italic loaded",
    "Manrope 400 normal loaded",
    "Manrope 600 normal loaded",
  ]);
  await p.waitForTimeout(650);
  assert.equal(await p.locator("#content").getAttribute("aria-busy"), "false");
  assert.match(await p.locator("#netAmount").innerText(), /7.220.000/);
  assert.equal(await p.locator(".goal-ring").getAttribute("aria-valuenow"), "13");
  assert.equal(await p.locator("#recent [data-id]").count(), 3);
  assert.equal(await p.locator(".week-day[data-has-entries=true]").count(), 1);
  assert.match(await p.locator("#walletCash").textContent(), /6.720.000/);
  assert.match(await p.locator(".category-row small").textContent(), /100%/);
  assert.ok(await p.locator("#balanceButton .hero-photo").evaluate(image =>
    image.complete && image.naturalWidth > 0 && getComputedStyle(image).objectFit === "cover",
  ));
  assert.equal(await p.locator(".brand-mark use").getAttribute("href"), "assets/lucide.svg#origami");
  const assertIcons = async () => {
    const broken = await p.locator("svg.glyph:visible").evaluateAll(icons =>
      icons.filter(icon => {
        const ref = icon.querySelector("use");
        return !ref?.getAttribute("href").startsWith("assets/lucide.svg#") ||
          ref.getBBox().width === 0;
      }).map(icon => icon.outerHTML),
    );
    assert.deepEqual(broken, []);
  };
  if (process.env.PREVIEW_DIR)
    await p.screenshot({ path: process.env.PREVIEW_DIR + "/desktop.png" });
  const nav = async (name) =>
    p.locator('nav [data-page="' + name + '"]').click();
  for (const width of [320, 390, 768, 821, 920, 921, 1024, 1280]) {
    await p.setViewportSize({ width, height: 850 });
    for (const page of ["home", "history", "savings", "wallets", "reports"]) {
      await nav(page);
      if (width === 390) await assertIcons();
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
  // The moving highlight follows the visible page, including after rapid taps.
  await p.setViewportSize({ width: 390, height: 844 });
  const fab = p.locator("#fab");
  const menu = p.locator("#fabMenu");
  await p.evaluate(() => {
    for (const name of ["savings", "home", "wallets"])
      document.querySelector('nav [data-page="' + name + '"]').click();
  });
  assert.equal(await p.locator("nav [aria-current=page]").getAttribute("data-page"), "wallets");
  assert.equal(await p.locator("#content > section:visible").count(), 1);
  await p.waitForFunction(() => {
    const dock = document.querySelector("nav");
    const pill = getComputedStyle(dock, "::before");
    const x = new DOMMatrixReadOnly(pill.transform).m41 + parseFloat(pill.left);
    return Math.abs(x - dock.querySelector("[aria-current=page]").offsetLeft) < 1;
  });
  assert.ok(await p.locator(".add-icon use").evaluateAll(
    els => els.length >= 6 && els.every(el => el.getAttribute("href") === "assets/lucide.svg#plus"),
  ));
  assert.equal(await p.locator("#wallets").evaluate(el => getComputedStyle(el).animationName), "arrive");
  await fab.click();
  await assertIcons();
  assert.equal(await menu.evaluate(el => el.inert), false);
  assert.equal(await p.locator(":focus").getAttribute("data-new-kind"), "income");
  await p.keyboard.press("Escape");
  assert.equal(await fab.getAttribute("aria-expanded"), "false");
  assert.ok(await fab.evaluate(el => document.activeElement === el));

  // Reopening during exit must not leave a transparent, unusable menu.
  await fab.evaluate(el => { el.click(); el.click(); el.click(); });
  await nav("reports");
  assert.equal(await menu.evaluate(el => el.inert), true);
  await p.emulateMedia({ reducedMotion: "reduce" });
  await nav("history");
  assert.equal(await p.locator("#history").evaluate(el => getComputedStyle(el).animationName), "none");
  assert.equal(await p.locator("nav").evaluate(el => getComputedStyle(el, "::before").transitionDuration), "0s");
  await p.emulateMedia({ reducedMotion: "no-preference" });
  await nav("reports");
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
  assert.equal(await p.locator("html").getAttribute("data-motion"), "off");
  assert.equal(await p.locator("nav").evaluate(el => getComputedStyle(el, "::before").transitionDuration), "0s");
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
  await assertIcons();
  await p.locator("#historyToday").click();
  await nav("wallets");
  await p.locator("#newTransfer").click();
  await p.keyboard.press("Escape");
  await p.locator("#newWallet").click();
  await p.keyboard.press("Escape");
  await nav("savings");
  await p.locator("#newGoal").click();
  await p.keyboard.press("Escape");
  await p.locator("#depositSavings").click();
  await p.waitForSelector("#transactionDialog[open]");
  assert.equal(await p.locator("#transactionForm [name=kind]").inputValue(), "saving");
  assert.ok(await p.locator("#goalField").isVisible());
  await p.keyboard.press("Escape");
  await p.locator("#withdrawSavings").click();
  await p.keyboard.press("Escape");
  await nav("home");
  await p.locator("#monthButton").click();
  await assertIcons();
  await p.locator("#monthGrid button").first().click();
  assert.equal(await p.locator("#monthButton use").getAttribute("href"), "assets/lucide.svg#chevron-down");
  await p.locator("#balanceButton").click();
  await assertIcons();
  for (const selector of ["#walletList", "#balanceWalletList"]) {
    const links = await p.locator(selector + " .wallet-icon use").evaluateAll(
      icons => icons.map(icon => icon.getAttribute("href").split("#")[1]),
    );
    assert.deepEqual(links.slice(0, 2), ["landmark", "banknote"]);
  }
  await p.locator("#balanceClose").click();
  await p.setViewportSize({ width: 390, height: 844 });
  await p.locator("#fab").click();
  await p.locator("[data-new-kind=expense]").click();
  assert.equal(await p.locator("#recentCategories option").first().getAttribute("value"), "Belanja");
  await p.locator("#transactionForm [name=amount]").fill("20000");
  await p.locator("#transactionForm [name=category]").fill("Uji");
  await p.locator("#transactionForm [name=wallet]").selectOption("Tunai");
  await p.locator("#transactionForm [type=submit]").click();
  await p.waitForSelector("#transactionDialog", { state: "hidden" });
  await p.waitForFunction(() => document.querySelector("#balance").textContent.includes("6.700.000"));
  assert.equal(await p.locator("#recent [data-id]").count(), 4);
  await p.evaluate(() => localStorage.clear());
  await p.reload();
  await p.waitForTimeout(600);
  if (process.env.PREVIEW_DIR)
    await p.screenshot({ path: process.env.PREVIEW_DIR + "/mobile.png" });
  if (process.env.PREVIEW_DIR) {
    await p.locator("#preferences").click();
    await p.locator("#accent").selectOption("plum");
    await p.locator("#prefsDialog [type=submit]").click();
    await fab.click();
    await p.waitForTimeout(360);
    await p.screenshot({ path: process.env.PREVIEW_DIR + "/dock-mobile.png" });
  }
  // Narrow touch screens must also accommodate empty and very long entries.
  await p.setViewportSize({ width: 320, height: 640 });
  await p.emulateMedia({ reducedMotion: "reduce" });
  await p.evaluate(async () => {
    const db = window.exampleLedger;
    db.transactions[1].amount = 9000000000000;
    db.transactions[1].category = "x".repeat(80);
    db.wallets[0].name = "y".repeat(80);
    db.goals[0].name = "z".repeat(80);
    await refresh();
  });
  for (const name of ["home", "history", "savings", "wallets", "reports"]) {
    await nav(name);
    assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), 320, name);
  }
  await p.evaluate(async () => {
    for (const values of Object.values(window.exampleLedger)) values.length = 0;
    await refresh();
  });
  await nav("home");
  assert.equal(await p.locator("#home .empty").count(), 2);
  assert.ok(await p.locator("#exportCsv").isDisabled());
  assert.deepEqual(errs, []);
  console.log(
    "Browser checks passed: 5 pages × 8 widths, dialogs, edit/search, CSV, budgets, preferences, mocked save.",
  );
  await b.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
