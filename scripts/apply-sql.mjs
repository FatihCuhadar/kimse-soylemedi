// Bir SQL dosyasını (ör. .seed/seed.sql) libSQL veritabanında çalıştırır.
import { mkdirSync, readFileSync } from "node:fs";
import { createClient } from "@libsql/client";
import { loadEnvFiles } from "./load-env.mjs";

loadEnvFiles();
const file = process.argv[2];
if (!file) { console.error("Kullanım: node scripts/apply-sql.mjs <dosya.sql>"); process.exit(1); }
const url = process.env.TURSO_DATABASE_URL || "file:.data/kimse.db";
if (url.startsWith("file:")) mkdirSync(".data", { recursive: true });
const client = createClient({ url, authToken: process.env.TURSO_AUTH_TOKEN || undefined });
await client.executeMultiple(readFileSync(file, "utf8"));
console.log("sql:", file);
client.close();
