// Vercel Node Function: /api ve /api/* (Hobby, kartsız).
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { handleRequest } from "./worker";
import { createAppEnv } from "./lib/env";

function header(req: VercelRequest, name: string): string | undefined {
  const v = req.headers[name] ?? req.headers[name.toLowerCase()];
  if (v == null) return undefined;
  return Array.isArray(v) ? v[0] : String(v);
}

/** Rewrite sonrası req.url /api veya /api/index olabilir; asıl yolu koru. */
function requestPathAndQuery(req: VercelRequest): string {
  const orig = header(req, "x-forwarded-uri") || header(req, "x-original-uri");
  if (orig && orig.startsWith("/")) return orig;
  return req.url || "/";
}

function toRequest(req: VercelRequest): Request {
  const proto = header(req, "x-forwarded-proto") || "https";
  const host = header(req, "host") || "localhost";
  const url = `${proto}://${host}${requestPathAndQuery(req)}`;
  const headers = new Headers();
  for (const [k, v] of Object.entries(req.headers)) {
    if (v == null) continue;
    headers.set(k, Array.isArray(v) ? v.join(",") : String(v));
  }
  const method = (req.method || "GET").toUpperCase();
  let body: string | undefined;
  if (method !== "GET" && method !== "HEAD") {
    if (typeof req.body === "string") body = req.body;
    else if (req.body != null) body = JSON.stringify(req.body);
  }
  return new Request(url, { method, headers, body });
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  try {
    const response = await handleRequest(toRequest(req), createAppEnv());
    res.status(response.status);
    response.headers.forEach((v, k) => res.setHeader(k, v));
    const buf = Buffer.from(await response.arrayBuffer());
    if (buf.length) res.send(buf);
    else res.end();
  } catch (e) {
    console.error(e);
    res.status(500).json({ error: "server_error", message: "Bir şeyler ters gitti." });
  }
}
