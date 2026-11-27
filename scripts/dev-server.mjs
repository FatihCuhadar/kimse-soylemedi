// Hesap gerektirmeyen yerel sunucu: public/ statik + /api/* (Vercel Function ile aynı handleRequest).
// Kullanım: npm run dev                 → http://localhost:8787
//          FAKE_NOW=2026-11-25T21:01:00.000Z npm run dev -- --port=8788
import { createServer } from "node:http";
import { readFileSync, existsSync, statSync } from "node:fs";
import { extname, join, normalize } from "node:path";
import { loadEnvFiles } from "./load-env.mjs";

loadEnvFiles();
const args = Object.fromEntries(process.argv.slice(2).map((a) => { const [k, v] = a.replace(/^--/, "").split("="); return [k, v ?? true]; }));
const PORT = Number(args.port || process.env.PORT || 8787);
process.env.DEV_MODE ??= "1";
process.env.TURSO_DATABASE_URL ??= "file:.data/kimse.db";

const { handleRequest } = await import("../src/worker.ts");
const { createAppEnv } = await import("../src/lib/env.ts");
const env = createAppEnv();

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon",
  ".txt": "text/plain; charset=utf-8",
};

const PUBLIC = join(process.cwd(), "public");

function safePublic(urlPath) {
  const rel = decodeURIComponent(urlPath.split("?")[0]).replace(/^\/+/, "") || "index.html";
  const full = normalize(join(PUBLIC, rel));
  if (!full.startsWith(PUBLIC)) return null;
  return full;
}

const server = createServer(async (req, res) => {
  try {
    const host = req.headers.host || `localhost:${PORT}`;
    const url = new URL(req.url || "/", `http://${host}`);
    if (url.pathname.startsWith("/api/") || url.pathname === "/__scheduled") {
      const chunks = [];
      for await (const c of req) chunks.push(c);
      const raw = Buffer.concat(chunks);
      const headers = new Headers();
      for (const [k, v] of Object.entries(req.headers)) {
        if (v == null) continue;
        headers.set(k, Array.isArray(v) ? v.join(",") : String(v));
      }
      const method = (req.method || "GET").toUpperCase();
      const request = new Request(url, { method, headers, body: method === "GET" || method === "HEAD" ? undefined : raw });
      const response = await handleRequest(request, env);
      res.statusCode = response.status;
      response.headers.forEach((v, k) => res.setHeader(k, v));
      res.end(Buffer.from(await response.arrayBuffer()));
      return;
    }
    let file = safePublic(url.pathname);
    if (file && existsSync(file) && statSync(file).isDirectory()) file = join(file, "index.html");
    if (!file || !existsSync(file) || !statSync(file).isFile()) {
      res.statusCode = 404;
      res.setHeader("content-type", "text/plain; charset=utf-8");
      res.end("Bulunamadı.");
      return;
    }
    res.statusCode = 200;
    res.setHeader("content-type", MIME[extname(file)] || "application/octet-stream");
    res.end(readFileSync(file));
  } catch (e) {
    console.error(e);
    res.statusCode = 500;
    res.setHeader("content-type", "application/json; charset=utf-8");
    res.end(JSON.stringify({ error: "server_error", message: "Bir şeyler ters gitti." }));
  }
});

server.listen(PORT, "127.0.0.1", () => {
  console.log(`Kimse Söylemedi (yerel) http://localhost:${PORT}`);
  console.log(`yönetim: http://localhost:${PORT}/admin.html  ·  DB: ${process.env.TURSO_DATABASE_URL}`);
});
