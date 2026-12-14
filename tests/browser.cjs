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
    Object.assign(db, JSON.parse(sessionStorage.getItem("testLedger") || "{}"));
    window.exampleLedger = db;
    window.supabase = {
      createClient: () => ({
        from(table) {
          const chain = {
            select: () => chain,
            eq: () => chain,
            order: () => chain,
            range: async () => window.failRead
              ? { error: { message: "Simulated read failure" } }
              : { data: structuredClone(db[table]) },
            delete: () => ({
              eq: (field, id) => ({
                eq: (scope, household) => {
                  db[table] = db[table].filter(row => row[field] !== id || row[scope] !== household);
                  return { error: null };
                },
              }),
            }),
            upsert: async (item) => {
              if (window.failWrite) return { error: { message: "Simulated write failure" } };
              const old = db[table].find(row => row.id === item.id);
              if (old) Object.assign(old, item);
              else db[table].push({ ...item, created_at: new Date().toISOString() });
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
  assert.equal(await p.locator(".brand-mark use").getAttribute("href"), "assets/lucide.svg?v=6#origami");
  const scene = p.locator(".scene");
  assert.ok(await scene.isVisible());
  await p.waitForFunction(() => [...document.querySelectorAll(".scene img")].every(el => el.naturalWidth));
  await p.locator("#balanceButton").hover({position:{x:65,y:90}});
  await p.waitForFunction(() => parseFloat(document.querySelector("#balanceButton").style.getPropertyValue("--x")) < -.4);
  await p.mouse.move(2, 2);
  await p.click("#preferences");
  await p.selectOption("#depth", "photo");
  assert.ok(await scene.isHidden());
  await p.selectOption("#depth", "3d");
  await p.click("#prefsDialog [type=submit]");
  await p.waitForSelector("#prefsDialog", {state:"hidden"});
  const assertIcons = async () => {
    // External SVG <use> resolves on the frame following a page swap.
    await p.waitForFunction(() => Array.from(document.querySelectorAll("svg.glyph"))
      .filter(el => el.checkVisibility()).every(el => el.querySelector("use")?.getBBox().width > 0), null, { timeout: 2000 });
    const broken = await p.locator("svg.glyph:visible").evaluateAll(icons =>
      icons.filter(icon => {
        const ref = icon.querySelector("use");
        return !ref?.getAttribute("href").startsWith("assets/lucide.svg?v=6#") ||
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
    const controls = p.locator("nav [data-page], #fab, #preferences");
    const icons = await controls.evaluateAll(buttons => buttons.map(button => {
      const box = button.getBoundingClientRect();
      const icon = button.querySelector("svg").getBoundingClientRect();
      return {
        name: button.getAttribute("aria-label"),
        text: button.innerText.trim(),
        touch: box.width >= 44 && box.height >= 44,
        y: icon.y + icon.height / 2,
        centered: Math.abs(icon.x + icon.width / 2 - box.x - box.width / 2) < 1,
      };
    }));
    assert.deepEqual(icons.map(icon => icon.name), [
      "Beranda", "Riwayat", "Catat transaksi", "Tabungan", "Dompet", "Laporan", "Tampilan",
    ]);
    assert.ok(icons.every(icon => !icon.text && icon.touch && icon.centered), "icon layout " + width);
    assert.ok(icons.slice(0, 6).every(icon => Math.abs(icon.y - icons[2].y) < 1), "FAB alignment " + width);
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
    els => els.length >= 6 && els.every(el => el.getAttribute("href") === "assets/lucide.svg?v=6#plus"),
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
  assert.equal(await p.locator(".crane").evaluate(el => getComputedStyle(el).animationName), "none");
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
  assert.equal(await p.locator("#monthButton use").getAttribute("href"), "assets/lucide.svg?v=6#chevron-down");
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
  const bell = p.locator("#notificationBell");
  const badge = p.locator("#unreadCount");
  const alerts = p.locator("#notificationList .inbox-row");
  const toast = p.locator("#transactionToast");
  const submit = p.locator("#transactionForm [type=submit]");
  assert.ok(await badge.isHidden());
  await p.evaluate(() => { window.failWrite = true; });
  await submit.click();
  assert.match(await p.locator("#transactionDialog .dialogMessage").innerText(), /Gagal menyimpan/);
  assert.ok(await badge.isHidden());
  assert.ok(await toast.isHidden());
  await p.evaluate(() => { window.failWrite = false; });
  await submit.click();
  await p.waitForSelector("#transactionDialog", { state: "hidden" });
  await p.waitForFunction(() => document.querySelector("#balance").textContent.includes("6.700.000"));
  assert.equal(await p.locator("#recent [data-id]").count(), 4);
  assert.match(await toast.innerText(), /Pengeluaran tercatat/);
  assert.match(await toast.innerText(), /20.000 · Uji · Tunai/);
  assert.equal(await badge.innerText(), "1");
  if (process.env.PREVIEW_DIR) {
    await p.waitForTimeout(400);
    await p.screenshot({path: process.env.PREVIEW_DIR + "/transaksi-berhasil.png"});
  }
  await p.locator("#openToast").click();
  if (process.env.PREVIEW_DIR) {
    await p.waitForTimeout(400);
    await p.screenshot({path: process.env.PREVIEW_DIR + "/notifikasi.png"});
  }
  await assertIcons();
  assert.equal(await alerts.count(), 4);
  assert.equal(await p.locator(".inbox-row[data-unread=true]").count(), 1);
  await alerts.first().click();
  assert.ok(await badge.isHidden());
  assert.match(await p.locator("#transactions .from-notification").innerText(), /Uji/);
  await p.locator(".from-notification button").click();
  await p.locator("#transactionForm [name=amount]").fill("25000");
  await submit.click();
  assert.match(await toast.innerText(), /Pengeluaran diubah/);
  assert.equal(await badge.innerText(), "1");
  await p.locator("#dismissToast").click();
  await nav("wallets");
  await p.locator("#newTransfer").click();
  const transfer = p.locator("#transferForm");
  await transfer.locator("[name=source_wallet]").selectOption("BCA");
  await transfer.locator("[name=destination_wallet]").selectOption("Tunai");
  await transfer.locator("[name=amount]").fill("125000");
  await transfer.locator("[name=transfer_date]").fill("2025-01-08");
  await transfer.locator("[type=submit]").click();
  assert.match(await toast.innerText(), /BCA → Tunai/);
  assert.equal(await badge.innerText(), "2");
  // Repeat the same server snapshot after reloading the application.
  await p.evaluate(() => sessionStorage.setItem("testLedger", JSON.stringify(window.exampleLedger)));
  await p.reload();
  await p.waitForSelector("#unreadCount");
  assert.ok(await toast.isHidden());
  assert.equal(await badge.innerText(), "2");
  await nav("history");
  await p.locator("#searchTab").click();
  await bell.click();
  assert.equal(await alerts.count(), 5);
  assert.match(await alerts.nth(1).innerText(), /25.000/);
  await alerts.first().click();
  assert.match(await p.locator("#historyDateLabel").innerText(), /8 Januari 2025/);
  assert.match(await p.locator("#transactions .from-notification").innerText(), /BCA → Tunai/);
  assert.equal(await badge.innerText(), "1");
  await bell.click();
  await p.locator("#readAll").click();
  assert.ok(await badge.isHidden());
  assert.equal(await p.locator("#notificationStatus").innerText(), "Semua sudah dibaca");
  await p.keyboard.press("Escape");
  await p.reload();
  await p.waitForSelector("#incomeTrend i");
  assert.ok(await badge.isHidden());
  assert.ok(await toast.isHidden());
  await bell.click();
  await alerts.nth(1).click();
  await p.locator(".from-notification button").click();
  p.once("dialog", dialog => dialog.accept());
  await p.locator("#deleteTransaction").click();
  await bell.click();
  assert.equal(await alerts.count(), 4);
  assert.doesNotMatch(await p.locator("#notificationList").innerText(), /Uji/);
  assert.ok(await badge.isHidden());
  await p.keyboard.press("Escape");
  await p.evaluate(() => {
    sessionStorage.removeItem("testLedger");
    localStorage.clear();
  });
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
  await bell.click();
  assert.equal(await alerts.first().evaluate(el => el.scrollWidth <= el.clientWidth), true);
  assert.match(await alerts.first().innerText(), /Pengeluaran diubah/);
  await p.keyboard.press("Escape");
  await p.evaluate(async () => {
    for (const values of Object.values(window.exampleLedger)) values.length = 0;
    await refresh();
  });
  await nav("home");
  assert.equal(await p.locator("#home .empty").count(), 2);
  assert.ok(await p.locator("#exportCsv").isDisabled());
  await bell.click();
  assert.match(await p.locator("#notificationList").innerText(), /Belum ada notifikasi/);
  await p.keyboard.press("Escape");
  // An incoming shared entry may be backdated, and its category is untrusted text.
  await p.evaluate(async () => {
    window.exampleLedger.transactions.push({
      id: "external", kind: "saving_withdrawal", amount: 15000, wallet: "Tunai",
      transaction_date: "2025-01-01", category: "<img src=x>", created_at: new Date().toISOString(),
    });
    await refresh();
    await refresh();
  });
  assert.match(await toast.innerText(), /Penarikan tabungan tercatat/);
  assert.equal(await badge.innerText(), "1");
  await bell.click();
  assert.equal(await alerts.count(), 1);
  assert.equal(await alerts.locator("img").count(), 0);
  assert.match(await alerts.first().innerText(), /<img src=x>/);
  await p.keyboard.press("Escape");
  await p.addInitScript(() => {
    window.failRead = true;
    Object.defineProperty(window, "localStorage", { get() { throw new Error("Unavailable"); } });
  });
  await p.reload();
  await p.waitForSelector("#message:not(:empty)");
  await bell.click();
  assert.match(await p.locator("#notificationList").innerText(), /Gagal memuat/);
  await p.evaluate(async () => { window.failRead = false; await refresh(); });
  assert.equal(await alerts.count(), 3);
  await p.evaluate(async () => {
    const db = window.exampleLedger;
    for (let n = 0; n < 100; n++)
      db.transactions.push({ ...db.transactions[0], id: "new" + n, created_at: new Date().toISOString() });
    await refresh();
  });
  assert.equal(await badge.textContent(), "99+");
  assert.equal(await alerts.count(), 20);
  await p.locator("#moreNotifications").click();
  assert.equal(await alerts.count(), 40);
  await p.locator("#readAll").click();
  assert.ok(await badge.isHidden());
  assert.deepEqual(errs, []);
  console.log(
    "Browser checks passed: 5 pages × 8 widths, dialogs, edit/search, CSV, budgets, preferences, notifications, failed and successful saves.",
  );
  await b.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
