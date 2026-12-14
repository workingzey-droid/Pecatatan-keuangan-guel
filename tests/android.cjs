// Exercise the bundled scripts with the real Supabase JS client and local-only mock endpoints.
const { chromium } = require("playwright");
const assert = require("node:assert/strict");
const path = require("node:path");
const fs = require("node:fs");

(async () => {
  const web = path.resolve(process.env.GUEL_ASSETS || "android/app/build/guel-assets/public");
  const browser = await chromium.launch({executablePath: process.env.CHROMIUM_PATH, args: ["--no-sandbox"]});
  try {
    const page = await browser.newPage({viewport: {width: 390, height: 844}, locale: "id-ID", timezoneId: "Asia/Jakarta"});
    page.setDefaultTimeout(7000);
    const errors = [], reads = [];
    const today = new Intl.DateTimeFormat("sv-SE", {timeZone: "Asia/Jakarta"}).format(new Date());
    const tables = {
      transactions: [{ id: "a", category: "Contoh", wallet: "Tunai", amount: 250000,
        transaction_date: today, created_at: new Date().toISOString(), kind: "income" }],
      wallet_transfers: [], wallets: [{ name:"Tunai", kind:"cash" }], goals: [],
    };
    page.on("pageerror", error => errors.push(error.message));
    await page.route("**/*", async route => {
      const url = new URL(route.request().url());
      if (url.origin === "https://localhost") {
        const file = path.resolve(web, "." + (url.pathname === "/" ? "/index.html" : url.pathname));
        if (file.startsWith(web + path.sep) && fs.existsSync(file)) return route.fulfill({path: file});
      }
      const table = url.pathname.split("/").pop();
      if (url.hostname.endsWith(".supabase.co") && Object.hasOwn(tables, table)) {
        const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*" };
        if (route.request().method() === "OPTIONS") return route.fulfill({status: 204, headers});
        if (route.request().method() === "GET") {
          reads.push(table);
          return route.fulfill({headers, json: tables[table]});
        }
      }
      errors.push("Unexpected request: " + url.pathname);
      return route.abort();
    });
    await page.addInitScript(() => {
      const device = window.device = { alerts: false, visible: false, inbox: false, checks: 0, applies: 0, result: "current" };
      window.Capacitor = {Plugins: {GuelAndroid: {
        whenUnlocked: () => new Promise(resolve => { window.unlockDevice = resolve; }),
        webReady: async () => { device.started = true; },
        webFailed: async () => { device.failed = true; },
        checkWeb: async () => {
          if (!device.started) throw Error("Not ready");
          device.checks++;
          if (device.result === "error") throw Error("offline");
          return { status: device.result };
        },
        applyWeb: async () => { device.applies++; },
        settings: async () => ({alerts: device.alerts, visible: device.visible}),
        openInbox: async () => ({open: device.inbox}),
        snapshot: async data => { if (data.visible !== undefined) device.visible = data.visible; device.last = data; },
        setAlerts: async data => { if (device.blocked) throw new Error("Denied"); device.alerts = data.enabled; },
        saveCsv: async data => { device.file = data; return {saved: true}; },
      }}};
    });
    await page.goto("https://localhost/");
    assert.equal(reads.length, 0, "locked app must not request the ledger");
    assert.equal(await page.evaluate(() => window.device.checks), 0);
    await page.evaluate(() => window.unlockDevice());
    await page.waitForFunction(() => window.guelBack && window.device.last?.newest);
    assert.deepEqual([...new Set(reads)].sort(), Object.keys(tables).sort());
    assert.match(await page.innerText("#balance"), /250.000/);
    assert.equal(await page.evaluate(() => window.device.last.balance), undefined);
    await page.waitForFunction(() => window.device.checks === 1);
    assert.equal(await page.locator(".crane").evaluate(el => el.naturalWidth > 0), true);
    await page.click("#preferences");
    assert.match(await page.innerText("#webInfo"), /terbaru/);
    for (const [result, label] of [["error", /terhubung/], ["apk", /APK/], ["rollback", /sebelumnya/]]) {
      await page.evaluate(value => { window.device.result = value; }, result);
      await page.click("#webCheck");
      assert.match(await page.innerText("#webInfo"), label);
    }
    await page.evaluate(() => { window.device.blocked = true; });
    await page.click("#phoneAlerts");
    assert.match(await page.innerText("#deviceMessage"), /izin/);
    assert.equal(await page.getAttribute("#phoneAlerts", "aria-checked"), "false");
    await page.evaluate(() => { window.device.blocked = false; });
    await page.click("#phoneAlerts");
    assert.equal(await page.getAttribute("#phoneAlerts", "aria-checked"), "true");
    await page.click("#showBalance");
    assert.match(await page.evaluate(() => window.device.last.balance), /250.000/);
    await page.click("#showBalance");
    assert.equal(await page.evaluate(() => window.device.last.balance), undefined);
    for (const width of [320, 390, 768]) {
      await page.setViewportSize({width, height: 740});
      assert.ok(await page.locator("#prefsDialog").evaluate(el => el.scrollWidth <= el.clientWidth));
    }
    assert.ok(await page.evaluate(() => window.guelBack()));
    await page.click("#fab");
    assert.ok(await page.evaluate(() => window.guelBack()));
    assert.equal(await page.getAttribute("#fab", "aria-expanded"), "false");
    await page.click("nav [data-page=reports]");
    await page.click("#exportCsv");
    const file = await page.evaluate(() => window.device.file);
    assert.match(file.csv, /Contoh/);
    assert.equal(file.month, today.slice(0,7));
    assert.ok(await page.evaluate(() => window.guelBack()));
    assert.equal(await page.evaluate(() => window.guelBack()), false);
    await page.evaluate(() => { window.device.inbox = true; dispatchEvent(new Event("guel:resume")); });
    await page.waitForSelector("#notificationDialog[open]");
    await page.evaluate(() => { window.device.inbox = false; window.guelBack(); });
    await page.click("#fab");
    await page.click('[data-new-kind=expense]');
    await page.fill('#transactionForm [name=amount]', "132000");
    await page.evaluate(() => { window.device.result = "ready"; dispatchEvent(new Event("online")); });
    await page.waitForSelector("#preferences.update-dot", {state:"attached"});
    await page.evaluate(() => dispatchEvent(new Event("guel:resume")));
    await page.waitForTimeout(80);
    assert.equal(await page.inputValue('#transactionForm [name=amount]'), "132000");
    assert.equal(await page.evaluate(() => window.device.applies), 0);
    await page.evaluate(() => { window.guelBack(); dispatchEvent(new Event("guel:resume")); });
    await page.waitForFunction(() => window.device.applies === 1);
    assert.deepEqual(errors, []);

    // A broken web release must not be acknowledged as a successful boot.
    await page.route("**/studio.js*", route => route.fulfill({contentType:"text/javascript",body:"throw Error('broken update')"}));
    await page.reload();
    await page.evaluate(() => window.unlockDevice());
    await page.waitForFunction(() => window.device.failed);
    assert.equal(await page.evaluate(() => window.device.started), undefined);
    assert.deepEqual(errors, ["broken update"]);
    console.log("Android web assets passed: unlock, reads, alerts, widget, CSV, back, inbox, Live Update and failed startup.");
  } finally {
    await browser.close();
  }
})().catch(error => {console.error(error);process.exitCode = 1;});
