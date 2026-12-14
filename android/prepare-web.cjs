// Ship exactly the public Guel files, never the working tree or Git metadata.
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "..");
const assets = path.join(__dirname, "app/build/guel-assets");
const web = path.join(assets, "public");
fs.rmSync(assets, { recursive: true, force: true });
fs.mkdirSync(web, { recursive: true });
const write = (name, data) => fs.writeFileSync(path.join(assets, name), data);

for (const file of ["assets", "icon.svg", ...fs.readdirSync(root).filter(name => /^[\w-]+\.(css|js)$/.test(name))]) {
  fs.cpSync(path.join(root, file), path.join(web, file), { recursive: true });
}
for (const file of ["android.js", "android.css", "unlock.js", "index.html"]) {
  fs.copyFileSync(path.join(__dirname, "web", file), path.join(web, file));
}
const umd = path.join(__dirname, "node_modules/@supabase/supabase-js/dist/umd");
fs.cpSync(umd, path.join(web, "vendor"), { recursive: true });
const app = fs.readFileSync(path.join(web, "app.js"), "utf8");
const [, url, key] = app.match(/supabase\.createClient\('(https:\/\/[a-z0-9]+\.supabase\.co)', '(sb_publishable_[\w-]+)'\)/);
const [, household] = app.match(/const household = '([\da-f-]{36})'/);
write("ledger.json", JSON.stringify({ url, key, household }));
write("capacitor.config.json", JSON.stringify({
  appId: "site.barapp.guel", appName: "Guel", webDir: "public",
  loggingBehavior: "none",
  android: { resolveServiceWorkerRequests: false, allowMixedContent: false, webContentsDebuggingEnabled: false },
  plugins: { SystemBars: { insetsHandling: "native", style: "LIGHT" } },
}));
write("capacitor.plugins.json", "[]");
// Keep both shells identical. The live updater replaces page.txt and public
// assets, never the Android launcher, device integration or Supabase client.
fs.copyFileSync(path.join(root, "index.html"), path.join(web, "page.txt"));
fs.copyFileSync(path.join(__dirname, "live.json"), path.join(web, "live.json"));
const source = fs.readFileSync(path.join(web, "page.txt"), "utf8");
for (const [, file] of source.matchAll(/<(?:script src|link rel="stylesheet" href)="([^"]+)"/g)) {
  if (!file.includes("@supabase/supabase-js")) fs.accessSync(path.join(web, file.split("?")[0]));
}
