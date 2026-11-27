// Vercel build: API girişini tek ESM paketine bağlar (Node ESM uzantı çözümü kırılmasın).
import { build } from "esbuild";

await build({
  entryPoints: ["api/entry.ts"],
  bundle: true,
  platform: "node",
  format: "esm",
  packages: "external",
  outfile: "api/[[...slug]].js",
  logLevel: "info",
  sourcemap: false,
  legalComments: "none",
});
console.log("vercel-build: api/[[...slug]].js hazır");
