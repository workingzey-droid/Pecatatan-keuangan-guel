// Ship exactly the public Guel files, never the working tree or Git metadata.
const fs = require("node:fs");
const path = require("node:path");
const root = path.resolve(__dirname, "..");
const assets = path.join(__dirname, "app/build/guel-assets");
const web = path.join(assets, "public");
fs.rmSync(assets, { recursive: true, force: true });
fs.mkdirSync(web, { recursive: true });
const write = (name, data) => fs.writeFileSync(path.join(assets, name), data);

for (const file of ["assets", "icon.svg", "app.js", "finance.js", "notifications.js", "studio.js", "style.css"]) {
  fs.cpSync(path.join(root, file), path.join(web, file), { recursive: true });
}
for (const file of ["android.js", "android.css", "unlock.js"]) {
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
const source = fs.readFileSync(path.join(root, "index.html"), "utf8");
const scripts = [...source.matchAll(/<script src="([^"]+)"><\/script>/g)].map(m => m[1]);
if (!scripts[0]?.includes("@supabase/supabase-js") || scripts.length !== 5) {
  throw new Error("Unexpected scripts in index.html. Review the Android asset list.");
}
scripts[0] = "vendor/supabase.js";
scripts.push("android.js");
for (const script of scripts) fs.accessSync(path.join(web, script.split("?")[0]));
const html = source.replace(", viewport-fit=cover", "")
  .replace('<link rel="manifest" href="manifest.webmanifest">', '<link rel="stylesheet" href="android.css">')
  .replace(/\s*<script src="[^"]+"><\/script>/g, "")
  .replace("</body>", `<script src="unlock.js" data-scripts="${scripts.join(" ")}"></script>\n</body>`);
write("public/index.html", html);
