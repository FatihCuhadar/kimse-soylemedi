// Yerel/CI: API girişini tek ESM paketine bağlar (üretime api/[[...slug]].js olarak gider).
import { build } from "esbuild";

await build({
  entryPoints: ["src/vercel-entry.ts"],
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
