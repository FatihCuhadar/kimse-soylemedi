// migrations/*.sql dosyalarını yerel (veya TURSO_DATABASE_URL) libSQL veritabanına uygular.
import { mkdirSync, readdirSync, readFileSync } from "node:fs";
import { createClient } from "@libsql/client";
import { loadEnvFiles } from "./load-env.mjs";

loadEnvFiles();
const url = process.env.TURSO_DATABASE_URL || "file:.data/kimse.db";
if (url.startsWith("file:")) mkdirSync(".data", { recursive: true });
const client = createClient({ url, authToken: process.env.TURSO_AUTH_TOKEN || undefined });
const files = readdirSync("migrations").filter((f) => f.endsWith(".sql")).sort();
for (const f of files) {
  const sql = readFileSync(`migrations/${f}`, "utf8");
  await client.executeMultiple(sql);
  console.log("migrate:", f);
}
client.close();
