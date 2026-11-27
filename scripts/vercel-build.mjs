// Yerel/CI: API girişini tek ESM paketine bağlar ve her uç nokta dosyasına kopyalar.
// Vercel "Other" yığınında api/[[...slug]] yalnızca tek segment eşler; /api/session/start
// gibi iki segmentli yollar fonksiyonu hiç görmez (platform 404).
import { build } from "esbuild";
import { copyFileSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";

await build({
  entryPoints: ["src/vercel-entry.ts"],
  bundle: true,
  platform: "node",
  format: "esm",
  packages: "external",
  outfile: "api/index.js",
  logLevel: "info",
  sourcemap: false,
  legalComments: "none",
});

const routes = [
  "api/config.js",
  "api/today.js",
  "api/answer.js",
  "api/yesterday.js",
  "api/cron.js",
  "api/session/start.js",
  "api/session/me.js",
  "api/admin/overview.js",
  "api/admin/review.js",
  "api/admin/finalize.js",
  "api/admin/setup.js",
  "api/admin/sessions.js",
  "api/admin/delete-session.js",
];
for (const r of routes) {
  mkdirSync(dirname(r), { recursive: true });
  copyFileSync("api/index.js", r);
}
console.log(`vercel-build: api/index.js + ${routes.length} uç nokta kopyası hazır`);
