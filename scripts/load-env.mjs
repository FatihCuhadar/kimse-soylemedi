// .env.local, .env, .dev.vars — sırasıyla, mevcut anahtarın üstüne yazmaz.
import { readFileSync, existsSync } from "node:fs";
import { resolve } from "node:path";

export function loadEnvFiles(root = process.cwd()) {
  for (const name of [".dev.vars", ".env", ".env.local"]) {
    const p = resolve(root, name);
    if (!existsSync(p)) continue;
    for (const line of readFileSync(p, "utf8").split(/\r?\n/)) {
      const t = line.trim();
      if (!t || t.startsWith("#")) continue;
      const eq = t.indexOf("=");
      if (eq < 1) continue;
      const k = t.slice(0, eq).trim();
      let v = t.slice(eq + 1).trim();
      if ((v.startsWith('"') && v.endsWith('"')) || (v.startsWith("'") && v.endsWith("'"))) v = v.slice(1, -1);
      if (process.env[k] === undefined) process.env[k] = v;
    }
  }
}
