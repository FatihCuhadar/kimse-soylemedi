// Yerel/CI: API girişini tek ESM paketine bağlar (api/index.js).
// Vercel Hobby en fazla 12 fonksiyon kabul eder; Other yığınında [[...slug]]
// yalnızca tek segment eşler. Bu yüzden tek fonksiyon + vercel.json rewrite kullanılır.
import { build } from "esbuild";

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
console.log("vercel-build: api/index.js hazır");
